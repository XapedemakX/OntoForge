"""L65 — recherche directe : vocabulaire, analyse déterministe, échappement, bornes, lecture seule, limite de débit."""
import re

import pytest
from fastapi.testclient import TestClient
from rdflib.plugins.sparql import prepareQuery

from ontoforge import ratelimit
from ontoforge.main import app
from ontoforge.queries import search

EX = "https://example.org/lib#"
TTL = f"""@prefix : <{EX}> . @prefix owl: <http://www.w3.org/2002/07/owl#> . @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> . @prefix skos: <http://www.w3.org/2004/02/skos/core#> .
<{EX}> a owl:Ontology .
:Book a owl:Class ; rdfs:label "Livre"@fr, "Book"@en .
:Author a owl:Class ; rdfs:label "Auteur"@fr, "Author"@en .
:Work a owl:Class ; rdfs:label "Œuvre"@fr, "Work"@en .
:Genre a owl:Class ; rdfs:label "Genre"@fr .
:writtenBy a owl:ObjectProperty ; rdfs:domain :Book ; rdfs:range :Author ; rdfs:label "écrit par"@fr, "written by"@en .
:hasGenre a owl:ObjectProperty ; rdfs:domain :Book ; rdfs:range :Genre ; rdfs:label "genre"@fr .
:pageCount a owl:DatatypeProperty ; rdfs:domain :Book ; rdfs:range xsd:integer ; rdfs:label "nombre de pages"@fr, "page count"@en ;
  skos:altLabel "pages"@fr .
:price a owl:DatatypeProperty ; rdfs:domain :Book ; rdfs:range xsd:decimal ; rdfs:label "prix"@fr .
:title a owl:DatatypeProperty ; rdfs:domain :Book ; rdfs:range xsd:string ; rdfs:label "titre"@fr, "title"@en .
:name a owl:DatatypeProperty ; rdfs:domain :Author ; rdfs:range xsd:string ; rdfs:label "nom"@fr .
:Novel a :Genre ; rdfs:label "Roman"@fr .
:Essay a :Genre ; rdfs:label "Essai"@fr .
"""
DATA = f"""@prefix : <{EX}> .
:b1 a :Book ; :title "Premier" ; :pageCount 120 ; :hasGenre :Novel ; :writtenBy :a1 .
:b2 a :Book ; :title "Second" ; :pageCount 450 ; :hasGenre :Essay ; :writtenBy :a1 .
:b3 a :Book ; :title "Troisième" ; :pageCount 14 ; :hasGenre :Novel .
:a1 a :Author ; :name "Dupont" .
"""


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_DATA", str(tmp_path))
    return TestClient(app)


@pytest.fixture
def pid(client):
    pid = client.post("/api/projects", json={"name": "Lib"}).json()["id"]
    r = client.post(f"/api/projects/{pid}/import", files={"file": ("lib.ttl", TTL.encode())}, data={"kind": "ontology"})
    assert r.status_code == 200, r.text
    return pid


def _parse(client, pid, text, lang="fr"):
    r = client.post(f"/api/projects/{pid}/query/search/parse", json={"text": text, "lang": lang})
    assert r.status_code == 200, r.text
    return r.json()


def _roles(js):
    return {t["text"]: (t["role"], t["use"]) for t in js["tokens"]}


def test_vocab_lists_classes_relations_attributes_values(client, pid):
    js = client.get(f"/api/projects/{pid}/query/search/vocab", params={"lang": "fr"}).json()
    kinds = {(i["kind"], i["label"]) for i in js["items"]}
    assert {("class", "Livre"), ("relation", "écrit par"), ("attribute", "nombre de pages"), ("value", "Roman")} <= kinds
    book = next(i for i in js["items"] if i["iri"] == EX + "Book")
    assert {"Livre", "Book"} <= set(book["terms"])  # libellés de toutes les langues


def test_parse_class_and_number_filter_highlights_words(client, pid):
    js = _parse(client, pid, "les livres de pages 14")
    r = _roles(js)
    assert r["livres"] == ("class", "root") and r["pages"] == ("attribute", "filter") and r["14"] == ("number", "filter")
    assert js["unmatched"] == []
    f = js["guided"]["filters"][0]
    assert f["kind"] == "number_range" and f["value"] == f["value2"] == "14"
    prepareQuery(js["sparql"])
    assert ">= 14" in js["sparql"] and "<= 14" in js["sparql"]


def test_operators_strict_integer_and_between(client, pid):
    js = _parse(client, pid, "livres avec plus de 300 pages")  # opérateur et nombre avant l'attribut
    f = js["guided"]["filters"][0]
    assert (f["value"], f["value2"]) == ("301", None) and _roles(js)["300"] == ("number", "filter")
    js = _parse(client, pid, "livres de 14 pages")
    f = js["guided"]["filters"][0]
    assert (f["value"], f["value2"]) == ("14", "14") and js["unmatched"] == []
    js = _parse(client, pid, "livres pages > 300")
    f = js["guided"]["filters"][0]
    assert (f["value"], f["value2"]) == ("301", None)  # entier : > 300 devient >= 301
    js = _parse(client, pid, "livres nombre de pages entre 100 et 20")
    f = js["guided"]["filters"][0]
    assert (f["value"], f["value2"]) == ("20", "100")
    js = _parse(client, pid, "livres prix au moins 9,5")
    f = js["guided"]["filters"][0]
    assert (f["value"], f["value2"]) == ("9.5", None)
    js = _parse(client, pid, "livres prix < 10")
    assert js["guided"]["filters"][0]["value2"] == "10" and js["notes"]  # décimal : borne incluse signalée


def test_accents_ligatures_and_multilingual_labels(client, pid):
    assert _roles(_parse(client, pid, "oeuvres"))["oeuvres"] == ("class", "root")
    assert _roles(_parse(client, pid, "ŒUVRES"))["ŒUVRES"] == ("class", "root")
    js = _parse(client, pid, "books written by authors", lang="en")
    assert js["guided"]["root"]["class_iri"] == EX + "Book"
    assert js["guided"]["steps"][0]["property_iri"] == EX + "writtenBy"
    assert js["guided"]["steps"][0]["to_class_iri"] == EX + "Author"


def test_relation_value_and_path_and_unknown_words(client, pid):
    js = _parse(client, pid, "livres genre Roman")
    st = js["guided"]["steps"][0]
    assert st["property_iri"] == EX + "hasGenre"
    assert js["guided"]["filters"][0] == {**js["guided"]["filters"][0], "kind": "in_values", "values": [EX + "Novel"], "is_iri": True}
    js = _parse(client, pid, "livres zorglub auteurs")
    assert js["guided"]["steps"][0]["to_class_iri"] == EX + "Author"  # chemin trouvé
    assert js["unmatched"] == ["zorglub"] and _roles(js)["zorglub"] == ("unknown", None)
    js = _parse(client, pid, "rien de connu")
    assert js["guided"] is None and js["sparql"] is None and js["notes"]


def test_single_word_of_a_multiword_label_when_unambiguous(client, pid):
    js = _parse(client, pid, "livres nombre 14")
    assert _roles(js)["nombre"] == ("attribute", "filter")  # « nombre » n'apparaît que dans « nombre de pages »
    js = _parse(client, pid, "livres count 14", lang="en")
    assert _roles(js)["count"] == ("attribute", "filter")


def test_attribute_without_class_infers_root_from_domain(client, pid):
    js = _parse(client, pid, "titre")
    assert js["guided"]["root"]["class_iri"] == EX + "Book"
    assert _roles(js)["titre"] == ("attribute", "column")


@pytest.mark.parametrize("payload", [
    'livres titre "x\\") } ; DROP ALL ; #"',
    'livres "a\\" } INSERT DATA { <urn:x> <urn:y> <urn:z> } #"',
    'livres titre "<http://evil/> \\u0022 }"',
])
def test_injection_is_escaped(client, pid, payload):
    js = _parse(client, pid, payload)
    q = js["sparql"]
    pq = prepareQuery(q)  # toujours une requête valide…
    assert pq.algebra.name == "SelectQuery"  # … et de lecture
    filt = [f for f in js["guided"]["filters"] if f["kind"] in ("text_contains", "regex")]   # L68 : repli commun (regex)
    assert filt
    outside = re.sub(r'"(?:[^"\\]|\\.)*"', '""', q)  # texte hors des littéraux de chaîne
    assert not re.search(r"\b(DROP|INSERT|DELETE|evil)\b", outside, re.I)
    assert outside.count("{") == outside.count("}")


def test_injection_through_unquoted_words_never_reaches_query(client, pid):
    js = _parse(client, pid, "livres } DROP ALL { <x>")
    prepareQuery(js["sparql"])
    assert "DROP" not in js["sparql"] and "drop" in [u.lower() for u in js["unmatched"]]


def test_input_bounds(client, pid):
    assert client.post(f"/api/projects/{pid}/query/search/parse", json={"text": "a" * (search.MAX_TEXT + 1)}).status_code == 422
    js = _parse(client, pid, " ".join(["livres"] + ["mot"] * 50))
    assert len(js["tokens"]) == search.MAX_TOKENS and js["notes"]


def test_live_runs_read_only_on_local_store_with_limits(client, pid, monkeypatch):
    r = client.post(f"/api/projects/{pid}/store/load", files={"file": ("d.ttl", DATA.encode())}, data={"inference": "none"})
    assert r.status_code == 200, r.text
    seen = {}
    from ontoforge.localstore import runner
    real = runner.run_local

    def spy(p, q, n=100, timeout_s=None):
        seen.update(q=q, n=n, t=timeout_s)
        return real(p, q, n, timeout_s)
    monkeypatch.setattr(runner, "run_local", spy)
    r = client.post(f"/api/projects/{pid}/query/search/live", json={"text": "livres pages > 100", "endpoint": {"kind": "local"}})
    assert r.status_code == 200, r.text
    js = r.json()
    assert js["run_error"] is None and len(js["result"]["rows"]) == 2
    assert seen["n"] == search.LIVE_LIMIT and seen["t"] == search.LIVE_TIMEOUT_S
    assert seen["q"].lstrip().upper().startswith(("PREFIX", "SELECT")) and "LIMIT" in seen["q"]
    # timeout demandé plus long : plafonné à 3 s
    client.post(f"/api/projects/{pid}/query/search/live", json={"text": "livres", "endpoint": {"kind": "local", "timeout_s": 60}})
    assert seen["t"] == search.LIVE_TIMEOUT_S


def test_live_without_query_or_endpoint_never_fails_hard(client, pid):
    js = client.post(f"/api/projects/{pid}/query/search/live", json={"text": "zorglub"}).json()
    assert js["result"] is None and js["run_error"] is None
    js = client.post(f"/api/projects/{pid}/query/search/live", json={"text": "livres"}).json()  # aucun endpoint actif
    assert js["result"] is None and js["run_error"]["status"] in (404, 409) and js["sparql"]


def test_live_refuses_non_select(client, pid, monkeypatch):
    from ontoforge.queries import search as s

    real = s.parse

    def evil(*a, **k):
        an = real(*a, **k)
        an.sparql = "DELETE WHERE { ?s ?p ?o }"
        return an
    monkeypatch.setattr(s, "parse", evil)
    r = client.post(f"/api/projects/{pid}/query/search/live", json={"text": "livres", "endpoint": {"kind": "local"}})
    assert r.status_code == 403


def test_glossary_terms_only_on_request(client, pid):
    from ontoforge.projects import store
    from ontoforge.workshop.model import GlossaryTerm, WorkshopState
    p = store.get(pid)
    p.workshop = WorkshopState(glossary=[GlossaryTerm(id="t1", term="Lecteur", synonyms=["Liseur"], created_at="2026-01-01T00:00:00Z", updated_at="2026-01-01T00:00:00Z")])
    store.save(p)
    plain = client.get(f"/api/projects/{pid}/query/search/vocab").json()["items"]
    assert not any(i["kind"] == "term" for i in plain)
    items = client.get(f"/api/projects/{pid}/query/search/vocab", params={"glossary": "true"}).json()["items"]
    assert {"kind": "term", "iri": None, "label": "Lecteur", "terms": ["Lecteur", "Liseur"]} in items


def test_rate_limit_category():
    assert ratelimit.category("/api/projects/x/query/search/live") == "search"
    assert ratelimit.category("/api/projects/x/query/search/vocab") == "search"
    assert ratelimit.limits()["search"] >= 1


def test_l97_vocab_carries_class_context():
    """Chaque entrée dit à quelles classes elle s'applique : le client classe ses propositions selon les classes déjà écrites."""
    import json
    from pathlib import Path

    from ontoforge.queries.vocabulary import Vocabulary
    doc = json.loads((Path(__file__).resolve().parents[2] / "qgi/fixtures/vocabulary.automaint.json").read_text(encoding="utf-8"))
    am = "https://w3id.org/ontoforge/automaint#"
    items = {i.get("iri"): i for i in search.vocab(Vocabulary(doc), "en")["items"]}
    assert items[am + "partOf"]["dom"] == [[am + "Part"]] and items[am + "partOf"]["rng"] == [[am + "Part"]]
    assert items[am + "modelName"]["dom"] == [[am + "VehicleModel"]] and "rng" not in items[am + "modelName"]
    assert items[am + "Vehicle"]["up"] == [] and any(i.get("up") for i in items.values())
