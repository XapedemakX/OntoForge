"""L74 — protection SSRF des endpoints nommés ``sparql-http`` de la configuration d'instance : refus au chargement ET à chaque appel,
contrôle STRICT même en usage local (sans ONTOFORGE_PUBLIC ni authentification, sans exemption ONTOFORGE_EGRESS_ALLOW_INTERNAL),
adresses littérales (décimales, octales, hexadécimales, IPv6, IPv4 encapsulées), DNS vers du privé, rebinding, redirections refusées,
métadonnées cloud, schémas file: / gopher:, liste blanche, taille et délai bornés, aucun en-tête venu du client."""
from __future__ import annotations

import socket

import httpcore
import httpx
import pytest

from ontoforge import netguard
from ontoforge.queries import instance_config as ic, named_endpoints
from ontoforge.queries.endpoint import EndpointError

Q = "SELECT ?s WHERE { ?s ?p ?o }"
LITERALS = [
    "http://169.254.169.254/latest/meta-data/", "http://169.254.169.254/computeMetadata/v1/", "http://metadata.google.internal/",
    "http://metadata/", "http://localhost:7200/q", "http://127.0.0.1/q", "http://127.1/q", "http://0.0.0.0/q", "http://10.1.2.3/q",
    "http://172.16.0.9/q", "http://192.168.0.1/q", "http://100.64.0.1/q", "http://[::1]/q", "http://[fd00:ec2::254]/q", "http://[fe80::1]/q",
    "http://[::ffff:169.254.169.254]/q", "http://[::ffff:127.0.0.1]/q", "http://[64:ff9b::a9fe:a9fe]/q", "http://[2002:a9fe:a9fe::1]/q",
    "http://2852039166/q", "http://0xa9fea9fe/q", "http://0251.0376.0251.0376/q", "http://017700000001/q", "http://0x7f.1/q",
    "http://foo.internal/q", "http://printer.local/q", "http://intranet/q", "file:///etc/passwd", "gopher://example.org:70/_x",
    "ftp://example.org/q", "http://user:pw@example.org/q",
]


@pytest.fixture(autouse=True)
def local_mode(monkeypatch):
    """Usage local mono-utilisateur : la protection générale de netguard est inactive ; celle des endpoints nommés doit tenir."""
    for k in ("ONTOFORGE_PUBLIC", "ONTOFORGE_AUTH", "ONTOFORGE_EGRESS_ALLOW", "ONTOFORGE_EGRESS_ALLOW_INTERNAL"):
        monkeypatch.delenv(k, raising=False)
    assert not netguard.enabled()


def use_policy(monkeypatch, hosts):
    monkeypatch.setattr(ic, "current", lambda: ic.InstanceConfig(present=True, policy={"allowed_hosts": hosts}))


def ep(url, **kw):
    return ic.NamedEndpoint(id="x", labels={"fr": "X"}, kind="sparql-http", url=url, **kw)


def fake_dns(monkeypatch, mapping, calls=None):
    def gai(host, port, *a, **k):
        if calls is not None:
            calls.append(host)
        ips = mapping[host]
        ips = ips.pop(0) if ips and isinstance(ips[0], list) else ips
        return [(socket.AF_INET6 if ":" in ip else socket.AF_INET, socket.SOCK_STREAM, 6, "", (ip, port)) for ip in ips]
    monkeypatch.setattr(socket, "getaddrinfo", gai)


def mock(monkeypatch, handler):
    monkeypatch.setattr(netguard, "guarded_client", lambda timeout, strict=False: httpx.Client(transport=httpx.MockTransport(handler), timeout=timeout))


def raw(status, data, headers=None):
    """Réponse en flux (comme le réseau) : le serveur la lit par morceaux avec ``iter_raw``."""
    import json as _j
    body = data if isinstance(data, bytes) else _j.dumps(data).encode()
    return httpx.Response(status, stream=httpx.ByteStream(body), headers=headers or {})


def ok_json(req):
    return raw(200, {"head": {"vars": ["s"]}, "results": {"bindings": [{"s": {"type": "uri", "value": "urn:a"}}]}})


def host_of(url):
    from urllib.parse import urlsplit
    try:
        return urlsplit(url).hostname or "x"
    except ValueError:
        return "x"


# ---- au chargement -----------------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("url", LITERALS)
def test_internal_urls_ignored_at_load(tmp_path, url):
    import yaml
    d = {"contract_version": "0.2.0", "endpoint_policy": {"allowed_hosts": [host_of(url).strip("[]")]},
         "endpoints": [{"id": "x", "labels": {"fr": "X"}, "kind": "sparql-http", "url": url}]}
    p = tmp_path / "c.yaml"
    p.write_text(yaml.safe_dump(d), encoding="utf-8")
    cfg = ic.load(p)
    assert cfg.endpoints == () and cfg.notices and cfg.notices[0].path.startswith(("/endpoints/0", "/endpoint_policy"))


# ---- à l'appel (endpoint construit sans passer par le chargement) --------------------------------------------------------------

@pytest.mark.parametrize("url", LITERALS)
def test_internal_urls_refused_at_call(monkeypatch, url):
    use_policy(monkeypatch, [host_of(url).strip("[]"), host_of(url)])
    mock(monkeypatch, lambda req: pytest.fail("aucun appel sortant attendu"))
    with pytest.raises(EndpointError) as e:
        named_endpoints.execute(None, ep(url), Q)
    assert e.value.status == 403 and "169.254" not in str(e.value) and "10.1.2.3" not in str(e.value)


@pytest.mark.parametrize("ips", [["10.0.0.5"], ["169.254.169.254"], ["::1"], ["fd00:ec2::254"], ["::ffff:127.0.0.1"],
                                 ["93.184.216.34", "192.168.1.1"], ["100.64.0.7"], ["fe80::1"]])
def test_dns_resolving_to_internal_refused(monkeypatch, ips):
    use_policy(monkeypatch, ["sparql.example.org"])
    fake_dns(monkeypatch, {"sparql.example.org": ips})
    with pytest.raises(EndpointError) as e:
        named_endpoints.execute(None, ep("https://sparql.example.org/q"), Q)
    assert e.value.status == 403


def test_internal_allowlist_env_does_not_apply(monkeypatch):
    monkeypatch.setenv("ONTOFORGE_AUTH", "password")
    monkeypatch.setenv("ONTOFORGE_EGRESS_ALLOW_INTERNAL", "triplestore.corp.example,10.0.0.5")
    use_policy(monkeypatch, ["triplestore.corp.example", "10.0.0.5"])
    fake_dns(monkeypatch, {"triplestore.corp.example": ["10.0.0.5"]})
    for url in ("http://triplestore.corp.example/q", "http://10.0.0.5/q"):
        with pytest.raises(EndpointError) as e:
            named_endpoints.execute(None, ep(url), Q)
        assert e.value.status == 403


def test_connection_pinned_against_rebinding(monkeypatch):
    use_policy(monkeypatch, ["sparql.example.org"])
    calls, connected = [], []
    fake_dns(monkeypatch, {"sparql.example.org": [["93.184.216.34"], ["127.0.0.1"]]}, calls)

    def fake_connect(self, host, port, timeout=None, local_address=None, socket_options=None):
        connected.append(host)
        raise httpcore.ConnectError("pas de réseau")
    monkeypatch.setattr(httpcore.SyncBackend, "connect_tcp", fake_connect)
    with pytest.raises(EndpointError) as e:
        named_endpoints.execute(None, ep("https://sparql.example.org/q"), Q)
    assert e.value.status == 502 and connected == ["93.184.216.34"] and calls.count("sparql.example.org") == 1
    with pytest.raises(EndpointError) as e:          # seconde connexion : la nouvelle réponse DNS (bouclage) est refusée
        named_endpoints.execute(None, ep("https://sparql.example.org/q"), Q)
    assert e.value.status == 403


@pytest.mark.parametrize("location", ["http://169.254.169.254/latest/meta-data/", "http://127.0.0.1/", "https://sparql.example.org/other"])
def test_redirects_refused(monkeypatch, location):
    use_policy(monkeypatch, ["sparql.example.org"])
    seen = []

    def handler(req):
        seen.append(str(req.url))
        return httpx.Response(302, headers={"location": location})
    mock(monkeypatch, handler)
    with pytest.raises(EndpointError) as e:
        named_endpoints.execute(None, ep("https://sparql.example.org/q"), Q)
    assert e.value.status == 502 and "redirection" in str(e.value) and len(seen) == 1


def test_host_outside_allowlist_refused_at_call(monkeypatch):
    use_policy(monkeypatch, ["other.example.org"])
    mock(monkeypatch, lambda req: pytest.fail("aucun appel"))
    with pytest.raises(EndpointError) as e:
        named_endpoints.execute(None, ep("https://sparql.example.org/q"), Q)
    assert e.value.status == 403


def test_response_size_bounded(monkeypatch):
    use_policy(monkeypatch, ["sparql.example.org"])
    monkeypatch.setenv("ONTOFORGE_QUERY_MAX_RESPONSE_MB", "1")
    mock(monkeypatch, lambda req: raw(200, b"{" + b" " * (2 * 1024 * 1024) + b"}"))
    with pytest.raises(EndpointError, match="volumineuse"):
        named_endpoints.execute(None, ep("https://sparql.example.org/q"), Q)


def test_compressed_response_refused_and_identity_requested(monkeypatch):
    use_policy(monkeypatch, ["sparql.example.org"])
    seen = []

    def handler(req):
        seen.append(req.headers.get("accept-encoding"))
        return httpx.Response(200, content=b"\x1f\x8b", headers={"content-encoding": "gzip"})
    mock(monkeypatch, handler)
    with pytest.raises(EndpointError, match="compressée"):
        named_endpoints.execute(None, ep("https://sparql.example.org/q"), Q)
    assert seen == ["identity"]


def test_timeout_bounded_by_server(monkeypatch):
    use_policy(monkeypatch, ["sparql.example.org"])
    monkeypatch.setenv("ONTOFORGE_QUERY_MAX_TIMEOUT_S", "2")
    got = {}

    def client(timeout, strict=False):
        got["timeout"] = timeout

        def handler(req):
            raise httpx.ReadTimeout("lent", request=req)
        return httpx.Client(transport=httpx.MockTransport(handler), timeout=timeout)
    monkeypatch.setattr(netguard, "guarded_client", client)
    with pytest.raises(EndpointError) as e:
        named_endpoints.execute(None, ep("https://sparql.example.org/q", timeout_s=300), Q)
    assert e.value.status == 504 and got["timeout"] == 2


def test_only_configured_headers_and_read_only(monkeypatch):
    use_policy(monkeypatch, ["sparql.example.org"])
    seen = []

    def handler(req):
        seen.append(dict(req.headers))
        return ok_json(req)
    mock(monkeypatch, handler)
    res = named_endpoints.execute(None, ep("https://sparql.example.org/q", headers={"User-Agent": "OntoForge"}, method="GET"), Q, 10)
    assert res.rows and "authorization" not in seen[0] and seen[0]["user-agent"] == "OntoForge" and seen[0]["accept"].startswith("application/sparql-results+json")
    for bad, status in (("DELETE WHERE { ?s ?p ?o }", 403), ("INSERT DATA { <urn:a> <urn:b> <urn:c> }", 403),
                        ("SELECT * WHERE { SERVICE <http://10.0.0.1/> { ?s ?p ?o } }", 403), ("DESCRIBE <urn:a>", 422), ("SELEC nope", 422)):
        with pytest.raises(EndpointError) as e:
            named_endpoints.execute(None, ep("https://sparql.example.org/q"), bad)
        assert e.value.status == status, bad
    assert len(seen) == 1


def test_rows_bounded_by_endpoint_and_server(monkeypatch):
    use_policy(monkeypatch, ["sparql.example.org"])
    sent = []

    def handler(req):
        sent.append(req.content.decode())
        rows = [{"s": {"type": "uri", "value": f"urn:{i}"}} for i in range(50)]
        return raw(200, {"head": {"vars": ["s"]}, "results": {"bindings": rows}})
    mock(monkeypatch, handler)
    res = named_endpoints.execute(None, ep("https://sparql.example.org/q", max_rows=7), Q, 1000)
    assert len(res.rows) == 7 and res.truncated and "LIMIT+8" in sent[0]
    monkeypatch.setenv("ONTOFORGE_QUERY_MAX_ROWS", "3")
    res = named_endpoints.execute(None, ep("https://sparql.example.org/q", max_rows=1000), Q, None)
    assert len(res.rows) == 3
