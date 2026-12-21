"""L68 — recherche directe : « l'une des valeurs », règles normatives de la revue SPARQL (journal/L68/revue-sparql.md, R1 à R14),
jeu T1 à T21 sur automaint + données de démo, et propriété « tout SPARQL généré se parse dans rdflib ET Oxigraph et s'exécute »."""
import re

import pyoxigraph as ox
import pytest
from fastapi.testclient import TestClient
from rdflib.plugins.sparql import prepareQuery

from ontoforge.main import app
from ontoforge.queries import search

AM = "https://w3id.org/ontoforge/automaint#"

# T1 à T21 : (phrase, lignes DISTINCT attendues sur la variable racine) ; None = pas de compte attendu (vérifié par d'autres tests)
EXPECTED = [
    ("Model made by Renault", 2), ("Model made by Toyota", 1),                                                     # T1, T2
    ("Model made by Renault or Toyota", 3), ("modèles fabriqués par Renault ou Toyota", 3),                         # T3
    ("Model made by Renault, Toyota", 3), ("models made by Renault and Toyota", 3), ("Model made by Renault / Toyota", 3),
    ("models made by renault or toyota", 3), ("models mdae by Renault or Toyota", 3),                               # T4
    ("Model made by Citroën or Peugeot or Dacia or Hyundai", 5),                                                    # T5
    ("model made by citroen", 1), ("model made by CITROËN", 1),                                                     # T6
    ("brand Toyota", 1), ("marques Renault ou Toyota", 2),                                                          # T8
    ("vehicles made by Renault or Toyota", 15), ("véhicules fabriqués par Toyota ou Renault", 15),                  # T9
    ("repair orders concerning vehicles made by Toyota", 15),                                                       # T10
    ("ordres de réparation sur véhicules fabriqués par Toyota ou Renault", 44),
    ("recalls applying to models made by Renault", 2),                                                              # T11
    ("customers owning electric vehicles", 9),                                                                      # T12
    ('vehicle vin "VF1" or "VF3"', 14),                                                                             # T13
    ('brand "citroen"', 1), ('brand "CITROËN"', 1),                                                                 # T14
    ("repair orders opened after 2025", 52), ("repair orders opened en 2025", 68),                                  # T15
    ("vehicules mis en circulation en 2021", 10), ("vehicles power between 80 and 120", 15),                       # T16 (revalidés)
    ("vehicules puissance au moins 100", 10),
    ('vehicles "a\\u0041b"', 0),                                                                                    # T17
    ("made by Renault", 2),                                                                                         # T20
]
# phrases dont seul le SPARQL est contrôlé (T7, T17 à T21, phrases des recettes L65 à L68)
OTHERS = [
    "Model made by Renaut or Toyta", 'vehicles "é"', "model made by } SELECT * WHERE {?s ?p ?o", 'model made by a"b', "model made by R.nault",
    "model made by .*", "model made by 日本", "model made by 😀", "", "modèles de Toyota", "vehicles registered before 2020",
    "which model is made by renault ?", "quels modèles sont fabriqués par renault ?", "i'm looking for vehicules with fuel engine",
    "je cherche les vehicule avec un moteur diesel", "engines diesel or electric", "vehicles with diesel and petrol engine", "quels modèles",
    "quels modèles sont fabriqués par", "qqqqq", "vehicels", "vehic", 'models made by "Ren\\" } DROP ALL #" or Toyota',
    "models made by a.*(b|c) or Toyota", "Model made by , or / and", "les vehicules de puissance superieure a 100", "œuvres ß æ",
    "Model made by Renault or Toyota, Peugeot / Dacia et Fiat", 'brand = "Renault"', "repair orders opened before 2025",
    "repair orders opened since 2025", "repair orders opened avant 2024",
    "model made by a . . . . . . z or Toyota", "model made by " + "w" * 250 + " or Toyota", 'brand = "' + "x" * 250 + '"', 'brand "' + "x" * 250 + '"',
    "model made by a\\u0041b or Toyota",   # L89 : SEC-L87-01 / 02 / 04, parité cœur TypeScript
]


@pytest.fixture(scope="module")
def env(tmp_path_factory):
    d = tmp_path_factory.mktemp("l68")
    mp = pytest.MonkeyPatch()
    mp.setenv("ONTOFORGE_DATA", str(d))
    mp.setenv("ONTOFORGE_LOCAL_STORE_DIR", str(d / "ls"))
    c = TestClient(app)
    pid = c.post("/api/projects", json={"name": "AM", "sample": "automaint"}).json()["id"]
    assert c.post(f"/api/projects/{pid}/store/load", data={"sample": "demo", "inference": "none"}).status_code == 200
    yield c, pid
    mp.undo()


def _live(env, text, lang="en"):
    c, pid = env
    r = c.post(f"/api/projects/{pid}/query/search/live", json={"text": text, "lang": lang, "endpoint": {"kind": "local"}})
    assert r.status_code == 200, (text, r.text)       # R5 : jamais de 403 « lecture seule » pour une phrase de l'utilisateur
    js = r.json()
    assert js["run_error"] is None, (text, js["run_error"], js["sparql"])
    return js


def _roots(js):
    if not js["result"]:
        return None
    root = js["result"]["columns"][0]
    return len({(r.get(root) or {}).get("value") for r in js["result"]["rows"]})


def _roles(js):
    return {t["text"]: (t["role"], t["use"]) for t in js["tokens"]}


@pytest.mark.parametrize("text,count", EXPECTED, ids=[t for t, _ in EXPECTED])
def test_expected_counts_on_automaint(env, text, count):
    js = _live(env, text)
    assert _roots(js) == count, (js["tokens"], js["sparql"])


@pytest.mark.parametrize("text", [t for t, _ in EXPECTED] + OTHERS)
def test_every_generated_sparql_parses_in_rdflib_and_oxigraph(env, text):
    """R13 : propriété sur toutes les phrases des recettes et du jeu T : rdflib, Oxigraph, comptage, traductions."""
    js = _live(env, text)
    if js["sparql"] is None:
        return
    for q in (js["sparql"], search.count_query(js["sparql"])):
        assert prepareQuery(q).algebra.name == "SelectQuery", q
        ox.Store().query(q)
    for pat in re.findall(r'REGEX\(STR\(\?\w+\), "((?:[^"\\]|\\.)*)", "i"\)', js["sparql"]):
        re.compile(pat.replace("\\\\", "\\"))                                     # R3 : motif compilable
    c, pid = env
    for t in ("neo4j", "curiosity"):
        assert c.post(f"/api/projects/{pid}/query/build", json={"guided": js["guided"], "target": t}).status_code == 200


@pytest.mark.parametrize("text,lang", [
    ("Model made by Renault or Toyota", "en"), ("modèles fabriqués par Renault ou Toyota", "fr"),
    ("Model made by Renault / Toyota", "en"), ("Model made by Toyota, Renault", "en"),
])
def test_or_between_values_is_one_condition(env, text, lang):
    js = _live(env, text, lang)
    assert js["unmatched"] == [] and not js["widened"]
    r = _roles(js)
    assert r["Renault"] == ("value", "filter") and r["Toyota"] == ("value", "filter")   # L75 : individus connus de la classe Brand
    flt = js["guided"]["filters"]
    assert len(flt) == 1 and flt[0]["kind"] == "in_values" and flt[0]["as_values"] and len(flt[0]["values"]) == 2
    assert js["sparql"].count("VALUES ?") == 1 and "REGEX(" not in js["sparql"] and "UNION" not in js["sparql"]   # R1 : une seule condition, jamais UNION


def test_progressive_or_never_fewer_rows(env):
    counts = [_roots(_live(env, t)) for t in ("Model made by Renault", "Model made by Renault or Peugeot", "Model made by Renault, Peugeot or Toyota")]
    assert 0 < counts[0] < counts[1] <= counts[2]


def test_and_between_values_reads_as_either_with_a_note(env):
    js = _live(env, "models made by Renault and Peugeot")
    assert js["notes"] and _roots(js) == _roots(_live(env, "models made by Renault or Peugeot"))
    js = _live(env, "modèles fabriqués par Renault et Peugeot", "fr")
    assert _roles(js)["et"] == ("operator", "filter") and js["notes"]


def test_known_individuals_use_in_not_regex(env):
    js = _live(env, "engines diesel or electric")
    f = js["guided"]["filters"]
    assert len(f) == 1 and f[0]["kind"] == "in_values" and set(f[0]["values"]) == {AM + "Diesel", AM + "Electric"}
    assert " IN (" in js["sparql"] and "REGEX" not in js["sparql"]


def test_quoted_values_or_on_the_same_attribute(env):
    js = _live(env, 'vehicle vin "VF1" or "VF3"')                                      # R8 : OU sur le même attribut
    assert len(js["guided"]["filters"]) == 1 and js["guided"]["filters"][0]["property_iri"] == AM + "vin"


def test_equals_is_anchored_and_folded(env):
    """L88 : depuis L86, « égal à » est un filtre `equals` + `fold` (lisible dans l'éditeur guidé) et non plus un `regex` brut ; la
    garantie reste la même, vérifiée sur le SPARQL ET sur les lignes : motif ancré ^…$, casse et accents ignorés, jamais « contient »."""
    js = _live(env, 'brand = "renault"')
    f = js["guided"]["filters"][0]
    assert f["kind"] == "equals" and f["fold"] is True and f["value"] == "renault" and _roots(js) == 1
    pats = re.findall(r'REGEX\(STR\(\?\w+\), "((?:[^"\\]|\\.)*)", "i"\)', js["sparql"])
    assert len(pats) == 1 and pats[0].startswith("^") and pats[0].endswith("$"), js["sparql"]     # ancrage
    assert pats[0] == "^" + search.accent_regex("renault") + "$"                                    # même motif d'accents que la barre
    for typed, n in (('brand = "RENAULT"', 1), ('brand = "Rénault"', 1), ('brand = "renaul"', 0), ('brand = "enault"', 0)):
        js = _live(env, typed)       # casse et accents repliés ; préfixe ou suffixe seul refusé
        assert len(js["result"]["rows"]) == n, (typed, js["sparql"])


def test_name_property_is_the_most_specific_whatever_the_language(env):
    """L88 : « mann » était cherché dans `displayName` (hérité de Party) en français, car l'ordre alphabétique des libellés (« nom affiché »
    avant « nom de la marque ») décidait ; la propriété propre de la classe (`brandName`) passe avant, dans les deux langues."""
    for text, lang in (("brand mann", "en"), ("marque mann", "fr"), ("vehicle model made by renault or mann", "en"),
                       ("modèle de véhicule fabriqué par renault ou mann", "fr")):
        js = _live(env, text, lang)
        assert "am:brandName" in js["sparql"] and "am:displayName" not in js["sparql"], (text, js["sparql"])
    assert _roots(_live(env, "marque mann", "fr")) == 1
    assert _roots(_live(env, "brand mann", "en")) == 1
    assert "am:displayName" in _live(env, "garage Toulouse", "fr")["sparql"]                         # sans propriété plus propre : inchangé


def test_filters_target_the_relation_target(env):
    js = _live(env, "repair orders concerning vehicles made by Toyota")             # R7 : jamais le garage
    assert "garage" not in js["sparql"].lower() and "am:madeBy" in js["sparql"]
    js = _live(env, "made by Renault")                                                # R7 : pas l'homonyme hasManufacturer
    assert js["guided"]["root"]["class_iri"] == AM + "VehicleModel"


def test_constraints_not_understood_are_never_silent(env):
    """R6 : un mot non compris, un nombre sans attribut, un caractère non cherchable : note et `widened`, jamais en silence."""
    for text in ("modèles de Toyota", "vehicles registered before 2020", "model made by 😀", "model made by } SELECT * WHERE {?s ?p ?o"):
        js = _live(env, text)
        assert js["widened"] and js["notes"], text
    js = _live(env, "model made by 日本")                                              # lettres non latines gardées : filtre, 0 ligne
    assert "日本" in js["sparql"] and _roots(js) == 0


def test_dates_half_open_and_operators(env):
    sp = _live(env, "repair orders opened after 2025")["sparql"]
    assert '>= "2026-01-01T00:00:00"' in sp and "23:59:59" not in sp
    sp = _live(env, "repair orders opened en 2025")["sparql"]
    assert '>= "2025-01-01T00:00:00"' in sp and '< "2026-01-01T00:00:00"' in sp
    sp = _live(env, "repair orders opened before 2025")["sparql"]
    assert '< "2025-01-01T00:00:00"' in sp and ">=" not in sp.split("FILTER", 1)[1]


def test_backslash_u_is_neutralised_with_a_note(env):
    js = _live(env, 'vehicles "a\\u0041b"')
    assert js["notes"] and "\\u" not in js["sparql"]


def test_user_metacharacters_never_reach_the_pattern():
    pat = search.any_of(["a.*(b|c)", 'x") }', "Ren"])
    assert pat.startswith("(") and pat.endswith(")") and pat.count("|") == 2
    rest = pat[1:-1].replace(search._COMB, "")
    assert not set(rest) & set("*(){}^$?+\"\\")
    assert search.any_of(["Renault"]) == search.accent_regex("Renault")
    assert search.any_of(["Renault", "renault"]) == search.accent_regex("Renault")   # doublon retiré
    assert search.accent_regex("😀") == "" and search.accent_regex("日本") == "日本"
    assert "(œ|" in search.accent_regex("oeuvre") and "(ß|" in search.accent_regex("strasse")


def test_prefixed_names_are_strict_pn_local():
    from ontoforge.queries.builder import _Terms
    t = _Terms({"am": AM})
    assert t.iri(AM + "Vehicle") == "am:Vehicle" and t.iri(AM + "a²") == f"<{AM}a²>"   # B8 : `am:a²` invalide -> IRI complète
