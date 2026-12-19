"""L67 — recherche directe tolérante : phrases réelles (fr/en, fautes, mots vides) sur l'exemple livré, et direct sur le triplestore local."""
import pytest
from fastapi.testclient import TestClient

from ontoforge.main import app
from ontoforge.queries import search

AM = "https://w3id.org/ontoforge/automaint#"


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_DATA", str(tmp_path))
    monkeypatch.setenv("ONTOFORGE_LOCAL_STORE_DIR", str(tmp_path / "ls"))
    return TestClient(app)


@pytest.fixture
def pid(client):
    return client.post("/api/projects", json={"name": "AM", "sample": "automaint"}).json()["id"]


def _parse(client, pid, text, lang="en"):
    r = client.post(f"/api/projects/{pid}/query/search/parse", json={"text": text, "lang": lang})
    assert r.status_code == 200, r.text
    return r.json()


def _classes(js):
    return [js["guided"]["root"]["class_iri"]] + [s["to_class_iri"] for s in js["guided"]["steps"]]


@pytest.mark.parametrize("text,lang", [
    ("i'm looking for vehicules with fuel engine", "en"),
    ("I'm looking for vehicles with fuel engine", "fr"),
    ("je cherche les vehicules avec un moteur", "fr"),
    ("je cherche les véhicule avec moteur", "en"),
])
def test_user_sentences_are_understood_without_unknown_words(client, pid, text, lang):
    js = _parse(client, pid, text, lang)
    assert js["unmatched"] == [], js["tokens"]
    cl = _classes(js)
    assert cl[0] == AM + "Vehicle" and AM + "Engine" in cl


def test_typos_prefixes_and_operator_words(client, pid):
    assert _classes(_parse(client, pid, "vehicels"))[0] == AM + "Vehicle"   # lettres inversées
    assert _classes(_parse(client, pid, "vehic"))[0] == AM + "Vehicle"      # début de mot
    js = _parse(client, pid, "les vehicules de puissance superieure a 100", "fr")
    roles = {t["text"]: t["role"] for t in js["tokens"]}
    assert roles["superieure"] == "operator" and js["unmatched"] == []
    assert any(f["kind"] == "number_range" for f in js["guided"]["filters"])
    assert _parse(client, pid, "zzzz qqqq")["guided"] is None                 # rien d'approchant : pas de devinette


def test_osa_distance():
    assert search.osa("vehicels", "vehicle") == 2 and search.osa("vehicel", "vehicle") == 1
    assert search.osa("abc", "abc") == 0 and search.osa("abc", "xyzabc", 2) == 3
    assert [search.tolerance(w) for w in ("car", "fuel", "vehicule")] == [0, 1, 2]


def test_live_on_local_store_returns_rows_once_demo_data_is_loaded(client, pid):
    body = {"text": "je cherche les vehicules avec un moteur diesel", "lang": "fr", "endpoint": {"kind": "local"}}
    empty = client.post(f"/api/projects/{pid}/query/search/live", json=body).json()
    assert empty["run_error"] is None and empty["result"]["rows"] == []   # l'ontologie seule n'a pas de véhicules
    assert client.post(f"/api/projects/{pid}/store/load", data={"sample": "demo", "inference": "none"}).status_code == 200
    js = client.post(f"/api/projects/{pid}/query/search/live", json=body).json()
    assert js["run_error"] is None and 0 < len(js["result"]["rows"]) <= search.LIVE_LIMIT


@pytest.fixture
def demo(client, pid):
    assert client.post(f"/api/projects/{pid}/store/load", data={"sample": "demo", "inference": "none"}).status_code == 200
    return pid


def _live(client, pid, text, lang):
    js = client.post(f"/api/projects/{pid}/query/search/live", json={"text": text, "lang": lang, "endpoint": {"kind": "local"}}).json()
    assert js["run_error"] is None, js["run_error"]
    return js


@pytest.mark.parametrize("text,lang", [
    ("which model is made by renault ?", "en"),
    ("Which models are built by Renault?", "fr"),
    ("quels modèles sont fabriqués par renault ?", "fr"),
    ("quels modeles sont produits par RENAULT", "en"),
])
def test_made_by_value_questions(client, demo, text, lang):
    js = _live(client, demo, text, lang)
    assert js["unmatched"] == [], js["tokens"]
    g = js["guided"]
    assert g["root"]["class_iri"] == AM + "VehicleModel"
    assert g["steps"][0]["property_iri"] == AM + "madeBy" and g["steps"][0]["to_class_iri"] == AM + "Brand"
    f = g["filters"][0]
    assert f["kind"] == "in_values" and f["as_values"] and f["values"] == [AM + "brand_renault"]   # L75 : individu connu, plus de regex
    assert "REGEX(" not in js["sparql"] and "VALUES ?" in js["sparql"]
    assert 0 < len(js["result"]["rows"]) < 8


def test_accent_insensitive_value_pattern_is_safe():
    pat = search.accent_regex("Citroën")
    assert pat.startswith("[cç]") and "[nñ]" in pat and "(œ|" in pat        # L68 : marques combinantes et ligature œ tolérées
    pat = search.accent_regex('a.*") }')
    rest = pat.replace(search._COMB, "")
    assert not set(rest) & set("*()|{}^$?\"\\")                         # aucun métacaractère de l'utilisateur


def test_progressive_live_results_narrow_down(client, demo):
    seq = ["quels modèles", "quels modèles sont fabriqués", "quels modèles sont fabriqués par", "quels modèles sont fabriqués par ren",
           "quels modèles sont fabriqués par renault"]
    counts, cols = [], []
    for t in seq:
        js = _live(client, demo, t, "fr")
        assert js["guided"] is not None and js["unmatched"] == [], t   # phrase incomplète : jamais bloquante
        counts.append(len(js["result"]["rows"]))
        cols.append(js["result"]["columns"])
    assert counts == sorted(counts, reverse=True) and counts[0] > counts[-1] > 0
    assert len(cols[1]) == 2   # « … fabriqués » : le fabricant en colonne, sans filtre
    js = _live(client, demo, "vehicles", "en")
    assert js["result"]["total"] == len(js["result"]["rows"])


def test_total_beyond_the_limit(client, demo, monkeypatch):
    monkeypatch.setattr(search, "LIVE_LIMIT", 3)
    js = _live(client, demo, "vehicles", "en")
    assert len(js["result"]["rows"]) == 3 and js["result"]["truncated"] and js["result"]["total"] > 3
