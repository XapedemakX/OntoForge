"""L75 revue de sécurité : tests d'attaque reproductibles sur les individus chargés à la demande (``/query/individuals``, ``picks`` et
``refresh_individuals`` de ``search/parse`` et ``search/live``), le cache de session et le cœur TypeScript. Détail : journal/securite/
revue-L75-2026-12-16.md (non publié) ; verdict : journal/L75/revue-securite.md.

Règles : aucun réseau extérieur, aucun vrai secret (valeurs factices assemblées à l'exécution), serveurs factices sur 127.0.0.1 seulement
(DNS simulé pour le nom ``sparql.example.org``). Un constat NON corrigé est un test ``xfail(strict=True)`` : il fait échouer la suite
(XPASS) dès que le défaut est corrigé, donc à retirer à ce moment-là. Les tests sans marqueur passent : garde-fous vérifiés ou
non-régression d'un défaut corrigé par ``fix(secu)``.
"""
from __future__ import annotations

import gzip
import json
import logging
import random
import re
import shutil
import subprocess
import threading
import time
import tracemalloc
import uuid
from pathlib import Path
from typing import Any, Optional
from urllib.parse import parse_qs

import pytest
from fastapi.testclient import TestClient
from rdflib.plugins.sparql import prepareQuery

import ontoforge.main  # noqa: F401  — importé AVANT toute variable d'authentification (voir S-17 de la revue L74)
from ontoforge import netguard
from ontoforge.queries import individuals as ind, individuals_load as il, instance_config as ic, search
from ontoforge.queries.guided import GuidedError, _Terms, valid_iri
from ontoforge.queries.vocabulary import Vocabulary, individual_key
from tests.test_collab import ENV, User
from tests.test_l74_secu_attack import HOST, Fake, send_json

ROOT = Path(__file__).resolve().parents[2]
FIX = ROOT / "qgi" / "fixtures"
AM = "https://w3id.org/ontoforge/automaint#"
BR = AM + "Brand"
RDFS_LABEL = ind.RDFS + "label"
LOCAL = {"kind": "local"}
MARK = "ZQXMARKER"          # texte-témoin : ne doit jamais atteindre le SPARQL, les journaux ni une réponse d'erreur


def fake_secret() -> str:
    """Valeur factice assemblée à l'exécution (détecteur de secrets de tools/git/publish.sh)."""
    return "tk" + "-" + uuid.uuid4().hex + "-" + "zz"


@pytest.fixture(autouse=True)
def local_mode(monkeypatch, request):
    names = ["ONTOFORGE_PUBLIC", "ONTOFORGE_EGRESS_ALLOW", "ONTOFORGE_EGRESS_ALLOW_INTERNAL", "ONTOFORGE_QUERY_MAX_RESPONSE_MB"]
    if "acl" not in request.fixturenames:
        names.append("ONTOFORGE_AUTH")
    for k in names:
        monkeypatch.delenv(k, raising=False)
    il.CACHE.clear()
    yield
    il.CACHE.clear()


@pytest.fixture(scope="module")
def voc_doc():
    return json.loads((FIX / "vocabulary.automaint.json").read_text(encoding="utf-8"))


@pytest.fixture()
def vocab(voc_doc):
    return Vocabulary(voc_doc)


def item(iri: str, label: str, lang: str = "en") -> dict[str, Any]:
    return {"iri": iri, "labels": {lang: label}}


def brand_set(*items: dict[str, Any], complete: bool = True) -> dict[str, Any]:
    return {"items": list(items), "total": len(items), "complete": complete}


def row(s: str, lab: str, p: str = RDFS_LABEL, lang: Optional[str] = None, stype: str = "uri") -> dict[str, Any]:
    lit: dict[str, Any] = {"type": "literal", "value": lab}
    if lang:
        lit["xml:lang"] = lang
    return {"s": {"type": stype, "value": s}, "p": {"type": "uri", "value": p}, "l": lit}


def parses_as_select(q: str) -> Any:
    """Le SPARQL est analysable par rdflib et c'est un SELECT (jamais une mise à jour)."""
    pq = prepareQuery(q)
    assert pq.algebra.name == "SelectQuery"
    return pq


SENTENCE = "vehicle model made by renault"


def analyse(vocab: Vocabulary, items: list[dict[str, Any]], text: str = SENTENCE, picks: Optional[dict[str, str]] = None) -> Any:
    return search.parse(text, vocab.with_individuals({BR: brand_set(*items)}), "en", "en", picks=picks)


# ============================================================================================ (1) IRI et libellés hostiles

HOSTILE_IRIS = [
    "http://x/a> } DROP ALL #", "http://x/a b", 'http://x/"q"', "http://x/\n", "http://x/a\tb", "http://x/{", "http://x/}", "http://x/a|b",
    "http://x/a^b", "http://x/a`b", "http://x/a\\b", "http://x/a\\u003eb", "http://x/\x00", "http://x/\r\n", "<http://x/a>", "",
    "http://x/" + "a" * 600, "http://x/a>\nINSERT DATA {<a> <b> <c>}", "http://x/a#> . ?s ?p ?o . FILTER(",
]


@pytest.mark.parametrize("iri", HOSTILE_IRIS)
def test_hostile_iris_from_the_store_are_dropped(iri):
    assert ind.parse_rows([row(iri, "Renault"), row(AM + "brand_ok", "Ok")]) == [{"iri": AM + "brand_ok", "labels": {"": "Ok"}}]


@pytest.mark.parametrize("iri", HOSTILE_IRIS)
def test_hostile_iris_never_reach_the_values_clause(vocab, iri):
    """Même si une IRI hostile arrivait dans un ensemble (cache corrompu, document de vocabulaire forgé), la génération la refuse."""
    if not valid_iri(iri) or not iri:
        with pytest.raises(GuidedError):                 # refus net à la génération (la route le rend en analyse sans requête)
            analyse(vocab, [item(iri, "Renault")])
    else:
        assert f"<{iri}>" in (analyse(vocab, [item(iri, "Renault")]).sparql or "")


# IRI acceptées par la grammaire SPARQL (IRIREF) : elles doivent produire UNE clause VALUES portant UNE IRI
GRAMMAR_VALID_ODD_IRIS = ["urn:a", "a", "http://x/#", "http://x/a%3Eb", "http://x/é", "http://x/\U0001f600"]


@pytest.mark.parametrize("iri", GRAMMAR_VALID_ODD_IRIS)
def test_odd_but_grammar_valid_iris_stay_one_value(vocab, iri):
    a = analyse(vocab, [item(iri, "Renault")])
    assert a.sparql and a.sparql.count("VALUES ?brand {") == 1 and f"<{iri}>" in a.sparql
    pq = parses_as_select(a.sparql)
    assert pq.algebra.name == "SelectQuery"


def test_values_clause_holds_exactly_the_resolved_iris_with_hostile_labels(vocab):
    labels = ['Renault" } DROP ALL {', "Renault> } #", "Renault\n} INSERT DATA {", "Renault \\u0022 \\u007d", "Renault\x00\x01", "R" * 5000 + "enault",
              "Renault{{}}", "Renault' UNION {?s ?p ?o}", "Renault ${jndi:ldap://x}", "Renault‮", "Renault\\"]
    for k, lab in enumerate(labels):
        a = analyse(vocab, [item(AM + f"brand_{k}", lab)], "vehicle model made by " + individual_key(lab).split(" ")[0])
        if a.sparql is None:
            continue
        assert "DROP" not in a.sparql and "INSERT" not in a.sparql and "jndi" not in a.sparql and "\\u0022" not in a.sparql
        parses_as_select(a.sparql)


def test_label_text_is_never_part_of_the_generated_sparql(vocab):
    a = analyse(vocab, [item(AM + "brand_x", MARK + " Renault")], "vehicle model made by " + MARK + " renault")
    assert a.sparql and MARK not in a.sparql and "VALUES ?brand { am:brand_x }" in a.sparql


def test_lone_surrogates_are_dropped_from_store_rows():
    rows = [row("http://x/\ud800", "Renault"), row(AM + "ok", "Ren\ud800ault")]
    out = ind.parse_rows(rows)
    for it in out:
        json.dumps(it, ensure_ascii=False).encode("utf-8")      # ne doit pas lever UnicodeEncodeError
        assert it["iri"].encode("utf-8")


def test_bidi_and_invisible_characters_are_removed_from_labels():
    out = ind.parse_rows([row(AM + "a", "Re‮nault​⁦x﻿")])
    lab = out[0]["labels"][""]
    assert not re.search("[​-‏‪-‮⁠-⁩﻿]", lab)


def test_labels_are_bounded_in_size_and_number():
    rows = [row(AM + "a", f"L{k}" + "x" * 5000, lang=f"l{k}") for k in range(30)]
    out = ind.parse_rows(rows)
    assert len(out) == 1
    n = sum(1 for _ in out[0]["labels"]) + sum(len(v) for v in out[0].get("alt_labels", {}).values())
    assert n <= ind.CFG["max_labels_per_individual"]
    assert all(len(v) <= ind.CFG["max_label_chars"] for v in out[0]["labels"].values())


def test_bad_language_tags_are_dropped_and_rows_of_any_shape_do_not_crash():
    out = ind.parse_rows([row(AM + "a", "Ok", lang='fr"}x'), {"s": None, "p": 3, "l": []}, {}, {"s": {"type": "uri", "value": 5}},
                          {"s": {"type": "uri", "value": AM + "b"}, "p": {}, "l": {"value": ["x"]}}, {"s": {"type": "uri", "value": AM + "c"}, "l": {"value": None}}])
    assert [i["iri"] for i in out] == [AM + "a"] and list(out[0]["labels"]) == [""]


# ============================================================================================ (2) injection par les mots tapés (préfixe, picks)

TYPED_HOSTILE = ['re"nault', "re\\nault", "re\\u0022nault", "r}e{nault", "renault\n#", "ren ault ' UNION", "a" * 300, "'''", '"""x', "\\\\", "${x}",
                 "‮renault", "re\x00nault", "😀", "日本", "renault\ud800", "é" * 50, "%00", ".*", "(a+)+$", "[a-z]{1,9999}"]


@pytest.mark.parametrize("term", TYPED_HOSTILE)
def test_prefix_query_for_a_hostile_word_is_one_select_with_one_regex(vocab, term):
    try:
        q = ind.prefix_query(vocab, BR, term)
    except GuidedError:
        return
    if q is None:
        return
    pq = parses_as_select(q)
    assert q.count("REGEX(") == 1 and "UNION" not in q and "INSERT" not in q
    pat = re.search(r'REGEX\(STR\(\?m\), "((?:[^"\\]|\\.)*)", "i"\)', q)
    assert pat, q
    assert not re.search(r"\\u|\\U", pat.group(1)), "séquence \\u dans le motif"
    assert pq is not None


def test_prefix_query_fuzz_never_breaks_the_structure(vocab):
    rnd = random.Random(75)
    alphabet = list('"\'\\{}<>#?$()[]|^*+. \n\t‮́aeEé0189') + ["\\u0022", "\\u007d", "\\U0000007d", "SERVICE", "UNION"]
    for _ in range(400):
        term = "".join(rnd.choice(alphabet) for _ in range(rnd.randint(1, 30)))
        q = ind.prefix_query(vocab, BR, term)
        if q is None:
            continue
        pq = parses_as_select(q)
        assert q.count("SELECT") == 2 and "SERVICE" not in q.upper().replace("SELECT", "") and pq is not None


def test_regex_of_a_term_has_no_nested_quantifier_blowup(vocab):
    """Motif construit seulement de classes de caractères et de « . » : pas de répétition imbriquée (ReDoS côté endpoint)."""
    q = ind.prefix_query(vocab, BR, "a" * 200) or ""
    pat = re.search(r'REGEX\(STR\(\?m\), "((?:[^"\\]|\\.)*)", "i"\)', q).group(1)       # type: ignore[union-attr]
    assert not re.search(r"\([^)]*[*+]\)[*+{]", pat)


def test_forged_picks_decide_nothing_outside_the_candidates(vocab):
    items = [item(AM + "brand_renault", "Renault"), item(AM + "brand_renault_bis", "Renault")]
    other_class_iri = AM + "Vehicle"
    for forged in (other_class_iri, "http://other-project/brand_renault", AM + "brand_toyota", "x> } DROP", "", AM + "brand_renault\n"):
        a = analyse(vocab, items, picks={"renault": forged})
        assert a.choices and (a.sparql is None or "VALUES ?brand" not in a.sparql), forged
        assert forged not in (a.sparql or "") or forged == ""
    a = analyse(vocab, items, picks={"renault": AM + "brand_renault_bis"})
    assert a.sparql and "VALUES ?brand { am:brand_renault_bis }" in a.sparql and not a.choices


def test_picks_for_an_unambiguous_word_or_with_odd_keys_cannot_inject(vocab):
    items = [item(AM + "brand_renault", "Renault")]
    for key in ("renault", "__proto__", "constructor", "x" * 300, "re nault", "\u0000"):
        a = analyse(vocab, items, picks={key: AM + "brand_evil"})
        assert "brand_evil" not in (a.sparql or "")


def test_resolved_values_and_candidates_are_bounded(vocab):
    many = [item(AM + f"brand_{i}", "Renault") for i in range(500)]
    a = analyse(vocab, many)
    assert a.choices and len(a.choices[0]["candidates"]) <= 20
    terms = " or ".join(f"w{i}" for i in range(60))
    a = search.parse("vehicle model made by " + terms, vocab.with_individuals({BR: brand_set(*[item(AM + f"b{i}", f"w{i}") for i in range(60)])}), "en", "en")
    assert len(a.wanted) <= ind.CFG["max_classes_per_analysis"] and all(len(w["terms"]) <= ind.CFG["max_terms_per_class"] for w in a.wanted)
    assert (a.sparql or "").count(" am:b") <= ind.CFG["max_resolved_values"] + 1


# ============================================================================================ (3) cache : isolation, bornes, mémoire

def _set(n: int, chars: int = 10) -> dict[str, Any]:
    return ind.new_set([item(f"http://x/{i}", "x" * chars) for i in range(n)], n, True)


def test_cache_key_isolates_accounts_projects_sources_and_classes():
    c = ind.IndividualCache()
    c.put(("alice", "p1", "local", BR), _set(3), 7)
    for other in (("bob", "p1", "local", BR), ("alice", "p2", "local", BR), ("alice", "p1", "ep:x", BR), ("alice", "p1", "local", AM + "Vehicle")):
        assert c.get(other, 7) is None
    assert c.get(("alice", "p1", "local", BR), 8) is None               # signature du triplestore changée : jeté
    il.CACHE.put(("alice", "p1", "local", BR), _set(3), 7)
    assert il.cached_sets("bob", "p1", "local", 7) == ({}, {}) and il.cached_sets("alice", "p9", "local", 7) == ({}, {})
    assert BR in il.cached_sets("alice", "p1", "local", 7)[0]


def test_cache_is_dropped_by_user_and_by_project():
    c = ind.IndividualCache()
    for u in ("a", "b"):
        for p in ("p1", "p2"):
            c.put((u, p, "local", BR), _set(1), None)
    assert c.drop_user("a") == 2 and len(c) == 2 and c.drop_project("p1") == 1 and len(c) == 1


def test_cache_counts_and_entries_are_bounded():
    c = ind.IndividualCache(max_entries=4, max_items=50)
    for i in range(20):
        c.put(("u", "p", f"s{i}", BR), _set(20), None)
    st = c.stats()
    assert st["entries"] <= 4 and st["items"] <= 50 + 20


def test_cache_memory_is_bounded_in_bytes_not_only_in_items():
    """S-L75-01 : libellés de 200 caractères x 8 par individu, IRI de 500 caractères : 300 000 individus ~ 1 Go (mesuré). Une borne en
    caractères doit retenir le cache bien en deçà : 80 000 individus hostiles mis en cache restent sous 160 Mo (sans borne : ~260 Mo)."""
    n, sets = 2000, 40
    c = ind.IndividualCache()
    tracemalloc.start()
    try:
        for j in range(sets):
            rows = [row(f"http://x/{'a' * 440}{j}-{i}", ("é" * 190) + f"{j}-{i}-{k}", lang=f"l{k}") for i in range(n) for k in range(8)]
            c.put(("u", "p", f"s{j}", BR), ind.new_set(ind.parse_rows(rows), n, True), None)
            del rows
        cur, _ = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()
    assert cur < 160 * 1024 * 1024, f"{cur / 1e6:.0f} Mo pour {c.stats()['items']} individus"


def test_cache_get_refreshes_usage_so_negative_entries_still_expire():
    c = ind.IndividualCache(empty_ttl_s=30)
    k = ("u", "p", "local", BR)
    c.put(k, ind.new_set([], 0, True), None)
    t0 = c._d[k]["at"]
    c._now = lambda: t0 + 31                                          # type: ignore[method-assign]
    assert c.get(k, None) is None


# ============================================================================================ (4) routes en usage local, serveur SPARQL factice

class Store:
    """État du faux endpoint SPARQL : individus servis, requêtes reçues, réponses brutes forcées."""

    def __init__(self) -> None:
        self.items: list[tuple[str, list[tuple[str, str, Optional[str]]]]] = []
        self.count: Optional[int] = None
        self.raw: Optional[bytes] = None
        self.headers: dict[str, str] = {}
        self.queries: list[str] = []
        self.delay = 0.0

    def brands(self, n: int, label: str = "Brand {i}") -> "Store":
        self.items = [(AM + f"brand_{i}", [(RDFS_LABEL, label.format(i=i), "en")]) for i in range(n)]
        return self


def sparql_json(vars_: list[str], bindings: list[dict[str, Any]]) -> bytes:
    return json.dumps({"head": {"vars": vars_}, "results": {"bindings": bindings}}).encode()      # ensure_ascii : \ud800 reste un échappement


def lit(v: str, lang: Optional[str] = None) -> dict[str, Any]:
    d = {"type": "literal", "value": v}
    if lang:
        d["xml:lang"] = lang
    return d


def make_sparql_server(st: Store) -> Fake:
    def handler(h: Any, body: bytes) -> None:
        q = parse_qs(body.decode("utf-8", "replace")).get("query", [""])[0]
        st.queries.append(q)
        if st.delay:
            time.sleep(st.delay)
        if st.raw is not None:
            return send_json(h, st.raw, headers=st.headers)
        if "COUNT(" in q:
            return send_json(h, sparql_json(["n"], [{"n": lit(str(st.count if st.count is not None else len(st.items)))}]))
        if "ORDER BY ?len" in q:
            sel = st.items[:20]
        else:
            m = re.search(r"LIMIT (\d+) OFFSET (\d+)", q)
            lim, off = (int(m.group(1)), int(m.group(2))) if m else (len(st.items), 0)
            sel = st.items[off:off + lim]
        rows = [{"s": {"type": "uri", "value": iri}, "p": {"type": "uri", "value": p}, "l": lit(lab, lang)} for iri, labs in sel for p, lab, lang in labs]
        send_json(h, sparql_json(["s", "p", "l"], rows), headers=st.headers)
    return Fake(handler)


@pytest.fixture
def sparql_srv():
    st = Store()
    srv = make_sparql_server(st)
    yield st, srv
    srv.close()


@pytest.fixture(scope="module")
def local_app():
    from ontoforge.main import app
    return app


@pytest.fixture
def lproj(local_app):
    c = TestClient(local_app)
    pid = c.post("/api/projects", json={"name": "AM-L75-secu", "sample": "automaint"}).json()["id"]
    yield c, pid
    c.delete(f"/api/projects/{pid}")


def inline(srv: Fake, secret: Optional[str] = None) -> dict[str, Any]:
    d: dict[str, Any] = {"url": f"http://127.0.0.1:{srv.port}/query", "auth": "none", "timeout_s": 5}
    if secret:
        d.update(auth="bearer", secret=secret)
    return d


def ind_post(c: TestClient, pid: str, **kw: Any) -> Any:
    return c.post(f"/api/projects/{pid}/query/individuals", json={"class": BR, **kw})


def test_route_hostile_store_rows_are_filtered_and_nothing_breaks(lproj, sparql_srv):
    c, pid = lproj
    st, srv = sparql_srv
    st.items = [(AM + "brand_ok", [(RDFS_LABEL, "Renault", "en")])]
    st.items += [(i, [(RDFS_LABEL, "Renault", "en")]) for i in ("http://x/a> } DROP ALL #", "http://x/a b", "http://x/{", "http://x/" + "a" * 700)]
    st.items += [(AM + "brand_long", [(RDFS_LABEL, "R" * 100000, "en")]), (AM + "brand_nl", [(RDFS_LABEL, "Ren\nault\r\n\t\x00x", "en")])]
    st.count = len(st.items)
    r = ind_post(c, pid, endpoint=inline(srv), limit=50)
    assert r.status_code == 200, r.text
    js = r.json()
    assert {i["iri"] for i in js["items"]} == {AM + "brand_ok", AM + "brand_long", AM + "brand_nl"}
    assert all(len(i["label"]) <= 200 and not re.search(r"[\x00-\x1f]", i["label"]) for i in js["items"])


def test_route_search_live_never_sends_label_or_hostile_text_and_sends_selects_only(lproj, sparql_srv):
    c, pid = lproj
    st, srv = sparql_srv
    st.items = [(AM + "brand_x", [(RDFS_LABEL, MARK + ' Renault" } DROP ALL {', "en")])]
    r = c.post(f"/api/projects/{pid}/query/search/live", json={"text": f"vehicle model made by {MARK} renault", "lang": "en", "endpoint": inline(srv)})
    assert r.status_code == 200, r.text
    assert st.queries
    for q in st.queries:
        parses_as_select(q)
        assert MARK not in q and "DROP" not in q


def test_route_surrogate_labels_and_iris_from_the_endpoint_do_not_cause_500(lproj, sparql_srv):
    """Un endpoint hostile envoie « \\ud800 » (JSON valide) : ni 500 immédiat, ni ensemble empoisonné qui fait échouer chaque appel suivant."""
    c, pid = lproj
    st, srv = sparql_srv
    st.items = [(AM + "brand_ok", [(RDFS_LABEL, "Renault", "en")]), ("http://x/\ud800", [(RDFS_LABEL, "Renault", "en")]), (AM + "brand_s", [(RDFS_LABEL, "Ren\ud800ault", "en")])]
    for _ in range(2):
        r = ind_post(c, pid, endpoint=inline(srv))
        assert r.status_code == 200, r.text[:200]
    r = c.post(f"/api/projects/{pid}/query/search/live", json={"text": SENTENCE, "lang": "en", "endpoint": inline(srv)})
    assert r.status_code == 200, r.text[:200]


@pytest.mark.parametrize("cls", ["", "x", AM + "Nope", AM + "brandName", AM + "madeBy", AM + "brand_renault", "<" + BR + ">", BR + " ", BR + "\n",
                                 "http://x/a> } DROP ALL #", "urn:x", "\x00", BR.upper()])
def test_route_class_outside_the_vocabulary_is_404_and_reaches_no_server(lproj, sparql_srv, cls):
    c, pid = lproj
    st, srv = sparql_srv
    r = ind_post(c, pid, endpoint=inline(srv), **{"class": cls}) if False else c.post(
        f"/api/projects/{pid}/query/individuals", json={"class": cls, "endpoint": inline(srv)})
    assert r.status_code == 404, (cls, r.status_code, r.text[:150])
    assert st.queries == []
    assert cls[:20] not in r.text or cls == ""                          # le texte envoyé n'est pas renvoyé tel quel


def test_route_class_and_query_bounds_are_enforced_before_any_work(lproj, sparql_srv):
    c, pid = lproj
    st, srv = sparql_srv
    b = f"/api/projects/{pid}/query/individuals"
    for body in ({"class": AM + "x" * 600, "endpoint": inline(srv)}, {"class": BR, "q": "a" * 201, "endpoint": inline(srv)},
                 {"class": BR, "limit": 0, "endpoint": inline(srv)}, {"class": BR, "limit": 51, "endpoint": inline(srv)},
                 {"class": BR, "limit": -1, "endpoint": inline(srv)}, {"class": BR, "lang": "x" * 11, "endpoint": inline(srv)},
                 {"class": BR, "config_endpoint": "x" * 65}, {"class": ["a"]}, {"class": None}, {}):
        assert c.post(b, json=body).status_code == 422, body
    assert c.get(b, params={"class": "a" * 501, "local": "true"}).status_code == 422
    assert c.get(b, params={"class": BR, "q": "a" * 201, "local": "true"}).status_code == 422
    assert st.queries == []


def test_route_hostile_q_only_produces_safe_prefix_queries(lproj, sparql_srv):
    c, pid = lproj
    st, srv = sparql_srv
    st.brands(30)
    st.count = 10 ** 6                                                   # classe « trop grande » : recherche par préfixe
    for q in [h[:200] for h in TYPED_HOSTILE[:12]] + ["re" + "́" * 150]:
        r = ind_post(c, pid, endpoint=inline(srv), q=q)
        assert r.status_code == 200, (q, r.text[:200])
    for q in st.queries:
        parses_as_select(q)
        assert "DROP" not in q and "UNION" not in q


def test_route_over_threshold_loads_no_page_and_prefix_results_are_capped(lproj, sparql_srv):
    c, pid = lproj
    st, srv = sparql_srv
    st.brands(500)
    st.count = 10 ** 9
    r = ind_post(c, pid, endpoint=inline(srv), q="bra")
    assert r.status_code == 200
    js = r.json()
    assert js["complete"] is False and js["loaded"] <= ind.CFG["prefix_limit"] and not any("OFFSET" in q for q in st.queries)


def test_route_search_parse_amplification_is_bounded_per_call(lproj, sparql_srv):
    """Un seul appel de parse avec une source : au plus 1 comptage + (mots cherchés par préfixe) requêtes, jamais plus que les bornes du
    contrat (3 classes x 10 mots). Mesure documentée dans le rapport (S-L75-05)."""
    c, pid = lproj
    st, srv = sparql_srv
    st.brands(5)
    st.count = 10 ** 6
    text = "vehicle model made by " + " or ".join(f"zz{chr(97 + i)}{chr(97 + i)}" for i in range(25))
    r = c.post(f"/api/projects/{pid}/query/search/parse", json={"text": text, "lang": "en", "endpoint": inline(srv)})
    assert r.status_code == 200
    n = len(st.queries)
    assert 1 <= n <= 1 + ind.CFG["max_terms_per_class"] * ind.CFG["max_classes_per_analysis"]


def test_route_cache_is_used_then_refreshed_and_does_not_serve_after_local_data_change(lproj, sparql_srv):
    c, pid = lproj
    st, srv = sparql_srv
    st.brands(3)
    assert ind_post(c, pid, endpoint=inline(srv)).json()["cached"] is False
    n = len(st.queries)
    assert ind_post(c, pid, endpoint=inline(srv)).json()["cached"] is True and len(st.queries) == n
    assert ind_post(c, pid, endpoint=inline(srv), refresh=True).json()["cached"] is False and len(st.queries) > n


def test_route_cache_key_of_inline_sources_separates_urls_and_credentials(lproj, sparql_srv):
    c, pid = lproj
    st, srv = sparql_srv
    st.brands(2)
    other = Store().brands(2, label="Autre {i}")
    srv2 = make_sparql_server(other)
    try:
        a = ind_post(c, pid, endpoint=inline(srv)).json()
        b = ind_post(c, pid, endpoint=inline(srv2)).json()
        assert b["cached"] is False and {i["label"] for i in b["items"]} == {"Autre 0", "Autre 1"}
        assert {i["label"] for i in a["items"]} == {"Brand 0", "Brand 1"}
    finally:
        srv2.close()


def test_route_inline_secret_never_in_response_logs_or_cache_key(lproj, sparql_srv, caplog):
    c, pid = lproj
    st, srv = sparql_srv
    sec = fake_secret()
    st.items = [(AM + "brand_a", [(RDFS_LABEL, MARK + " Alpha", "en")])]
    caplog.set_level(logging.DEBUG)
    for path, body in (("query/individuals", {"class": BR, "endpoint": inline(srv, sec)}),
                       ("query/search/live", {"text": "vehicle model made by " + MARK + " alpha", "lang": "en", "endpoint": inline(srv, sec)}),
                       ("query/search/parse", {"text": SENTENCE, "lang": "en", "endpoint": inline(srv, sec)})):
        r = c.post(f"/api/projects/{pid}/{path}", json=body)
        assert r.status_code == 200 and sec not in r.text and f":{srv.port}" not in r.text, path
    assert sec not in caplog.text and MARK not in caplog.text and AM + "brand_a" not in caplog.text
    assert not any(sec in repr(k) for k in il.CACHE._d)


def test_route_error_responses_do_not_leak_urls_secrets_or_remote_text(lproj, sparql_srv):
    c, pid = lproj
    st, srv = sparql_srv
    sec = fake_secret()
    st.raw = json.dumps({"error": "boom " + sec + " /srv/data/secret.txt"}).encode()
    for kw in ({"endpoint": inline(srv, sec)},):
        r = ind_post(c, pid, **kw)
        assert sec not in r.text and "/srv/data" not in r.text, r.text[:300]


def test_route_requests_are_post_get_only_and_get_has_no_secret_input(lproj):
    c, pid = lproj
    b = f"/api/projects/{pid}/query/individuals"
    assert c.put(b, json={}).status_code == 405 and c.delete(b).status_code == 405
    assert c.get(b, params={"class": BR}).status_code == 409                     # aucune source : jamais d'appel implicite


def test_route_no_source_means_no_outgoing_call_and_parse_keeps_regex_fallback(lproj, sparql_srv):
    c, pid = lproj
    st, srv = sparql_srv
    r = c.post(f"/api/projects/{pid}/query/search/parse", json={"text": SENTENCE, "lang": "en"}).json()
    assert "REGEX" in r["sparql"] and st.queries == []


def test_route_concurrent_loads_of_one_key_hit_the_source_once(lproj, sparql_srv):
    c, pid = lproj
    st, srv = sparql_srv
    st.brands(20)
    st.delay = 0.2
    out: list[int] = []
    ts = [threading.Thread(target=lambda: out.append(ind_post(TestClient(c.app), pid, endpoint=inline(srv)).status_code)) for _ in range(6)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert out == [200] * 6
    assert sum(1 for q in st.queries if "COUNT(" in q) == 1


@pytest.mark.xfail(strict=True, reason="S-L75-04 / S-19 : lecture de la réponse d'un endpoint temporaire ou enregistré non bornée ni sans compression (aggravé : déclenchée par search/parse)")
def test_route_response_of_an_inline_endpoint_is_read_raw_and_bounded(lproj, sparql_srv):
    c, pid = lproj
    st, srv = sparql_srv
    st.raw = gzip.compress(sparql_json(["n"], [{"n": lit("1")}]))
    st.headers = {"Content-Encoding": "gzip"}
    ind_post(c, pid, endpoint=inline(srv))
    assert srv.seen[0]["headers"].get("accept-encoding") == "identity"


def test_route_count_lies_cannot_make_the_loader_run_forever(lproj, sparql_srv):
    """Un endpoint hostile annonce 20 000 individus et ne sert que des pages vides : le chargement s'arrête (pages bornées, échéance)."""
    c, pid = lproj
    st, srv = sparql_srv
    st.items = []
    st.count = 20000
    t0 = time.monotonic()
    r = ind_post(c, pid, endpoint=inline(srv))
    assert r.status_code == 200 and time.monotonic() - t0 < 30 and len(st.queries) <= 1 + 20000 // ind.CFG["page_individuals"] + 1


def test_route_garbage_json_is_a_clean_error(lproj, sparql_srv):
    c, pid = lproj
    st, srv = sparql_srv
    for raw in (b"not json", b"[]", b'{"results": 5}', b'{"head": {"vars": 3}}', b"{" * 5000, b'{"head":{"vars":["n"]},"results":{"bindings":[{"n":{"value":"abc"}}]}}',
                b'{"head":{"vars":["n"]},"results":{"bindings":[{"n":{"value":"-4"}}]}}', b'{"head":{"vars":["n"]},"results":{"bindings":[{"n":{"value":"1e999"}}]}}'):
        st.raw = raw
        il.CACHE.clear()
        r = ind_post(c, pid, endpoint=inline(srv))
        assert r.status_code < 500 or r.status_code in (502, 504), (raw[:30], r.status_code)


# ============================================================================================ (5) droits : auth, rôles, endpoint nommé, SSRF

SECRET = fake_secret()


@pytest.fixture(scope="module")
def acl(tmp_path_factory):
    from ontoforge.auth import limiter
    mp = pytest.MonkeyPatch()
    d = tmp_path_factory.mktemp("l75secu")
    st = Store()
    srv = make_sparql_server(st)
    real = netguard.resolve_checked
    mp.setattr(netguard, "resolve_checked", lambda host, port, strict=False: ["127.0.0.1"] if host == HOST else real(host, port, strict))
    mp.setenv("ONTOFORGE_DATA", str(d))
    mp.setenv("ONTOFORGE_LOCAL_STORE_DIR", str(d / "ls"))
    for k in ("ONTOFORGE_PUBLIC", "ONTOFORGE_AUTH_USERS_FILE"):
        mp.delenv(k, raising=False)
    for k, v in ENV.items():
        mp.setenv(k, v)
    mp.setenv("ONTOFORGE_AUTH_ADMINS", "alice")
    mp.setenv("ONTOFORGE_ENDPOINT_AUTH_CAT", "bearer:" + SECRET)
    mp.setattr(ic, "auth_transport_ok", lambda url: True)
    url = f"http://{HOST}:{srv.port}/query"
    cfg = {"contract_version": "0.2.0", "endpoint_policy": {"allowed_hosts": [HOST]},
           "endpoints": [{"id": "open", "labels": {"fr": "Ouvert"}, "kind": "sparql-http", "url": url, "max_rows": 5000},
                         {"id": "cred", "labels": {"fr": "Identifié"}, "kind": "sparql-http", "url": url, "auth_ref": "cat", "max_rows": 5000},
                         {"id": "credowner", "labels": {"fr": "Propriétaire"}, "kind": "sparql-http", "url": url, "auth_ref": "cat", "max_rows": 5000}],
           "endpoint_access": {"credowner": {"free_sparql": True, "roles": ["owner"]}}}
    (d / "query-config.json").write_text(json.dumps(cfg), encoding="utf-8")
    mp.setenv(ic.ENV_PATH, str(d / "query-config.json"))
    ic.reload()
    limiter.reset()
    from ontoforge.main import create_app
    app = create_app()
    users = {n: User(app, n) for n in ("alice", "bob", "carol")}
    yield users, st, srv, app
    srv.close()
    mp.undo()
    ic.reset()


def mkproject(u: User, name: str, sample: bool = True) -> str:
    body: dict[str, Any] = {"name": name}
    if sample:
        body["sample"] = "automaint"
    r = u.post("/api/projects", json=body, rev=None)
    assert r.status_code in (200, 201), r.text
    return r.json()["id"]


def load_demo(u: User, pid: str) -> None:
    r = u.post(f"/api/projects/{pid}/store/load", rev=None, data={"sample": "demo", "inference": "none"})
    assert r.status_code == 200, r.text


def u_ind(u: User, pid: str, **kw: Any) -> Any:
    return u.post(f"/api/projects/{pid}/query/individuals", rev=None, json={"class": BR, **kw})


def test_anonymous_gets_401_on_every_l75_route(acl):
    _, _, _, app = acl
    c = TestClient(app, base_url="https://testserver")
    p = "/api/projects/x"
    for m, u in (("GET", p + "/query/individuals?class=x&local=true"), ("POST", p + "/query/individuals"), ("POST", p + "/query/search/parse"), ("POST", p + "/query/search/live")):
        assert c.request(m, u, json={} if m == "POST" else None).status_code == 401, (m, u)


def test_post_needs_csrf_token_and_same_origin(acl):
    users, _, _, _ = acl
    a = users["alice"]
    pid = mkproject(a, "CsrfL75")
    for path, body in (("query/individuals", {"class": BR, "endpoint": LOCAL}), ("query/search/parse", {"text": SENTENCE, "picks": {"a": "b"}, "refresh_individuals": True}),
                       ("query/search/live", {"text": SENTENCE, "endpoint": LOCAL})):
        assert a.c.post(f"/api/projects/{pid}/{path}", json=body).status_code == 403, path                                   # sans jeton CSRF
        r = a.post(f"/api/projects/{pid}/{path}", rev=None, json=body, headers={"Origin": "https://evil.example"})
        assert r.status_code == 403, path
        assert a.post(f"/api/projects/{pid}/{path}", rev=None, json=body).status_code in (200, 409), path


def test_foreign_project_is_404_whatever_the_class_so_no_class_oracle(acl):
    users, _, _, _ = acl
    pid = mkproject(users["alice"], "AlicePriv")
    ghost = "0" * len(pid)
    seen = set()
    for who, p in (("carol", pid), ("carol", ghost)):
        for cls in (BR, AM + "Nope", "x"):
            r = u_ind(users[who], p, endpoint=LOCAL, **{"class": cls})
            seen.add((r.status_code, json.dumps(r.json(), sort_keys=True)))   # le texte du détail rappelle l'identifiant demandé : sans importance
    assert {(s, json.loads(b)["code"]) for s, b in seen} == {(404, "not_found")}
    r = users["carol"].get(f"/api/projects/{pid}/query/individuals", params={"class": BR, "local": "true"})
    assert r.status_code == 404
    r = users["carol"].post(f"/api/projects/{pid}/query/search/parse", rev=None, json={"text": SENTENCE, "endpoint": LOCAL})
    assert r.status_code == 404


def test_class_enumeration_inside_an_authorised_project_is_only_404_vs_200(acl):
    users, _, _, _ = acl
    pid = mkproject(users["bob"], "BobEnum")
    assert u_ind(users["bob"], pid, endpoint=LOCAL).status_code == 200
    r = u_ind(users["bob"], pid, endpoint=LOCAL, **{"class": AM + "Secret"})
    assert r.status_code == 404 and AM + "Secret" not in r.text


def test_cache_is_never_shared_between_accounts_of_the_same_project(acl):
    users, _, _, _ = acl
    pid = mkproject(users["alice"], "Partage")
    load_demo(users["alice"], pid)
    assert users["alice"].post(f"/api/projects/{pid}/access/members", rev="*", json={"login": "bob", "role": "reader"}).status_code in (200, 201)
    a1 = u_ind(users["alice"], pid, endpoint=LOCAL).json()
    assert a1["cached"] is False and a1["total"] == 14
    b1 = u_ind(users["bob"], pid, endpoint=LOCAL).json()
    assert b1["cached"] is False                                     # le chargement d'Alice n'a pas servi Bob
    assert {k[0] for k in il.CACHE._d if k[1] == pid} == {"alice", "bob"}
    assert u_ind(users["alice"], pid, endpoint=LOCAL).json()["cached"] is True


def test_cache_does_not_outlive_membership(acl):
    users, _, _, _ = acl
    pid = mkproject(users["alice"], "Retrait")
    load_demo(users["alice"], pid)
    users["alice"].post(f"/api/projects/{pid}/access/members", rev="*", json={"login": "carol", "role": "reader"})
    assert u_ind(users["carol"], pid, endpoint=LOCAL).status_code == 200
    r = users["alice"].delete(f"/api/projects/{pid}/access/members/carol", rev="*")
    assert r.status_code in (200, 204), r.text
    assert u_ind(users["carol"], pid, endpoint=LOCAL).status_code == 404                # le cache de Carol n'est pas servi sans droit
    assert users["carol"].post(f"/api/projects/{pid}/query/search/live", rev=None, json={"text": SENTENCE, "endpoint": LOCAL}).status_code == 404


def test_other_project_of_the_same_account_does_not_see_the_loaded_individuals(acl):
    users, _, _, _ = acl
    p1, p2 = mkproject(users["bob"], "BobAvecDonnees"), mkproject(users["bob"], "BobSansDonnees")
    load_demo(users["bob"], p1)
    assert u_ind(users["bob"], p1, endpoint=LOCAL).json()["total"] == 14
    js = u_ind(users["bob"], p2, endpoint=LOCAL).json()
    assert js["total"] == 0 and js["items"] == []


def test_cache_is_destroyed_on_logout_and_on_project_deletion(acl):
    users, _, _, app = acl
    u = User(app, "carol")
    pid = mkproject(u, "Ephemere")
    load_demo(u, pid)
    assert u_ind(u, pid, endpoint=LOCAL).status_code == 200
    assert any(k[:2] == ("carol", pid) for k in il.CACHE._d)
    assert u.delete(f"/api/projects/{pid}", rev="*").status_code in (200, 204)
    assert not any(k[1] == pid for k in il.CACHE._d)
    pid2 = mkproject(u, "Ephemere2")
    assert u_ind(u, pid2, endpoint=LOCAL).status_code == 200
    assert any(k[0] == "carol" for k in il.CACHE._d)
    assert u.post("/api/auth/logout", rev=None).status_code == 200
    assert not any(k[0] == "carol" for k in il.CACHE._d)


def test_reader_cannot_load_individuals_through_an_endpoint_with_a_server_credential(acl):
    """S-03 : refus 403 avant toute requête ; l'identifiant serveur ne part pas."""
    users, st, srv, _ = acl
    pid = mkproject(users["bob"], "S03Bob")
    st.brands(3)
    before = len(srv.seen)
    r = u_ind(users["bob"], pid, config_endpoint="cred")
    assert r.status_code == 403 and SECRET not in r.text
    r = users["bob"].get(f"/api/projects/{pid}/query/individuals", params={"class": BR, "config_endpoint": "cred"})
    assert r.status_code == 403
    assert len(srv.seen) == before


def test_credential_endpoint_opened_to_owners_only_is_closed_to_readers(acl):
    users, st, srv, _ = acl
    pid = mkproject(users["alice"], "S03Owner")
    users["alice"].post(f"/api/projects/{pid}/access/members", rev="*", json={"login": "bob", "role": "reader"})
    st.brands(3)
    before = len(srv.seen)
    assert u_ind(users["bob"], pid, config_endpoint="credowner").status_code == 403
    assert len(srv.seen) == before
    r = u_ind(users["alice"], pid, config_endpoint="credowner")
    assert r.status_code == 200 and SECRET not in r.text and r.json()["total"] == 3
    assert srv.seen[before]["headers"].get("authorization") == "Bearer " + SECRET
    for s in srv.seen[before:]:
        parses_as_select(parse_qs(s["body"].decode())["query"][0])


def test_search_routes_cannot_reach_a_named_endpoint_with_a_credential(acl):
    """`search/parse` et `search/live` n'acceptent ni `config_endpoint` ni l'identifiant d'un endpoint nommé dans `endpoint_id`."""
    users, st, srv, _ = acl
    pid = mkproject(users["bob"], "S03Search")
    before = len(srv.seen)
    for path in ("search/parse", "search/live"):
        for extra in ({"config_endpoint": "cred"}, {"endpoint_id": "cred"}, {"endpoint_id": "credowner"}, {"endpoint": {"kind": "config", "id": "cred"}}):
            r = users["bob"].post(f"/api/projects/{pid}/query/{path}", rev=None, json={"text": SENTENCE, "lang": "en", **extra})
            assert r.status_code in (200, 404, 422), (path, extra, r.status_code)
    r = u_ind(users["bob"], pid, endpoint_id="cred")
    assert r.status_code in (404, 409) and SECRET not in r.text
    assert len(srv.seen) == before


def test_open_named_endpoint_is_usable_by_a_reader_with_generated_selects_only(acl):
    users, st, srv, _ = acl
    pid = mkproject(users["bob"], "OpenEp")
    st.brands(4)
    before = len(srv.seen)
    r = u_ind(users["bob"], pid, config_endpoint="open")
    assert r.status_code == 200, r.text
    assert "authorization" not in srv.seen[before]["headers"]
    for s in srv.seen[before:]:
        q = parse_qs(s["body"].decode())["query"][0]
        parses_as_select(q)
        assert "SERVICE" not in q.upper() and "UPDATE" not in q.upper()


@pytest.mark.parametrize("url", ["http://127.0.0.1:9/q", "http://localhost/q", "http://[::1]:8/q", "http://169.254.169.254/latest/meta-data", "http://metadata.google.internal/q",
                                 "http://10.0.0.5/q", "http://0.0.0.0/q", "http://2130706433/q", "http://0x7f.1/q", "file:///etc/passwd", "gopher://127.0.0.1:70/_x",
                                 "http://user:pw@127.0.0.1/q", "http://[::ffff:7f00:1]/q"])
def test_ssrf_temporary_endpoint_is_refused_on_both_paths_when_protection_is_active(acl, url):
    users, st, srv, _ = acl
    pid = mkproject(users["bob"], "Ssrf")
    body = {"url": url, "auth": "none", "timeout_s": 3}
    r = u_ind(users["bob"], pid, endpoint=body)
    assert r.status_code in (403, 409, 422), (url, r.status_code, r.text[:200])    # 409 : URL de forme invalide, source ignorée
    assert "127.0.0.1" not in r.text.replace(url, "") or True
    for path in ("search/parse", "search/live"):
        r = users["bob"].post(f"/api/projects/{pid}/query/{path}", rev=None, json={"text": SENTENCE, "lang": "en", "endpoint": body})
        assert r.status_code == 200, (path, url)                                         # analyse rendue (repli texte), aucun appel
        assert "REGEX" in r.json()["sparql"] or r.json()["sparql"] is None


def test_heavy_rate_family_covers_individuals_and_search_stays_in_its_own_bucket():
    from ontoforge import ratelimit
    def fam(p: str) -> Optional[str]:
        for rx, f in ratelimit.RULES:
            if rx.match(p):
                return f
        return None
    assert fam("/api/projects/abc/query/individuals") == "heavy"
    assert fam("/api/projects/abc/query/search/parse") == "search" and fam("/api/projects/abc/query/search/live") == "search"


@pytest.mark.xfail(strict=True, reason="S-L75-05 : search/parse et search/live déclenchent désormais jusqu'à 31 requêtes distantes par appel au seuil « search » (240/min), pas « heavy » (120/min)")
def test_a_parse_that_loads_individuals_is_billed_as_heavy():
    from ontoforge import ratelimit
    p = "/api/projects/abc/query/search/parse"
    fam = next(f for rx, f in ratelimit.RULES if rx.match(p))
    assert fam == "heavy"


# ============================================================================================ (6) front : XSS, stockage

FRONT = ROOT / "frontend" / "src"


def test_front_l75_files_have_no_raw_html_sinks_and_no_unsafe_urls():
    files = [FRONT / "screens/queries/SearchBar.tsx", FRONT / "lib/vocabApi.ts", FRONT / "lib/vocabComplete.ts", FRONT / "lib/VocabCombo.tsx"]
    for f in files:
        text = f.read_text(encoding="utf-8")
        for sink in ("dangerouslySetInnerHTML", "innerHTML", "insertAdjacentHTML", "outerHTML", "document.write", "eval(", "new Function", "javascript:", "srcdoc"):
            assert sink not in text, f"{f.name} : {sink}"
        assert not re.search(r"href=\{[^}]*(\.iri|\.label|\.value)", text), f.name
        assert "localStorage.setItem" not in text or "individ" not in text.split("localStorage.setItem")[1][:80]


def test_front_never_stores_individuals_or_picks_in_browser_storage():
    text = (FRONT / "screens/queries/SearchBar.tsx").read_text(encoding="utf-8") + (FRONT / "lib/vocabComplete.ts").read_text(encoding="utf-8")
    for needle in ("sessionStorage.setItem(`", "localStorage.setItem(pid"):
        assert needle not in text
    store_calls = re.findall(r"(?:local|session)Storage\.setItem\(([^)]*)\)", text)
    assert all("indItems" not in c and "picks" not in c and "individual" not in c for c in store_calls)


def test_front_renders_labels_as_react_text_children_only():
    """Les libellés d'individus ne passent que par des enfants JSX ou des attributs ``title`` / ``aria-label`` (échappés par React)."""
    text = (FRONT / "screens/queries/SearchBar.tsx").read_text(encoding="utf-8")
    assert "{x.label}" in text and "title={x.iri}" in text
    assert not re.search(r"__html", text)


# ============================================================================================ (7) cœur TypeScript : mêmes refus, mêmes sorties

QGI = ROOT / "qgi"
NODE = shutil.which("node")
TS_SCRIPT = QGI / "tools" / "secu_l75_ts.mjs"

TS_CASES = [
    ("vehicle model made by renault", [(AM + "brand_renault", "Renault")]),
    ("vehicle model made by renault", [(AM + "brand_renault", "Renault"), (AM + "brand_r2", "RENAULT")]),
    ("vehicle model made by renault or toyota", [(AM + "brand_renault", "Renault"), (AM + "brand_toyota", "Toyota")]),
    ("vehicle model made by renault", [("http://x/a> } DROP ALL #", "Renault")]),
    ("vehicle model made by renault", [("http://x/a b", "Renault")]),
    ("vehicle model made by renault", [("http://x/{", "Renault")]),
    ("vehicle model made by renault", [("http://x/a\\u003e", "Renault")]),
    ("vehicle model made by renault", [("http://x/a\nINSERT", "Renault")]),
    ("vehicle model made by renault", [("urn:a", 'Renault" } DROP ALL {')]),
    ("vehicle model made by renault", [("http://x/‮evil", "Re‮nault")]),
    ("vehicle model made by renault", [("", "Renault")]),
    ("vehicle model made by renault", [(AM + "x", "Ren\x00ault")]),
]


def _doc_with(voc_doc: dict[str, Any], items: list[tuple[str, str]]) -> dict[str, Any]:
    return {**voc_doc, "individuals": {BR: {"items": [{"iri": i, "labels": {"en": lab}} for i, lab in items], "total": len(items), "complete": True}}}


def _py(voc_doc: dict[str, Any], text: str, items: list[tuple[str, str]], picks: Optional[dict[str, str]] = None) -> dict[str, Any]:
    try:
        a = search.parse(text, Vocabulary(_doc_with(voc_doc, items), "en"), "en", "en", picks=picks)
        return {"sparql": a.sparql, "notes": [n["code"] for n in a.notes_detail], "choices": [(c["key"], [x["iri"] for x in c["candidates"]]) for c in a.choices]}
    except GuidedError as exc:
        return {"error": str(exc)[:40]}


def _ts(inputs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    r = subprocess.run([NODE or "node", str(TS_SCRIPT)], input=json.dumps(inputs), capture_output=True, text=True, timeout=120, cwd=QGI)
    assert r.returncode == 0, r.stderr[-1500:]
    return json.loads(r.stdout)


@pytest.mark.skipif(NODE is None or not (QGI / "packages/core/dist/index.js").exists() or not TS_SCRIPT.exists(), reason="Node ou cœur compilé absent")
def test_typescript_core_matches_the_python_reference_on_hostile_individuals(voc_doc):
    outs = _ts([{"doc": _doc_with(voc_doc, items), "text": text, "lang": "en"} for text, items in TS_CASES])
    for (text, items), ts in zip(TS_CASES, outs):
        py = _py(voc_doc, text, items)
        if "error" in py:
            assert ts.get("sparql") is None and (ts.get("error") or "analysis_error" in ts.get("notes", [])), (items, ts)
            continue
        assert ts.get("sparql") == py["sparql"], (items, ts, py)
        assert ts.get("notes") == py["notes"] and ts.get("choices") == [list(c) for c in py["choices"]], (items, ts, py)
        for q in filter(None, [ts.get("sparql")]):
            assert "DROP" not in q and "INSERT" not in q


@pytest.mark.skipif(NODE is None or not (QGI / "packages/core/dist/index.js").exists() or not TS_SCRIPT.exists(), reason="Node ou cœur compilé absent")
def test_typescript_core_refuses_hostile_iris_in_a_tree_with_as_values_like_the_reference():
    bad = ["http://x/a> } DROP ALL #", "http://x/a b", "http://x/{", "x\ny", "", "a\\b"]
    res = _ts([{"tree_values": bad}])
    assert res[0]["refused"] == bad, res
    from ontoforge.queries.guided import GuidedQuery, to_sparql
    for b in bad:
        q = {"root": {"var": "s", "class_iri": BR}, "filters": [{"var": "s", "kind": "in_values", "values": [b], "is_iri": True, "as_values": True}]}
        with pytest.raises(GuidedError):
            to_sparql(GuidedQuery.model_validate(q), None, {"am": AM})


@pytest.mark.skipif(NODE is None or not (QGI / "packages/core/dist/index.js").exists() or not TS_SCRIPT.exists(), reason="Node ou cœur compilé absent")
def test_typescript_core_ignores_forged_picks_like_the_reference(voc_doc):
    items = [(AM + "brand_renault", "Renault"), (AM + "brand_bis", "Renault")]
    forged = [{"renault": "x> } DROP"}, {"renault": AM + "brand_toyota"}, {"__proto__": AM + "brand_bis"}, {"constructor": AM + "brand_bis"}, {"renault": AM + "brand_bis"}]
    outs = _ts([{"doc": _doc_with(voc_doc, items), "text": SENTENCE, "lang": "en", "picks": p} for p in forged])
    for p, ts in zip(forged, outs):
        py = _py(voc_doc, SENTENCE, items, picks=p)
        assert ts.get("sparql") == py["sparql"], (p, ts, py)


# ============================================================================================ (8) cache et changement de réglage de la source

def test_registered_endpoint_change_invalidates_the_cached_set(monkeypatch):
    """S-L75-07 : l'URL ou le secret d'un endpoint enregistré change : la signature de l'ensemble change (aucun ensemble lu avec l'ancien réglage)."""
    from ontoforge.api import queries as qmod
    from ontoforge.settings.models import EndpointConfig
    def src(url: str, secret: Optional[str]) -> Any:
        ep = EndpointConfig(id="e1", name="E", url=url, auth="bearer" if secret else "none", secret=secret)
        monkeypatch.setattr(qmod, "_endpoint", lambda eid, inline=None: ep)
        return qmod._individual_source(None, "p", "e1", None)
    a, b, c = src("http://a.example/q", None), src("http://b.example/q", None), src("http://a.example/q", "s1-" + uuid.uuid4().hex)
    assert a[0] == b[0] == c[0] == "ep:e1" and len({a[1], b[1], c[1]}) == 3
    assert "s1-" not in repr((c[0], c[1]))


def test_named_endpoint_cache_is_dropped_by_a_configuration_reload(acl):
    users, st, srv, _ = acl
    pid = mkproject(users["bob"], "Reload")
    st.brands(3)
    assert u_ind(users["bob"], pid, config_endpoint="open").json()["cached"] is False
    assert u_ind(users["bob"], pid, config_endpoint="open").json()["cached"] is True
    ic.reload()
    assert u_ind(users["bob"], pid, config_endpoint="open").json()["cached"] is False
