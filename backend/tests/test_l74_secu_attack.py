"""L74 revue de sécurité : tests d'attaque reproductibles sur les endpoints nommés, les requêtes prédéfinies et le fichier de
configuration d'instance. Voir journal/L74/revue-securite.md (constats S-01 à S-18).

Règles : aucun réseau extérieur, aucun vrai secret (valeurs factices assemblées à l'exécution), serveurs factices sur 127.0.0.1 seulement.
Le DNS est simulé (le nom ``sparql.example.org`` est « résolu » vers 127.0.0.1 par un remplacement de ``netguard.resolve_checked``) ;
toute la pile httpx / httpcore et le client épinglé sont réels.

Un constat NON corrigé est un test ``xfail(strict=True)`` : il fait échouer la suite (XPASS) dès que le défaut est corrigé, donc à retirer
à ce moment-là pour en faire un test de non-régression. Les tests sans marqueur passent : ce sont les garde-fous vérifiés.
"""
from __future__ import annotations

import gzip
import json
import os
import re
import socket
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Optional

import httpcore
import httpx
import pytest
import yaml
from fastapi.testclient import TestClient

import ontoforge.main  # noqa: F401  — importé AVANT toute variable d'authentification de test (voir S-17 : le `app` de module la fige)
from ontoforge import netguard
from ontoforge.queries import instance_config as ic, named_endpoints, predefined as predef, schema_lite
from ontoforge.queries.endpoint import EndpointError

Q = "SELECT ?s WHERE { ?s ?p ?o }"
HOST = "sparql.example.org"
OK_JSON = json.dumps({"head": {"vars": ["s"]}, "results": {"bindings": [{"s": {"type": "uri", "value": "urn:a"}}]}}).encode()


def fake_secret() -> str:
    """Valeur factice, assemblée à l'exécution (jamais écrite en clair dans le dépôt : détecteur de secrets de tools/git/publish.sh)."""
    return "tk" + "-" + uuid.uuid4().hex + "-" + "zz"


@pytest.fixture(autouse=True)
def local_mode(monkeypatch, request):
    """Usage local mono-utilisateur : la protection générale de netguard est inactive ; celle des endpoints nommés doit tenir.
    Les tests qui utilisent la fixture ``acl`` (authentification activée) gardent ses variables."""
    names = ["ONTOFORGE_PUBLIC", "ONTOFORGE_EGRESS_ALLOW", "ONTOFORGE_EGRESS_ALLOW_INTERNAL", "ONTOFORGE_QUERY_MAX_RESPONSE_MB"]
    if "acl" not in request.fixturenames:
        names.append("ONTOFORGE_AUTH")
    for k in names:
        monkeypatch.delenv(k, raising=False)
    if "acl" not in request.fixturenames:
        assert not netguard.enabled()


# ---------------------------------------------------------------------------------------------------- serveur factice

class Fake:
    """Serveur HTTP/1.1 sur 127.0.0.1 ; ``handler(h, body)`` écrit la réponse ; ``seen`` garde les requêtes reçues."""

    def __init__(self, handler: Callable[[BaseHTTPRequestHandler, bytes], None]) -> None:
        self.seen: list[dict[str, Any]] = []
        self.live = 0
        self.peak = 0
        self.stop = threading.Event()
        outer = self

        class H(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *a: Any) -> None:
                pass

            def _go(self) -> None:
                n = int(self.headers.get("content-length") or 0)
                body = self.rfile.read(n) if n else b""
                outer.seen.append({"method": self.command, "path": self.path, "headers": {k.lower(): v for k, v in self.headers.items()}, "body": body})
                outer.live += 1
                outer.peak = max(outer.peak, outer.live)
                try:
                    handler(self, body)
                except (BrokenPipeError, ConnectionResetError, OSError):
                    pass
                finally:
                    outer.live -= 1

            do_GET = do_POST = _go

        class S(ThreadingHTTPServer):
            daemon_threads = True

            def handle_error(self, *a: Any) -> None:     # connexions coupées par le client : sans bruit
                pass

        self.srv = S(("127.0.0.1", 0), H)
        self.port = self.srv.server_address[1]
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()

    @property
    def url(self) -> str:
        return f"http://{HOST}:{self.port}/query"

    def close(self) -> None:
        self.stop.set()
        self.srv.shutdown()
        self.srv.server_close()


def send_json(h: BaseHTTPRequestHandler, body: bytes = OK_JSON, status: int = 200, headers: Optional[dict[str, str]] = None) -> None:
    h.send_response(status)
    h.send_header("Content-Type", "application/sparql-results+json")
    h.send_header("Content-Length", str(len(body)))
    for k, v in (headers or {}).items():
        h.send_header(k, v)
    h.end_headers()
    h.wfile.write(body)


@pytest.fixture
def fake_factory(monkeypatch):
    made: list[Fake] = []

    def make(handler: Callable[[BaseHTTPRequestHandler, bytes], None]) -> Fake:
        f = Fake(handler)
        made.append(f)
        return f

    real = netguard.resolve_checked

    def fake_dns(host: str, port: int, strict: bool = False) -> list[str]:
        return ["127.0.0.1"] if host == HOST else real(host, port, strict)

    monkeypatch.setattr(netguard, "resolve_checked", fake_dns)
    yield make
    for f in made:
        f.close()


def use_policy(monkeypatch, hosts: list[str]) -> None:
    monkeypatch.setattr(ic, "current", lambda: ic.InstanceConfig(present=True, policy={"allowed_hosts": hosts}))


def ep(url: str, **kw: Any) -> ic.NamedEndpoint:
    return ic.NamedEndpoint(id="x", labels={"fr": "X"}, kind="sparql-http", url=url, **kw)


# ============================================================================================ (1) SSRF : adresses et noms

EXTRA_LITERALS = [
    "http://[::127.0.0.1]/q", "http://[::7f00:1]/q", "http://[::ffff:7f00:1]/q", "http://[0:0:0:0:0:ffff:7f00:1]/q",
    "http://[::ffff:0:127.0.0.1]/q", "http://[64:ff9b::7f00:1]/q", "http://[64:ff9b:1::7f00:1]/q", "http://[::ffff:a9fe:a9fe]/q",
    "http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/q", "http://[fc00::1]/q", "http://[fd12:3456::1]/q", "http://[ff02::1]/q", "http://[::]/q",
    "http://0/q", "http://0x0/q", "http://00/q", "http://127.0.0.1./q", "http://localhost./q", "http://LOCALHOST/q", "http://LocalHost:80/q",
    "http://a.b.localhost/q", "http://localhost.localdomain/q", "http://ip6-localhost/q", "http://127。0。0。1/q", "http://１２７.０.０.１/q",
    "http://ｌｏｃａｌｈｏｓｔ/q", "http://metadata.google.internal./q", "http://METADATA.GOOGLE.INTERNAL/q", "http://instance-data/q",
    "http://100.100.100.200/q", "http://192.0.0.192/q", "http://224.0.0.1/q", "http://255.255.255.255/q", "http://240.0.0.1/q",
    "http://198.18.0.1/q", "http://127.0.0.1\\@example.org/q", "http://example.org\\@127.0.0.1/q", "http://127.0.0.1:80:80/q",
    "http://example.org:99999/q", "http://example.org:-1/q", "HTTP://127.0.0.1/q", "//127.0.0.1/q", "jar:http://127.0.0.1!/", "javascript:alert(1)",
    "data:text/plain,x", "dict://127.0.0.1:11211/", "ldap://127.0.0.1/", "http://user@example.org/q", "http://:pw@example.org/q",
    "http://example.org@127.0.0.1/q", "http://0.0.0.0:8000/q", "http://[::1]:8000/q",
]


@pytest.mark.parametrize("url", EXTRA_LITERALS)
def test_extra_literals_refused_by_url_check(url):
    with pytest.raises(netguard.NetGuardError):
        netguard.check_url(url, strict=True)


def test_extra_literals_refused_at_call_even_if_config_were_forged(monkeypatch):
    """Défense en profondeur : même un NamedEndpoint construit à la main (configuration corrompue en mémoire) est refusé à l'appel."""
    use_policy(monkeypatch, ["127.0.0.1", "169.254.169.254", "localhost"])
    for url in ("http://127.0.0.1/q", "http://169.254.169.254/q", "http://localhost/q", "http://[::ffff:7f00:1]/q"):
        with pytest.raises(EndpointError) as e:
            named_endpoints.execute(None, ep(url), Q)
        assert e.value.status == 403 and e.value.code == "unreachable"
        assert "127.0.0.1" not in str(e.value) and "169.254" not in str(e.value)


def test_unicode_hosts_cannot_reach_loopback_through_idna(monkeypatch, fake_factory):
    """Un nom Unicode accepté par la forme (point idéographique, chiffres entourés) est encodé par httpx ; le contrôle d'adresse après
    résolution, lui, porte sur ce que httpx envoie réellement : aucun chemin vers le bouclage."""
    for url in ("http://①②⑦.0.0.1/q", "http://127。0。0。1.example.org/q", "http://127.0.0。1/q"):
        use_policy(monkeypatch, ["127.0.0.1", "①②⑦.0.0.1", "127。0。0。1.example.org", "127.0.0。1"])
        with pytest.raises((EndpointError, httpx.InvalidURL)) as e:     # InvalidURL : S-09 (500 théorique, inatteignable : allowed_hosts est ASCII)
            named_endpoints.execute(None, ep(url), Q)
        assert not isinstance(e.value, EndpointError) or e.value.status in (403, 502)


def test_site_local_ipv6_is_refused():
    with pytest.raises(netguard.NetGuardError):
        netguard.check_url("http://[fec0::1]/q", strict=True)


@pytest.mark.parametrize("answers", [
    ["10.0.0.5"], ["93.184.216.34", "10.0.0.5"], ["::1"], ["93.184.216.34", "fd00::1"], ["::ffff:169.254.169.254"], ["169.254.169.254"],
    ["0.0.0.0"], ["100.64.0.1"], ["64:ff9b::a00:5"], ["2002:0a00:0005::1"], ["fe80::1%eth0"],
])
def test_dns_answers_with_a_private_address_are_refused(monkeypatch, answers):
    """Une seule adresse interne parmi les réponses suffit à refuser (pas de « première adresse publique »)."""
    def gai(host, port, *a, **k):
        return [(socket.AF_INET6 if ":" in ip else socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, port)) for ip in answers]
    monkeypatch.setattr(socket, "getaddrinfo", gai)
    with pytest.raises(netguard.NetGuardError):
        netguard.resolve_checked("catalogue.example.org", 443, strict=True)


def test_rebinding_connection_uses_the_checked_address_only(monkeypatch):
    """Deux résolutions possibles (publique puis bouclage) : le garde n'en fait qu'une par connexion et connecte l'ADRESSE contrôlée."""
    calls: list[str] = []
    answers = [["93.184.216.34"], ["127.0.0.1"], ["127.0.0.1"]]

    def gai(host, port, *a, **k):
        calls.append(host)
        ips = answers.pop(0)
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, port)) for ip in ips]

    connected: list[Any] = []

    def fake_connect(self, host, port, timeout=None, local_address=None, socket_options=None):
        connected.append(host)
        raise httpcore.ConnectError("test")

    monkeypatch.setattr(socket, "getaddrinfo", gai)
    monkeypatch.setattr(httpcore.SyncBackend, "connect_tcp", fake_connect)
    b = netguard._GuardedBackend(strict=True)
    with pytest.raises(httpcore.ConnectError):
        b.connect_tcp("rebind.example.org", 80)
    assert connected == ["93.184.216.34"] and calls == ["rebind.example.org"]       # une résolution, connexion sur l'adresse
    with pytest.raises(netguard.NetGuardError):                                       # la seconde réponse (bouclage) est refusée
        b.connect_tcp("rebind.example.org", 80)
    assert connected == ["93.184.216.34"]


@pytest.mark.parametrize("url,allowed,ok", [
    ("https://sparql.example.org/q", ["sparql.example.org"], True),
    ("https://SPARQL.Example.ORG/q", ["sparql.example.org"], True),
    ("https://sparql.example.org./q", ["sparql.example.org"], True),
    ("https://evilsparql.example.org/q", ["sparql.example.org"], False),
    ("https://sparql.example.org.evil.net/q", ["sparql.example.org"], False),
    ("https://x.sparql.example.org/q", ["sparql.example.org"], False),
    ("https://a.example.org/q", ["*.example.org"], True),
    ("https://a.b.example.org/q", ["*.example.org"], True),
    ("https://example.org/q", ["*.example.org"], False),
    ("https://badexample.org/q", ["*.example.org"], False),
    ("https://example.org.evil.net/q", ["*.example.org"], False),
    ("https://a.example.org:8443/q", ["*.example.org:8443"], True),
    ("https://a.example.org:9999/q", ["*.example.org:8443"], False),
    ("https://a.example.org/q", ["*.example.org:8443"], False),
    ("https://a.example.org/q", [], False),
    ("https://a.example.org@evil.net/q", ["a.example.org"], False),
    ("https://evil.net/q#@a.example.org", ["a.example.org"], False),
    ("https://evil.net/q?x=a.example.org", ["a.example.org"], False),
])
def test_allowed_hosts_matching(url, allowed, ok):
    assert ic._host_allowed(url, allowed) is ok


# ============================================================================================ (1b) redirections réelles

def test_redirect_is_never_followed_and_credentials_do_not_travel(monkeypatch, fake_factory):
    secret = fake_secret()
    monkeypatch.setenv("ONTOFORGE_ENDPOINT_AUTH_CAT", "bearer:" + secret)
    monkeypatch.setattr(ic, "auth_transport_ok", lambda url: True)   # serveur factice local en http (S-16 testé à part)
    target = fake_factory(lambda h, b: send_json(h))
    meta = f"http://127.0.0.1:{target.port}/latest/meta-data/"
    origin = fake_factory(lambda h, b: (h.send_response(307), h.send_header("Location", meta), h.send_header("Content-Length", "0"), h.end_headers()))
    use_policy(monkeypatch, [HOST])
    with pytest.raises(EndpointError) as e:
        named_endpoints.execute(None, ep(origin.url, auth_ref="cat"), Q)
    assert e.value.status == 502 and "redirection refusée" in str(e.value)
    assert target.seen == [] and len(origin.seen) == 1
    assert secret not in str(e.value) and "127.0.0.1" not in str(e.value) and "meta-data" not in str(e.value)


# ============================================================================================ (2) lecture seule

REFUSED = {
    "comment-update": "# SELECT\nINSERT DATA { <urn:a> <urn:b> <urn:c> }", "prefix-update": "PREFIX a: <urn:a#>\nINSERT DATA { a:x a:y a:z }",
    "base-update": "BASE <urn:a>\nDELETE WHERE { ?s ?p ?o }", "with-delete": "WITH <urn:g> DELETE { ?s ?p ?o } WHERE { ?s ?p ?o }",
    "load": "LOAD <http://169.254.169.254/latest/meta-data/>", "load-silent": "LOAD SILENT <file:///etc/passwd> INTO GRAPH <urn:g>",
    "clear": "CLEAR ALL", "drop": "DROP ALL", "create": "CREATE GRAPH <urn:g>", "copy": "COPY DEFAULT TO <urn:g>",
    "move": "MOVE <urn:a> TO <urn:b>", "add": "ADD <urn:a> TO <urn:b>", "lower-drop": "drop silent all",
    "semi-update": "SELECT * WHERE {?s ?p ?o} ; DROP ALL", "update-then-select": "DROP ALL ; SELECT * WHERE {?s ?p ?o}",
    "service": "SELECT * WHERE { SERVICE <http://169.254.169.254/> { ?s ?p ?o } }",
    "service-silent": "SELECT * WHERE { SERVICE SILENT <http://169.254.169.254/> { ?s ?p ?o } }",
    "service-lower": "SELECT * WHERE { service <http://127.0.0.1/> { ?s ?p ?o } }", "service-var": "SELECT * WHERE { SERVICE ?e { ?s ?p ?o } }",
    "service-uescape": "SELECT * WHERE { \\u0053ERVICE <http://169.254.169.254/> { ?s ?p ?o } }",
    "service-exists": "SELECT * WHERE { ?s ?p ?o FILTER EXISTS { SERVICE <http://127.0.0.1/> { ?s ?p ?o } } }",
    "service-subquery": "SELECT * WHERE { { SELECT * WHERE { SERVICE <http://127.0.0.1/> { ?s ?p ?o } } } }",
    "service-optional": "SELECT * WHERE { OPTIONAL { SERVICE <http://127.0.0.1/> { ?s ?p ?o } } }",
    "service-minus": "SELECT * WHERE { ?s ?p ?o MINUS { SERVICE <http://127.0.0.1/> { ?s ?p ?o } } }",
    "service-tab": "SELECT * WHERE { SERVICE\t<http://127.0.0.1/> { ?s ?p ?o } }",
    "service-newline": "SELECT * WHERE { SERVICE\n<http://127.0.0.1/> { ?s ?p ?o } }",
    "service-glued": "SELECT * WHERE {SERVICE<http://127.0.0.1/>{?s ?p ?o}}", "service-after-comment": "SELECT * WHERE { # x\nSERVICE <http://127.0.0.1/> { ?s ?p ?o } }",
    "construct": "CONSTRUCT {?s ?p ?o} WHERE {?s ?p ?o}", "describe": "DESCRIBE <urn:a>", "unicode-keyword": "ＳＥＬＥＣＴ * WHERE {?s ?p ?o}",
    "nul": "SELECT * WHERE {?s ?p ?o}\x00; DROP ALL", "bom": "\ufeffSELECT * WHERE {?s ?p ?o}", "nbsp-service": "SELECT * WHERE { SERVICE\u00a0<http://127.0.0.1/> { ?s ?p ?o } }",
    "deep-nesting": "SELECT * WHERE " + "{" * 3000 + "?s ?p ?o" + "}" * 3000, "garbage": "hello", "select-then-insert": "SELECT * WHERE {?s ?p ?o}\n;\nINSERT DATA { <urn:a> <urn:b> <urn:c> }",
}
ALLOWED = {
    "select": "SELECT * WHERE {?s ?p ?o}", "ask": "ASK {?s ?p ?o}", "lower": "select * where {?s ?p ?o}",
    "service-in-string": "SELECT * WHERE { ?s ?p \"SERVICE <http://x/>\" }", "service-in-comment": "SELECT * WHERE { ?s ?p ?o } # SERVICE <http://x/>",
    "service-prefixed-name": "PREFIX am: <urn:a#>\nSELECT * WHERE { ?s ?p am:Service }", "service-var-name": "SELECT ?service WHERE { ?service ?p ?o }",
    "update-word-in-string": "SELECT * WHERE { ?s ?p \"DROP ALL; INSERT DATA\" }",
}


@pytest.mark.parametrize("name", sorted(REFUSED))
def test_read_only_refuses(name):
    with pytest.raises(EndpointError) as e:
        named_endpoints.check_read_only(REFUSED[name])
    assert e.value.status in (403, 422)


@pytest.mark.parametrize("name", sorted(ALLOWED))
def test_read_only_accepts_legitimate_reads(name):
    assert named_endpoints.check_read_only(ALLOWED[name]) in ("SELECT", "ASK")


@pytest.mark.parametrize("name", [n for n in sorted(REFUSED) if n not in ("construct", "describe")])
def test_refused_text_never_reaches_the_remote_endpoint(monkeypatch, fake_factory, name):
    srv = fake_factory(lambda h, b: send_json(h))
    use_policy(monkeypatch, [HOST])
    with pytest.raises(EndpointError):
        named_endpoints.execute(None, ep(srv.url), REFUSED[name])
    assert srv.seen == []


def test_only_query_parameter_and_forced_limit_are_sent(monkeypatch, fake_factory):
    from urllib.parse import parse_qs
    srv = fake_factory(lambda h, b: send_json(h))
    use_policy(monkeypatch, [HOST])
    named_endpoints.execute(None, ep(srv.url), "SELECT ?s WHERE { ?s ?p ?o } LIMIT 99999999", 10)
    sent = parse_qs(srv.seen[0]["body"].decode())
    assert set(sent) == {"query"} and sent["query"][0].rstrip().endswith("LIMIT 11")
    assert srv.seen[0]["headers"]["accept-encoding"] == "identity"
    srv2 = fake_factory(lambda h, b: send_json(h))
    use_policy(monkeypatch, [HOST])
    named_endpoints.execute(None, ep(srv2.url, method="GET"), Q, 5)
    assert set(parse_qs(srv2.seen[0]["path"].split("?", 1)[1])) == {"query"} and srv2.seen[0]["body"] == b""


# ============================================================================================ (3) liaison des paramètres

def _free(params: list[dict[str, Any]], sparql: str = "SELECT ?s WHERE { ?s ?p ?v . FILTER(?v = ?name) }") -> dict[str, Any]:
    return {"id": "q", "labels": {"fr": "Q"}, "sparql": sparql, "parameters": params}


def _text(name: str = "name") -> dict[str, Any]:
    return {"name": name, "type": "text", "labels": {"fr": "N"}, "required": True, "constraints": {"max_length": 200}}


HOSTILE = [
    '"} UNION { ?s ?p ?o } #', '" ; DROP ALL ; "', '\\"', '"""', "'''", "\\u0022", 'x\n} LIMIT 1 #', "{}", "} {", "<http://x>", "?other", "$other", "\x00", "\u2028\u2029",
    "💥", "\\", "\\\\\"", "a\rb\tc", "SERVICE <http://127.0.0.1/> {}", "# comment", "${jndi:ldap://x}", "{{7*7}}", "%s%n", "'; DROP", '"@en', '"^^<urn:x>',
]


@pytest.mark.parametrize("value", HOSTILE)
def test_text_value_is_always_one_literal(value):
    """La requête produite est une lecture dont la clause VALUES porte EXACTEMENT la valeur, comme un seul littéral."""
    from rdflib import Literal
    from rdflib.plugins.sparql import algebra, parser
    sparql = predef.bind(_free([_text()]), {"name": value}, None)
    q = parser.parseQuery(sparql)
    assert q[1].name == "SelectQuery"
    found: list[Any] = []
    algebra.traverse(algebra.translateQuery(q).algebra, visitPost=lambda n: found.append(n) if getattr(n, "name", "") == "values" else None)
    assert len(found) == 1
    rows = [r for r in found[0]["res"]]
    assert len(rows) == 1 and len(rows[0]) == 1 and isinstance(list(rows[0].values())[0], Literal)   # une seule valeur, un seul littéral
    if not re.search(r"\\[uU]", value):      # rdflib (comme la spécification) interprète \uXXXX avant l'analyse : la valeur peut changer, jamais la structure
        assert list(rows[0].values()) == [Literal(value)]
    assert named_endpoints.check_read_only(sparql) == "SELECT"


@pytest.mark.parametrize("key", ["x", "name ", "?name", "name;DROP", "__class__", "NAME", "name\n", "", "a" * 31, "../name", "name}", "$name"])
def test_unknown_parameter_names_are_refused(key):
    with pytest.raises(predef.PredefinedError):
        predef.bind(_free([_text()]), {"name": "ok", key: "x"} if key != "name" else {"x": "1"}, None)


def test_iri_with_trailing_newline_is_refused():
    iri = {"name": "i", "type": "vocabulary_value", "labels": {"fr": "I"}, "required": True, "constraints": {"vocabulary": {"kind": "class"}}}
    with pytest.raises(predef.PredefinedError):
        predef.bind(_free([iri], "SELECT ?s WHERE { ?s a ?i }"), {"i": "urn:a\n"}, None)


def test_iri_and_choice_values_are_validated():
    from ontoforge.queries.vocabulary import Vocabulary  # noqa: F401
    p = {"name": "c", "type": "choice", "labels": {"fr": "C"}, "required": True, "constraints": {"choices": [{"value": "a", "labels": {"fr": "A"}}, {"value": 1, "labels": {"fr": "U"}}]}}
    e = _free([p], "SELECT ?s WHERE { ?s ?p ?c }")
    for bad in ("b", "a ", "A", True, False, 2, "1", None):
        with pytest.raises(predef.PredefinedError):
            predef.bind(e, {"c": bad}, None)
    assert '"a"' in predef.bind(e, {"c": "a"}, None) and "VALUES (?c) { (1) }" in predef.bind(e, {"c": 1}, None)
    iri = {"name": "i", "type": "vocabulary_value", "labels": {"fr": "I"}, "required": True, "constraints": {"vocabulary": {"kind": "class"}}}
    for bad in ("urn:a> } #", "urn:a b", "urn:a{", 'urn:a"', "urn:a\\", "urn:a^", "urn:a|", "urn:a`", ""):
        with pytest.raises(predef.PredefinedError):
            predef.bind(_free([iri], "SELECT ?s WHERE { ?s a ?i }"), {"i": bad}, None)


_S05 = []   # S-05 corrigé (commit fix(secu))


@pytest.mark.parametrize("value", ["1e999", "9" * 400, "-" + "9" * 400, 1e308 * 10, "inf", "nan", "NaN", "Infinity", "1_0", "١٢٣", "0x10", "1e5", " 7 ", "7,5", "--1", "+-1"])
def test_number_values_never_leak_a_non_finite_term(value):
    p = {"name": "n", "type": "number", "labels": {"fr": "N"}, "required": True, "constraints": {}}
    e = _free([p], "SELECT ?s WHERE { ?s ?p ?o FILTER(?o = ?n) }")
    try:
        out = predef.bind(e, {"n": value}, None)
    except predef.PredefinedError:
        return
    assert "inf" not in out.lower().replace("info", "") and "nan" not in out.lower()


def test_huge_number_is_a_clean_validation_error_not_a_crash():
    """S-05 : un nombre de 400 chiffres devenait un `inf` interne, puis une GuidedError non rattrapée (HTTP 500)."""
    p = {"name": "n", "type": "number", "labels": {"fr": "N"}, "required": True, "constraints": {}}
    e = _free([p], "SELECT ?s WHERE { ?s ?p ?o FILTER(?o = ?n) }")
    with pytest.raises(predef.PredefinedError):
        predef.bind(e, {"n": "9" * 400}, None)


@pytest.mark.parametrize("value", ["２０２５-01-01", "2025-01-01\n", "2025-01-01 ", "2025-1-1", "2025-01-01T00:00:00", "٢٠٢٥-٠١-٠١", "2025-13-01", "0000-00-00"])
def test_date_values(value):
    p = {"name": "d", "type": "date", "labels": {"fr": "D"}, "required": True, "constraints": {}}
    e = _free([p], "SELECT ?s WHERE { ?s ?p ?o FILTER(?o > ?d) }")
    try:
        out = predef.bind(e, {"d": value}, None)
    except predef.PredefinedError:
        return
    assert re.search(r'VALUES \(\?d\) \{ \("\d{4}-\d{2}-\d{2}"\^\^xsd:date|VALUES \(\?d\) \{ \("[^"\\]*"\^\^<http://www.w3.org/2001/XMLSchema#date>', out)


@pytest.mark.parametrize("sparql", [
    "# { not this one\nSELECT ?s WHERE { ?s ?p ?v . FILTER(?v = ?name) }",
    'SELECT ?s (CONCAT("{", "}") AS ?b) WHERE { ?s ?p ?v . FILTER(?v = ?name) }',
    "SELECT ?s WHERE { ?s <http://x/p#a> ?v . FILTER(?v = ?name) } # } {",
    "PREFIX a: <http://x/{>\nSELECT ?s WHERE { ?s ?p ?v . FILTER(?v = ?name) }",
])
def test_values_clause_goes_after_the_real_where_brace(sparql):
    out = predef.bind(_free([_text()], sparql), {"name": "x"}, None)
    assert out.count("VALUES (?name)") == 1
    try:
        named_endpoints.check_read_only(out)
    except EndpointError as exc:        # le modèle avec IRI « { » est invalide en SPARQL : refus propre, pas d'exécution
        assert exc.status == 422


def test_less_than_operator_before_where_brace():
    sparql = 'SELECT (IF(?name<"b","x","y") AS ?z) WHERE { ?s ?p ?v . FILTER(?v = ?name && ?v>"a") }'
    out = predef.bind(_free([_text()], sparql), {"name": "x"}, None)
    assert out.index("VALUES") > out.index("WHERE")


# ============================================================================================ (4) fichier de configuration

DOC = {"contract_version": "0.2.0", "queries": [{"id": "q1", "labels": {"fr": "Q"}, "sparql": "SELECT ?s WHERE { ?s ?p ?o }"}]}
BASE = {"contract_version": "0.2.0", "endpoints": [{"id": "project-store", "labels": {"fr": "P"}, "kind": "host", "provider": "ontoforge"}]}


def write(d: Path, name: str, data: Any) -> Path:
    p = d / name
    p.write_text(data if isinstance(data, str) else (json.dumps(data) if name.endswith(".json") else yaml.safe_dump(data, allow_unicode=True)), encoding="utf-8")
    return p


def kinds(cfg: ic.InstanceConfig) -> str:
    return " | ".join(f"{n.path}:{n.message}" for n in cfg.notices)


@pytest.mark.parametrize("name,text", [
    ("alias", "contract_version: '0.2.0'\nx: &a [1]\ny: *a\n"),
    ("merge-key", "contract_version: '0.2.0'\nbase: &b {id: a}\nm:\n  <<: *b\n"),
    ("python-object", "contract_version: '0.2.0'\nx: !!python/object/apply:os.system ['touch {marker}']\n"),
    ("python-name", "contract_version: '0.2.0'\nx: !!python/name:os.system\n"),
    ("binary-tag", "contract_version: '0.2.0'\nx: !!binary |\n  AAAA\n"),
    ("custom-tag", "contract_version: '0.2.0'\nx: !evil {a: 1}\n"),
    ("complex-key", "contract_version: '0.2.0'\n? [a, b]\n: c\n"),
    ("tab-indent", "contract_version: '0.2.0'\nendpoints:\n\t- id: a\n"),
    ("unclosed", "contract_version: '0.2.0'\nendpoints: [\n"),
    ("multi-doc", "contract_version: '0.2.0'\n---\ncontract_version: '0.2.0'\n"),
    ("deep", "x: " + "[" * 20000 + "]" * 20000 + "\n"),
    ("nul", "contract_version: '0.2.0'\x00\n"),
])
def test_hostile_yaml_is_ignored_without_execution(tmp_path, name, text):
    marker = tmp_path / "pwned"
    p = write(tmp_path, "query-config.yaml", text.replace("{marker}", str(marker)))
    cfg = ic.load(p)
    assert not marker.exists() and cfg.present and not cfg.queries
    assert cfg.notices, name
    assert str(tmp_path) not in kinds(cfg)        # aucun chemin du serveur dans les avertissements


def test_file_size_and_encoding_limits(tmp_path):
    big = write(tmp_path, "query-config.yaml", "contract_version: '0.2.0'\n# " + "x" * (ic.MAX_FILE_BYTES + 10) + "\n")
    assert "trop volumineux" in kinds(ic.load(big))
    bad = tmp_path / "enc.yaml"
    bad.write_bytes(b"contract_version: '0.2.0'\nx: \xff\xfe\n")
    assert "UTF-8" in kinds(ic.load(bad))
    bom = tmp_path / "bom.yaml"
    bom.write_bytes("\ufeffcontract_version: '0.2.0'\n".encode())
    ic.load(bom)                                                  # ne lève jamais
    missing = ic.load(tmp_path / "absent.yaml")
    assert missing.present and not missing.queries and "introuvable" in kinds(missing) and str(tmp_path) not in kinds(missing)
    fifo = tmp_path / "fifo.json"
    assert not hasattr(os, "mkfifo") or fifo.write_text("{}") is not None


def test_duplicate_keys_are_reported_and_last_wins(tmp_path):
    p = write(tmp_path, "query-config.yaml", "contract_version: '0.2.0'\ndefault_endpoint: a\ndefault_endpoint: project-store\nendpoints:\n"
                                             "  - {id: project-store, labels: {fr: P}, kind: host, provider: ontoforge}\n")
    cfg = ic.load(p)
    assert "clé en double" in kinds(cfg) and cfg.default_endpoint == "project-store"


@pytest.mark.parametrize("ref", [
    "../outside.json", "sub/../../outside.json", "/etc/passwd", "C:/x.json", "..\\outside.json", "a/./../../outside.json", "http://127.0.0.1/q.json",
    "file:///etc/passwd", "outside.json\x00", ".hidden.json", "%2e%2e/outside.json", "sub//..//..//outside.json", "link.json", "linkdir/outside.json", "x" * 300 + ".json",
    "doc.txt", "doc.json\n", " doc.json",
])
def test_predefined_file_name_cannot_leave_the_config_folder(tmp_path, ref):
    out = tmp_path / "outside"
    out.mkdir()
    write(out, "outside.json", DOC)
    d = tmp_path / "cfg"
    (d / "sub").mkdir(parents=True)
    write(d, "doc.txt", DOC)
    if hasattr(os, "symlink"):
        os.symlink(out / "outside.json", d / "link.json")
        os.symlink(out, d / "linkdir")
    p = write(d, "query-config.json", {**BASE, "predefined_queries": ref})
    cfg = ic.load(p)
    assert cfg.queries == () and cfg.notices
    assert str(tmp_path) not in kinds(cfg) and "root:" not in kinds(cfg)


def test_predefined_file_name_control_case(tmp_path):
    d = tmp_path / "cfg"
    (d / "sub").mkdir(parents=True)
    write(d / "sub", "doc.json", DOC)
    cfg = ic.load(write(d, "query-config.json", {**BASE, "predefined_queries": "sub/doc.json"}))
    assert [q["id"] for q in cfg.queries] == ["q1"] and not cfg.notices


def test_nan_timeout_is_ignored(tmp_path):
    ep_ = {"id": "cat", "labels": {"fr": "C"}, "kind": "sparql-http", "url": "https://sparql.example.org/q"}
    text = json.dumps({"contract_version": "0.2.0", "endpoint_policy": {"allowed_hosts": [HOST]}, "endpoints": [ep_]}).replace('"kind"', '"timeout_s": NaN, "kind"')
    assert ic.load(write(tmp_path, "query-config.json", text)).endpoints == ()
    y = "contract_version: '0.2.0'\nendpoint_policy: {allowed_hosts: [%s]}\nendpoints:\n  - {id: cat, labels: {fr: C}, kind: sparql-http, url: 'https://sparql.example.org/q', timeout_s: .nan}\n" % HOST
    assert ic.load(write(tmp_path, "query-config.yaml", y)).endpoints == ()


def test_schema_lite_pattern_semantics_trailing_newline():
    """S-13 (corrigé) : les motifs du contrat suivent la sémantique ECMA 262 du cœur TypeScript : un retour ligne final est refusé."""
    errs = schema_lite.validate({"id": "cat\n", "labels": {"fr": "C"}, "kind": "host"}, "urn:qgi:contracts:config#/$defs/endpoint")
    assert errs
    errs = schema_lite.validate({"id": "cat", "labels": {"fr": "C"}, "kind": "sparql-http", "url": "https://a.example/q", "headers": {"Accept": "x\n"}},
                                "urn:qgi:contracts:config#/$defs/endpoint")
    assert errs
    assert ic.resolve_auth("cat\n") is None


@pytest.mark.parametrize("hdr", ["Host", "Content-Length", "Transfer-Encoding", "Connection", "Expect", "Upgrade", "Proxy-Connection", "Te", "Trailer", "Accept-Encoding"])
def test_framing_headers_are_refused_in_endpoint_config(hdr, tmp_path):
    """S-14 (corrigé côté hôte) : refus au chargement par OntoForge ; la liste du contrat commun reste à étendre avec le cœur (L72)."""
    e = {"id": "cat", "labels": {"fr": "C"}, "kind": "sparql-http", "url": "https://a.example/q", "headers": {hdr: "x"}}
    cfg = ic.load(write(tmp_path, "query-config.json", {"contract_version": "0.2.0", "endpoint_policy": {"allowed_hosts": ["a.example"]}, "endpoints": [e]}))
    assert cfg.endpoints == () and cfg.notices[0].path == f"/endpoints/0/headers/{hdr}"


@pytest.mark.parametrize("hdr", ["Authorization", "authorization", "AUTHORIZATION", "Proxy-Authorization", "Cookie", "Set-Cookie", "X-Api-Key", "api-key", "X-Auth-Token"])
def test_auth_headers_are_refused_in_endpoint_config(hdr):
    e = {"id": "cat", "labels": {"fr": "C"}, "kind": "sparql-http", "url": "https://a.example/q", "headers": {hdr: "x"}}
    assert schema_lite.validate(e, "urn:qgi:contracts:config#/$defs/endpoint")


# ============================================================================================ (5) secrets

def test_secret_never_leaves_the_server(monkeypatch, tmp_path, fake_factory, caplog):
    import logging
    secret = fake_secret()
    monkeypatch.setenv("ONTOFORGE_ENDPOINT_AUTH_CAT", "bearer:" + secret)
    monkeypatch.setattr(ic, "auth_transport_ok", lambda url: True)   # serveur factice local en http (S-16 testé à part)
    echo = fake_factory(lambda h, b: send_json(h, ("erreur interne " + h.headers.get("authorization", "") + " " + HOST).encode(), 500))
    use_policy(monkeypatch, [HOST])
    caplog.set_level(logging.DEBUG)
    with pytest.raises(EndpointError) as e:
        named_endpoints.execute(None, ep(echo.url, auth_ref="cat"), Q)
    assert echo.seen[0]["headers"]["authorization"] == "Bearer " + secret      # le serveur l'a bien envoyé…
    blob = str(e.value) + repr(ep(echo.url, auth_ref="cat")) + json.dumps(ep(echo.url, auth_ref="cat").admin("fr")) + json.dumps(ep(echo.url, auth_ref="cat").public("fr"))
    assert secret not in blob and "erreur interne" not in blob                  # … sans retour : ni erreur, ni vue, ni extrait de réponse
    assert secret not in caplog.text and secret not in "\n".join(r.getMessage() for r in caplog.records)
    for bad in ("bearer:", "basic:onlyuser", "bearer:a\nb", "basic:u:p\nq", "token:x", "", "  "):
        monkeypatch.setenv("ONTOFORGE_ENDPOINT_AUTH_BAD", bad)
        assert ic.resolve_auth("bad") is None


@pytest.mark.parametrize("ref", ["a b", "../x", "x/../y", "x;y", "x\u0000", "1abc", "", "a" * 65, "ONTOFORGE_ENDPOINT_AUTH_X", "x\ny"])
def test_auth_ref_cannot_name_an_arbitrary_variable(monkeypatch, ref):
    monkeypatch.setenv("PATH_SECRET_TEST", "bearer:zzz")
    monkeypatch.setenv("ONTOFORGE_ENDPOINT_AUTH_" + re.sub(r"[^A-Z0-9]", "_", ref.upper()), "bearer:zzz")
    got = ic.resolve_auth(ref)
    assert got is None or ic.auth_env_name(ref).startswith("ONTOFORGE_ENDPOINT_AUTH_")


def test_secret_file_variant_and_failure_closed(monkeypatch, tmp_path):
    f = tmp_path / "s"
    f.write_text("bearer:" + fake_secret(), encoding="utf-8")
    monkeypatch.setenv("ONTOFORGE_ENDPOINT_AUTH_VIAFILE_FILE", str(f))
    assert ic.resolve_auth("viafile")[0] == "bearer"
    monkeypatch.setenv("ONTOFORGE_ENDPOINT_AUTH_GONE_FILE", str(tmp_path / "nope"))
    assert ic.resolve_auth("gone") is None


def test_credentials_are_not_sent_over_cleartext_http(monkeypatch, tmp_path):
    monkeypatch.setenv("ONTOFORGE_ENDPOINT_AUTH_CAT", "bearer:" + fake_secret())
    cfg = {"contract_version": "0.2.0", "endpoint_policy": {"allowed_hosts": [HOST]},
           "endpoints": [{"id": "cat", "labels": {"fr": "C"}, "kind": "sparql-http", "url": f"http://{HOST}/q", "auth_ref": "cat"}]}
    assert ic.load(write(tmp_path, "query-config.json", cfg)).endpoints == ()
    with pytest.raises(EndpointError) as e:                                     # et à l'appel, même sans passer par le chargement
        named_endpoints.execute(None, ep(f"http://{HOST}/q", auth_ref="cat"), Q)
    assert e.value.status == 403


# ============================================================================================ (7) déni de service

def test_oversized_response_is_cut_early(monkeypatch, fake_factory):
    monkeypatch.setenv("ONTOFORGE_QUERY_MAX_RESPONSE_MB", "1")
    sent = {"n": 0}

    def flood(h, b):
        h.send_response(200)
        h.send_header("Content-Type", "application/json")
        h.send_header("Transfer-Encoding", "chunked")
        h.end_headers()
        blk = b"x" * 65536
        for _ in range(400):
            h.wfile.write(b"%x\r\n%s\r\n" % (len(blk), blk))
            sent["n"] += len(blk)

    srv = fake_factory(flood)
    use_policy(monkeypatch, [HOST])
    with pytest.raises(EndpointError) as e:
        named_endpoints.execute(None, ep(srv.url), Q)
    assert e.value.code == "too-large" and "127.0.0.1" not in str(e.value)
    assert sent["n"] < 16 * 1024 * 1024                  # la lecture s'arrête bien avant les 26 Mo proposés


def test_compressed_response_is_refused_and_identity_requested(monkeypatch, fake_factory):
    bomb = gzip.compress(b"0" * (50 * 1024 * 1024))
    srv = fake_factory(lambda h, b: send_json(h, bomb, headers={"Content-Encoding": "gzip"}))
    use_policy(monkeypatch, [HOST])
    with pytest.raises(EndpointError) as e:
        named_endpoints.execute(None, ep(srv.url), Q)
    assert "compressée" in str(e.value) and srv.seen[0]["headers"]["accept-encoding"] == "identity"


@pytest.mark.parametrize("enc", ["br", "deflate", "GZIP", "gzip, identity", "compress", "zstd"])
def test_any_content_encoding_is_refused(monkeypatch, fake_factory, enc):
    srv = fake_factory(lambda h, b: send_json(h, b"{}", headers={"Content-Encoding": enc}))
    use_policy(monkeypatch, [HOST])
    with pytest.raises(EndpointError):
        named_endpoints.execute(None, ep(srv.url), Q)


def test_slow_drip_response_is_cut_at_the_deadline(monkeypatch, fake_factory):
    """S-01 : `iter_raw(65536)` regroupait les octets en morceaux de 64 Kio avant de rendre la main ; un serveur qui envoie un octet toutes
    les 0,4 s ne laissait jamais la boucle vérifier l'échéance : le fil du serveur restait pris tant que l'endpoint continuait."""
    def drip(h, b):
        h.send_response(200)
        h.send_header("Content-Type", "application/json")
        h.send_header("Transfer-Encoding", "chunked")
        h.end_headers()
        head = b'{"head":{"vars":["s"]},"results":{"bindings":['
        h.wfile.write(b"%x\r\n%s\r\n" % (len(head), head))
        h.wfile.flush()
        t0 = time.time()
        while time.time() - t0 < 8 and not srv.stop.is_set():
            time.sleep(0.4)
            h.wfile.write(b"1\r\n \r\n")
            h.wfile.flush()

    srv = fake_factory(drip)
    use_policy(monkeypatch, [HOST])
    t0 = time.monotonic()
    with pytest.raises(EndpointError) as e:
        named_endpoints.execute(None, ep(srv.url, timeout_s=1.0), Q)
    assert e.value.status == 504
    assert time.monotonic() - t0 < 4.0, "l'échéance de 1 s n'a pas coupé la réponse au goutte-à-goutte"


def test_deeply_nested_json_is_a_clean_502(monkeypatch, fake_factory):
    """S-06 : un JSON profondément imbriqué lève RecursionError (pas ValueError) : erreur 500 non rattrapée."""
    srv = fake_factory(lambda h, b: send_json(h, b"[" * 200000 + b"]" * 200000))
    use_policy(monkeypatch, [HOST])
    with pytest.raises(EndpointError) as e:
        named_endpoints.execute(None, ep(srv.url), Q)
    assert e.value.status == 502


@pytest.mark.parametrize("body", [b"", b"null", b"[]", b'"x"', b'{"head": 1}', b'{"head":{"vars":[1,{}]},"results":{"bindings":[1]}}', b'{"results":{"bindings":"x"}}',
                                  b'{"head":{"vars":["s"]},"results":{"bindings":[{"s":{"type":"uri","value":{"a":1}}}]}}', b"\xff\xfe", b'{"boolean": {"x": 1}}'])
def test_garbage_json_is_a_clean_error_or_an_empty_result(monkeypatch, fake_factory, body):
    srv = fake_factory(lambda h, b: send_json(h, body))
    use_policy(monkeypatch, [HOST])
    try:
        named_endpoints.execute(None, ep(srv.url), Q)
    except EndpointError as e:
        assert e.status == 502


def test_concurrent_calls_to_a_slow_endpoint_are_bounded(monkeypatch, fake_factory):
    def slow(h, b):
        time.sleep(1.2)
        send_json(h)

    srv = fake_factory(slow)
    use_policy(monkeypatch, [HOST])
    ts = [threading.Thread(target=lambda: _quiet(lambda: named_endpoints.execute(None, ep(srv.url, timeout_s=5.0), Q))) for _ in range(12)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert srv.peak <= 8, f"{srv.peak} appels simultanés vers le même endpoint"


def _quiet(fn: Callable[[], Any]) -> None:
    try:
        fn()
    except Exception:  # noqa: BLE001
        pass


@pytest.mark.xfail(strict=True, reason="S-08 : longueur du SPARQL libre non plafonnée (suivi au lot suivant)")
def test_free_sparql_has_a_length_cap():
    from ontoforge.api.queries import RunRequest
    prop = RunRequest.model_json_schema()["properties"]["sparql"]
    assert any("maxLength" in x for x in prop.get("anyOf", [prop]))


# ============================================================================================ (8) XSS : garde statique du front

def test_l74_front_files_have_no_raw_html_sinks():
    root = Path(__file__).resolve().parents[2] / "frontend" / "src"
    files = [root / "screens/queries/Predefined.tsx", root / "screens/queries/predefined.ts", root / "screens/queries/Results.tsx"]
    admin = (root / "screens/admin/Admin.tsx").read_text(encoding="utf-8")
    files_text = {str(f): f.read_text(encoding="utf-8") for f in files}
    files_text["Admin.tsx::QueryConfig"] = admin[admin.index("function QueryConfig"):]
    for name, text in files_text.items():
        for sink in ("dangerouslySetInnerHTML", "innerHTML", "insertAdjacentHTML", "outerHTML", "document.write", "eval(", "new Function", "javascript:"):
            assert sink not in text, f"{name} : {sink}"
        assert not re.search(r"href=\{[^}]*(\.value|\.label|\.url|\.message)", text), name       # lien construit depuis une donnée d'endpoint ou de config


# ============================================================================================ (6) contrôle d'accès, route par route

from tests.test_collab import ENV, User  # noqa: E402

SECRET_VALUE = fake_secret()


def _q(qid: str, sparql: str = "SELECT ?s WHERE { ?s ?p ?o }", params: Optional[list[dict[str, Any]]] = None, endpoint: str = "ext") -> dict[str, Any]:
    return {"id": qid, "labels": {"fr": "Q " + qid, "en": "Q " + qid}, "sparql": sparql, "endpoint": endpoint, "parameters": params or []}


@pytest.fixture(scope="module")
def acl(tmp_path_factory):
    """Application avec authentification (alice administratrice, bob et carol comptes ordinaires), un endpoint nommé sur serveur factice
    avec identifiant serveur, des requêtes dont une réservée au projet « Compta » et au rôle propriétaire."""
    from ontoforge.auth import limiter
    mp = pytest.MonkeyPatch()
    d = tmp_path_factory.mktemp("l74secu")
    srv = Fake(lambda h, b: send_json(h))
    real = netguard.resolve_checked
    mp.setattr(netguard, "resolve_checked", lambda host, port, strict=False: ["127.0.0.1"] if host == HOST else real(host, port, strict))
    mp.setenv("ONTOFORGE_DATA", str(d))
    mp.setenv("ONTOFORGE_LOCAL_STORE_DIR", str(d / "ls"))
    for k in ("ONTOFORGE_PUBLIC", "ONTOFORGE_AUTH_USERS_FILE"):
        mp.delenv(k, raising=False)
    for k, v in ENV.items():
        mp.setenv(k, v)
    mp.setenv("ONTOFORGE_AUTH_ADMINS", "alice")
    mp.setenv("ONTOFORGE_ENDPOINT_AUTH_CAT", "bearer:" + SECRET_VALUE)
    mp.setattr(ic, "auth_transport_ok", lambda url: True)   # S-16 : le serveur factice local parle http ; la règle est testée à part
    num = {"name": "n", "type": "number", "labels": {"fr": "N"}, "required": True, "constraints": {}}
    txt = {"name": "t", "type": "text", "labels": {"fr": "T"}, "required": True, "constraints": {"max_length": 50}}
    cfg = {"contract_version": "0.2.0", "default_endpoint": "ext",
           "endpoint_policy": {"allowed_hosts": [HOST]},
           "endpoints": [{"id": "project-store", "labels": {"fr": "P"}, "kind": "host", "provider": "ontoforge"},
                         {"id": "ext", "labels": {"fr": "Externe"}, "kind": "sparql-http", "url": srv.url, "auth_ref": "cat", "max_rows": 50}],
           "predefined_queries": {"contract_version": "0.2.0", "queries": [
               _q("open_q"), _q("secret_q"), _q("num_q", "SELECT ?s WHERE { ?s ?p ?o FILTER(?o = ?n) }", [num]),
               _q("txt_q", "SELECT ?s WHERE { ?s ?p ?o FILTER(?o = ?t) }", [txt])]},
           "predefined_access": {"secret_q": {"projects": ["Compta"], "roles": ["owner"]}}}
    (d / "query-config.json").write_text(json.dumps(cfg), encoding="utf-8")
    mp.setenv(ic.ENV_PATH, str(d / "query-config.json"))
    ic.reload()
    limiter.reset()
    from ontoforge.main import create_app
    app = create_app()
    users = {n: User(app, n) for n in ("alice", "bob", "carol")}
    yield users, srv, d
    srv.close()
    mp.undo()
    ic.reset()


def mkproject(u: User, name: str) -> str:
    r = u.post("/api/projects", json={"name": name}, rev=None)
    assert r.status_code in (200, 201), r.text
    return r.json()["id"]


def test_config_loaded_without_warnings(acl):
    assert ic.current().notices == () and {q["id"] for q in ic.current().queries} == {"open_q", "secret_q", "num_q", "txt_q"}


def test_anonymous_gets_401_everywhere(acl):
    from fastapi.testclient import TestClient
    from ontoforge.main import create_app
    c = TestClient(create_app(), base_url="https://testserver")
    for m, u in (("GET", "/api/admin/query-config"), ("POST", "/api/admin/query-config/reload"), ("GET", "/api/projects/p/query/predefined"),
                 ("POST", "/api/projects/p/query/predefined/open_q/run"), ("GET", "/api/projects/p/query/endpoints"), ("GET", "/api/projects/p/query/qgi-config")):
        assert c.request(m, u).status_code == 401, (m, u)


def test_admin_routes_need_admin_csrf_and_same_origin(acl):
    users, _, _ = acl
    for name in ("bob", "carol"):
        assert users[name].get("/api/admin/query-config").status_code == 403
        assert users[name].post("/api/admin/query-config/reload", rev=None).status_code == 403
    a = users["alice"]
    assert a.get("/api/admin/query-config").status_code == 200
    assert a.c.post("/api/admin/query-config/reload").status_code == 403                                             # sans jeton CSRF
    assert a.post("/api/admin/query-config/reload", rev=None, headers={"Origin": "https://evil.example"}).status_code == 403
    assert a.post("/api/admin/query-config/reload", rev=None).status_code == 200


def test_non_admin_sees_no_warnings_paths_or_secret_names(acl):
    users, _, d = acl
    pid = mkproject(users["bob"], "BobOnly")
    blob = ""
    for url in (f"/api/projects/{pid}/query/predefined", f"/api/projects/{pid}/query/endpoints", f"/api/projects/{pid}/query/qgi-config"):
        r = users["bob"].get(url)
        assert r.status_code == 200, url
        blob += r.text
    for needle in (str(d), HOST, "127.0.0.1", SECRET_VALUE, "auth_ref", "ONTOFORGE_", "Bearer", ":" + str(acl[1].port)):
        assert needle not in blob.replace("category", ""), needle
    assert '"admin"' not in users["bob"].get(f"/api/projects/{pid}/query/predefined").text


def test_foreign_project_is_invisible_on_every_new_route(acl):
    users, _, _ = acl
    pid = mkproject(users["alice"], "AliceSeule")
    for m, suffix, kw in (("GET", "query/predefined", {}), ("GET", "query/endpoints", {}), ("GET", "query/qgi-config", {}),
                          ("POST", "query/predefined/open_q/run", {"json": {}}), ("POST", "query/run", {"json": {"sparql": Q, "config_endpoint": "ext"}})):
        r = users["carol"].req(m, f"/api/projects/{pid}/{suffix}", rev=None, **kw)
        assert r.status_code == 404, (suffix, r.status_code)


def test_hidden_query_and_unknown_query_are_indistinguishable(acl):
    users, _, _ = acl
    pid = mkproject(users["bob"], "SansCompta")
    a = users["bob"].post(f"/api/projects/{pid}/query/predefined/secret_q/run", rev=None, json={})
    b = users["bob"].post(f"/api/projects/{pid}/query/predefined/inconnue_q/run", rev=None, json={})
    assert a.status_code == b.status_code == 404 and a.json() == b.json()
    assert "secret_q" not in {q["id"] for q in users["bob"].get(f"/api/projects/{pid}/query/predefined").json()["queries"]}


def test_predefined_access_cannot_be_obtained_by_naming_a_project(acl):
    users, _, _ = acl
    pid = mkproject(users["bob"], "Compta")
    assert "secret_q" not in {q["id"] for q in users["bob"].get(f"/api/projects/{pid}/query/predefined").json()["queries"]}
    assert users["bob"].post(f"/api/projects/{pid}/query/predefined/secret_q/run", rev=None, json={}).status_code == 404


def test_predefined_access_by_role_holds(acl):
    users, _, d = acl
    pid = mkproject(users["alice"], "Compta")                                                  # projet autorisé (par identifiant), bob lecteur
    cfg_path = d / "query-config.json"
    old = cfg_path.read_text(encoding="utf-8")
    cfg = json.loads(old)
    cfg["predefined_access"]["secret_q"]["projects"] = [pid]
    cfg_path.write_text(json.dumps(cfg), encoding="utf-8")
    ic.reload()
    try:
        assert users["alice"].post(f"/api/projects/{pid}/access/members", rev="*", json={"login": "bob", "role": "reader"}).status_code in (200, 201)
        assert "secret_q" in {q["id"] for q in users["alice"].get(f"/api/projects/{pid}/query/predefined").json()["queries"]}
        assert "secret_q" not in {q["id"] for q in users["bob"].get(f"/api/projects/{pid}/query/predefined").json()["queries"]}
        assert users["bob"].post(f"/api/projects/{pid}/query/predefined/secret_q/run", rev=None, json={}).status_code == 404
    finally:
        cfg_path.write_text(old, encoding="utf-8")
        ic.reload()


def test_reader_free_sparql_refused_on_endpoint_with_server_credential(acl):
    """S-03 (corrigé, D-L74-01) : sur un endpoint qui porte un identifiant serveur, requêtes libres (SPARQL ou arbre) fermées par défaut ;
    seules ses requêtes prédéfinies s'y exécutent. Le texte refusé n'atteint pas l'endpoint."""
    users, srv, _ = acl
    pid = mkproject(users["bob"], "LibreBob")
    before = len(srv.seen)
    for body in ({"sparql": "SELECT ?x WHERE { ?x ?y ?z }"}, {"guided": {"root": {"var": "x"}}}):
        r = users["bob"].post(f"/api/projects/{pid}/query/run", rev=None, json={**body, "config_endpoint": "ext"})
        assert r.status_code == 403 and r.json()["code"] == "not-configured", r.text
    assert len(srv.seen) == before
    r = users["bob"].post(f"/api/projects/{pid}/query/run", rev=None, json={"sparql": "SELECT ?x WHERE { ?x ?y ?z } LIMIT 1", "config_endpoint": "project-store"})
    assert r.status_code == 200, r.text                                         # sans identifiant serveur : ouvert


def test_free_sparql_opened_explicitly_per_endpoint(acl):
    """S-03 : ouverture explicite par l'administrateur (``endpoint_access.ext.free_sparql``), restreignable par projet (identifiant) et rôle."""
    users, srv, d = acl
    pid = mkproject(users["bob"], "LibreBob2")
    cfg_path = d / "query-config.json"
    old = cfg_path.read_text(encoding="utf-8")
    cfg = json.loads(old)
    try:
        cfg["endpoint_access"] = {"ext": {"free_sparql": True, "projects": [pid], "roles": ["owner"]}}
        cfg_path.write_text(json.dumps(cfg), encoding="utf-8")
        ic.reload()
        before = len(srv.seen)
        r = users["bob"].post(f"/api/projects/{pid}/query/run", rev=None, json={"sparql": "SELECT ?x WHERE { ?x ?y ?z }", "config_endpoint": "ext"})
        assert r.status_code == 200, r.text
        assert srv.seen[before]["headers"]["authorization"] == "Bearer " + SECRET_VALUE and SECRET_VALUE not in r.text
        other = mkproject(users["bob"], str(pid))                                # même NOM que l'identifiant autorisé : refusé
        r = users["bob"].post(f"/api/projects/{other}/query/run", rev=None, json={"sparql": "SELECT ?x WHERE { ?x ?y ?z }", "config_endpoint": "ext"})
        assert r.status_code == 403
        cfg["endpoint_access"] = {"ext": {"free_sparql": "yes"}}                  # règle invalide : fermée
        cfg_path.write_text(json.dumps(cfg), encoding="utf-8")
        assert any(n.path == "/endpoint_access/ext/free_sparql" for n in ic.reload().notices)
        r = users["bob"].post(f"/api/projects/{pid}/query/run", rev=None, json={"sparql": "SELECT ?x WHERE { ?x ?y ?z }", "config_endpoint": "ext"})
        assert r.status_code == 403
    finally:
        cfg_path.write_text(old, encoding="utf-8")
        ic.reload()


def test_client_cannot_choose_url_headers_or_credentials(acl):
    users, srv, _ = acl
    pid = mkproject(users["bob"], "Forge")
    before = len(srv.seen)
    r = users["bob"].post(f"/api/projects/{pid}/query/predefined/open_q/run", rev=None,
                          json={"endpoint": "http://127.0.0.1:1/", "headers": {"Authorization": "Bearer evil"}, "url": "http://169.254.169.254/", "auth_ref": "x"})
    assert r.status_code in (404, 422) and len(srv.seen) == before          # endpoint imposé par la requête : 422 ; inconnu : 404
    r = users["bob"].post(f"/api/projects/{pid}/query/predefined/open_q/run", rev=None,
                          json={"headers": {"Authorization": "Bearer evil", "Host": "evil"}, "url": "http://169.254.169.254/", "auth_ref": "x"})
    assert r.status_code == 200
    h = srv.seen[before]["headers"]
    assert h["authorization"] == "Bearer " + SECRET_VALUE and h.get("host", "").startswith(HOST) and "evil" not in json.dumps(h).replace("evil.example", "")


def test_run_errors_do_not_leak_hosts_ports_or_paths(acl):
    users, srv, d = acl
    pid = mkproject(users["bob"], "Erreurs")
    outs = []
    for body in ({"values": {"zz": 1}}, {"endpoint": "nope"}, {"limit": 0}, {"limit": 10**9}, {"values": {"a": {"x": 1}}}, {"values": {"k" * 40: 1}}, {"values": {"t": "x" * 3000}}):
        r = users["bob"].post(f"/api/projects/{pid}/query/predefined/txt_q/run", rev=None, json=body)
        assert r.status_code in (404, 422), (body, r.status_code)
        outs.append(r.text)
    blob = "".join(outs)
    for needle in (str(d), HOST, "127.0.0.1", SECRET_VALUE, str(srv.port)):
        assert needle not in blob


def test_lone_surrogate_and_control_values_do_not_crash_the_route(acl):
    users, _, _ = acl
    pid = mkproject(users["bob"], "Surrogate")
    for raw in ('{"values": {"t": "\\ud800"}}', '{"values": {"t": "a\\u0000b"}}', '{"values": {"t": "\\udfff\\ud800x"}}'):
        r = users["bob"].post(f"/api/projects/{pid}/query/predefined/txt_q/run", rev=None, content=raw, headers={"Content-Type": "application/json"})
        assert r.status_code < 500, (raw, r.status_code, r.text[:200])


def test_huge_number_value_is_422_on_the_route(acl):
    users, _, _ = acl
    pid = mkproject(users["bob"], "Gros")
    r = users["bob"].post(f"/api/projects/{pid}/query/predefined/num_q/run", rev=None, content='{"values": {"n": ' + "9" * 400 + "}}",
                          headers={"Content-Type": "application/json"})
    assert r.status_code == 422, r.status_code


def test_pydantic_422_shape_differs_from_proxy_error_shape(acl):
    """S-18 (info) : une valeur refusée par le modèle de requête (11 paramètres, nom trop long) donne le 422 FastAPI `detail: [...]`,
    pas le corps `{detail, code, status}` du contrat host-proxy.md."""
    users, _, _ = acl
    pid = mkproject(users["bob"], "Forme")
    r = users["bob"].post(f"/api/projects/{pid}/query/predefined/txt_q/run", rev=None, json={"values": {f"p{i}": 1 for i in range(11)}})
    assert r.status_code == 422 and "code" not in r.json() and "status" not in r.json()


@pytest.mark.xfail(strict=True, reason="S-04 : journalisation de chaque exécution à revoir (suivi au lot suivant)")
def test_reader_cannot_flush_the_activity_journal(acl):
    users, _, _ = acl
    from ontoforge.collab import access
    pid = mkproject(users["alice"], "Journal")
    users["alice"].post(f"/api/projects/{pid}/access/members", rev="*", json={"login": "bob", "role": "reader"})
    first = access.activity(pid, 500)[-1]
    for _ in range(520):
        assert users["bob"].post(f"/api/projects/{pid}/query/predefined/open_q/run", rev=None, json={}).status_code == 200
    assert first in access.activity(pid, 500), "l'entrée de création du projet a été évincée par 520 exécutions d'un lecteur"


def test_predefined_run_writes_only_the_activity_file_in_the_project_folder(acl):
    """Documente l'écart avec L40-02 (« aucune route de lecture ne modifie le dossier du projet ») : la route est classée lecture mais
    écrit `activity.jsonl`, et seulement ce fichier."""
    import hashlib
    from ontoforge.projects import store
    users, _, _ = acl
    pid = mkproject(users["bob"], "Empreinte")

    def tree() -> dict[str, str]:
        return {str(f.relative_to(store.project_dir(pid))): hashlib.sha256(f.read_bytes()).hexdigest() for f in store.project_dir(pid).rglob("*") if f.is_file()}
    before = tree()
    assert users["bob"].post(f"/api/projects/{pid}/query/predefined/open_q/run", rev=None, json={}).status_code == 200
    after = tree()
    changed = {k for k in set(before) | set(after) if before.get(k) != after.get(k)}
    assert changed <= {"activity.jsonl"}


def test_rate_limit_categories():
    from ontoforge import ratelimit
    assert ratelimit.category("/api/projects/p1/query/predefined/q1/run") == "heavy"
    assert ratelimit.category("/api/projects/p1/query/run") == "heavy"
    assert ratelimit.category("/api/admin/query-config/reload") is None          # plafond global seulement (administrateurs)
    assert ratelimit.category("/api/projects/p1/query/predefined/a/b/run") is None


def test_krk_export_contains_no_instance_configuration(acl):
    import zipfile, io
    users, _, d = acl
    pid = mkproject(users["alice"], "Export")
    r = users["alice"].get(f"/api/projects/{pid}/export.krk", rev=None)
    assert r.status_code == 200
    z = zipfile.ZipFile(io.BytesIO(r.content))
    blob = b"".join(z.read(n) for n in z.namelist())
    for needle in (SECRET_VALUE.encode(), b"query-config", b"ONTOFORGE_ENDPOINT_AUTH", HOST.encode(), str(d).encode()):
        assert needle not in blob


# ============================================================================================ défaut n° 2 de journal/L74/defauts.md (hors périmètre L74)

@pytest.mark.xfail(strict=True, reason="S-19 : endpoints temporaires et enregistrés : taille et encodage des réponses non bornés (hors L74, lot suivant)")
def test_temporary_endpoint_does_not_accept_compressed_or_unbounded_responses(fake_factory, monkeypatch):
    from ontoforge.queries import endpoint as ep_mod
    from ontoforge.settings.models import EndpointConfig
    srv = fake_factory(lambda h, b: send_json(h, gzip.compress(OK_JSON), headers={"Content-Encoding": "gzip"}))
    e = EndpointConfig(id="temporaire", name="T", url=f"http://127.0.0.1:{srv.port}/q", auth="none", timeout_s=5)
    try:
        ep_mod.run_select(e, Q, 10)
    except EndpointError:
        pass
    assert srv.seen[0]["headers"].get("accept-encoding") == "identity"
