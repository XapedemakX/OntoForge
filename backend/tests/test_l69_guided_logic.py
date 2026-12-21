"""L69 — phrase guidée : critères combinés ET / OU, groupes imbriqués, NON, condition sur une classe liée.

Comptes attendus calculés à la main sur le jeu automaint (données de démo) :
- 8 modèles : Clio V (Renault, 2021), Mégane E-Tech (Renault, 2023), e-208 (Peugeot, 2022), 308 (Peugeot, 2022),
  Yaris Hybride (Toyota, 2023), Ioniq Hybride (Hyundai, 2021), C3 (Citroën, 2020), Duster (Dacia, 2022) ;
- 40 véhicules : 5 par modèle ; carburants : Clio, C3 essence ; Mégane, e-208 électrique ; 308, Duster diesel ;
  Yaris, Ioniq électrique + essence (20 véhicules ont un moteur électrique).
"""
import io
import re

import pyoxigraph as ox
import pytest
from fastapi.testclient import TestClient
from rdflib.plugins.sparql import prepareQuery

from ontoforge.main import app
from ontoforge.queries import builder, search
from ontoforge.queries.builder import GuidedQuery

AM = "https://w3id.org/ontoforge/automaint#"


# ---- fabrique d'arbres ------------------------------------------------------------------------------------------------------------

def leaf(prop, kind, value=None, neg=False, **kw):
    return {"type": "filter", "negate": neg,
            "filter": {"var": "_", "kind": kind, "property_iri": AM + prop if prop else None, "value": value, **kw}}


def text(prop, value, neg=False):
    return leaf(prop, "text_contains", value, neg, fold=True)


def year_ge(y):
    return leaf("modelYear", "number_range", y)


def one_of(*iris, neg=False):
    return leaf(None, "in_values", neg=neg, values=[AM + i for i in iris], is_iri=True)


def group(*items, ops=None, neg=False):
    ops = ops if ops is not None else ["and"] * (len(items) - 1)
    return {"type": "group", "ops": ops, "items": list(items), "negate": neg}


def related(path, where=None, neg=False):
    return {"type": "related", "negate": neg, "where": where,
            "path": [{"property_iri": AM + p, "inverse": False, "to_class_iri": AM + c if c else None} for p, c in path]}


def made_by(name, neg=False):
    return related([("madeBy", "Brand")], group(text("brandName", name)), neg)


def model_made_by(name, neg=False):   # depuis un véhicule : deux niveaux (modèle puis marque)
    return related([("ofModel", "VehicleModel"), ("madeBy", "Brand")], group(text("brandName", name)), neg)


def fuel(f):                          # depuis un véhicule : moteur puis carburant (individu connu)
    return related([("hasEngine", "Engine"), ("usesFuel", None)], group(one_of(f)))


def q(cls, var, tree):
    return {"root": {"var": var, "class_iri": AM + cls}, "logic": {var: tree}, "select": [{"var": var}], "limit": 1000}


O = "OR"
CASES = [
    # (identifiant, requête, lignes attendues)
    ("A_and_B", q("VehicleModel", "m", group(made_by("Renault"), year_ge(2022))), 1),                          # Mégane
    ("A_or_B", q("VehicleModel", "m", group(made_by("Renault"), made_by("Toyota"), ops=["or"])), 3),
    ("(A_or_B)_and_C", q("VehicleModel", "m", group(group(made_by("Renault"), made_by("Peugeot"), ops=["or"]), year_ge(2022))), 3),
    ("A_and_(B_or_C)", q("VehicleModel", "m", group(year_ge(2022), group(made_by("Renault"), made_by("Dacia"), ops=["or"]))), 2),
    ("not_A", q("VehicleModel", "m", group(made_by("Renault", neg=True))), 6),
    ("not_(A_or_B)", q("VehicleModel", "m", group(group(made_by("Renault"), made_by("Peugeot"), ops=["or"], neg=True))), 4),
    ("A_and_not_B", q("VehicleModel", "m", group(made_by("Peugeot"), text("modelName", "e-2", neg=True))), 1),  # 308
    ("A_and_B_or_C_precedence", q("VehicleModel", "m", group(made_by("Renault"), year_ge(2022), made_by("Toyota"), ops=["and", "or"])), 2),
    ("A_and_(B_or_C)_explicit", q("VehicleModel", "m", group(made_by("Renault"), group(year_ge(2022), made_by("Toyota"), ops=["or"]))), 1),
    ("accent_fold", q("VehicleModel", "m", group(text("modelName", "megane"), text("modelName", "CLIO"), ops=["or"])), 2),
    ("entity_or_value", q("VehicleModel", "m", group(one_of("model_clio", "model_c3"), year_ge(2023), ops=["or"])), 4),
    ("related_two_levels", q("Vehicle", "v", group(model_made_by("Renault"))), 10),
    ("related_two_levels_or", q("Vehicle", "v", group(model_made_by("Renault"), model_made_by("Toyota"), ops=["or"])), 15),
    ("electric_and_not_(hyundai_or_toyota)", q("Vehicle", "v", group(fuel("Electric"), group(model_made_by("Hyundai"), model_made_by("Toyota"),
                                                                                             ops=["or"], neg=True))), 10),
    ("diesel_or_toyota", q("Vehicle", "v", group(fuel("Diesel"), model_made_by("Toyota"), ops=["or"])), 15),
    ("related_nested_conditions", q("Vehicle", "v", group(related([("ofModel", "VehicleModel")],
                                                                  group(made_by("Renault"), year_ge(2023))))), 5),          # Mégane
    ("related_exists_only_negated", q("VehicleModel", "m", group(related([("madeBy", "Brand")], neg=True))), 0),
]


@pytest.fixture(scope="module")
def env(tmp_path_factory):
    d = tmp_path_factory.mktemp("l69")
    mp = pytest.MonkeyPatch()
    mp.setenv("ONTOFORGE_DATA", str(d))
    mp.setenv("ONTOFORGE_LOCAL_STORE_DIR", str(d / "ls"))
    c = TestClient(app)
    pid = c.post("/api/projects", json={"name": "AM", "sample": "automaint"}).json()["id"]
    assert c.post(f"/api/projects/{pid}/store/load", data={"sample": "demo", "inference": "none"}).status_code == 200
    yield c, pid
    mp.undo()


def _run(env, g):
    c, pid = env
    r = c.post(f"/api/projects/{pid}/query/run", json={"guided": g, "endpoint": {"kind": "local"}, "limit": 1000})
    assert r.status_code == 200, r.text
    js = r.json()
    return {(row.get(js["columns"][0]) or {}).get("value") for row in js["rows"]}, js["sparql"]


def _build(env, g, target="neo4j"):
    c, pid = env
    r = c.post(f"/api/projects/{pid}/query/build", json={"guided": g, "target": target})
    assert r.status_code == 200, r.text
    return r.json()


@pytest.mark.parametrize("g,count", [(g, n) for _, g, n in CASES], ids=[i for i, _, _ in CASES])
def test_expected_counts_on_automaint(env, g, count):
    rows, sparql = _run(env, g)
    assert len(rows) == count, sparql


@pytest.mark.parametrize("g", [g for _, g, _ in CASES], ids=[i for i, _, _ in CASES])
def test_sparql_parses_in_rdflib_and_oxigraph_and_targets_agree(env, g):
    b = _build(env, g)
    sparql = b["sparql"]
    assert prepareQuery(sparql).algebra.name == "SelectQuery"
    ox.Store().query(sparql)
    assert "UNION" not in sparql                                             # jamais nécessaire : FILTER parenthésé
    # Cypher : même structure logique (autant de OU, de NON et de sous-motifs que de ||, de négations et d'EXISTS)
    cy = b["cypher"]
    assert cy and b["supported"]
    assert cy.count(" OR ") == sparql.count("||")
    assert cy.count("EXISTS {") == sparql.count("EXISTS {")
    assert len(re.findall(r"\bNOT (?!NULL)", cy)) == sparql.count("NOT EXISTS") + sparql.count("!")
    cur = _build(env, g, "curiosity")
    assert cur["curiosity"] and "VERIFIER" in cur["curiosity"].upper().replace("É", "E")      # Query API : À VÉRIFIER
    assert any("[curiosity]" in n for n in cur["notes"])                    # filtre non traduit : signalé, jamais perdu en silence


def test_precedence_is_explicit_in_sparql(env):
    g = CASES[7][1]
    sparql = _build(env, g)["sparql"]
    flt = next(line.strip() for line in sparql.splitlines() if "||" in line)
    assert re.fullmatch(r"FILTER\(\(\(EXISTS \{.*\} && EXISTS \{.*\}\) \|\| EXISTS \{.*\}\)\)", flt), flt   # ((A && B) || C)


def test_negation_and_not_exists(env):
    s = _build(env, CASES[4][1])["sparql"]
    assert "NOT EXISTS {" in s
    s = _build(env, CASES[5][1])["sparql"]
    assert "FILTER(!(EXISTS" in s


def test_flat_and_tree_lowers_to_linear_filters(env):
    """Rétrocompatibilité : un groupe « ET » de critères simples donne exactement le SPARQL linéaire d'avant L69."""
    flat = {"root": {"var": "m", "class_iri": AM + "VehicleModel"}, "logic": {"m": group(year_ge(2022), leaf("modelName", "text_contains", "e"))}}
    linear = {"root": {"var": "m", "class_iri": AM + "VehicleModel"},
              "filters": [{"var": "m", "kind": "number_range", "property_iri": AM + "modelYear", "value": 2022},
                          {"var": "m", "kind": "text_contains", "property_iri": AM + "modelName", "value": "e"}]}
    assert _build(env, flat)["sparql"] == _build(env, linear)["sparql"]
    assert "EXISTS" not in _build(env, linear)["sparql"]


def test_old_linear_query_unchanged():
    old = {"root": {"var": "m", "class_iri": AM + "VehicleModel"}, "steps": [],
           "filters": [{"var": "m", "kind": "text_contains", "property_iri": AM + "modelName", "value": "Clio"}], "select": [], "order_by": [],
           "limit": 100, "distinct": True}
    g = GuidedQuery.model_validate(old)
    assert g.logic == {} and g.filters[0].fold is False
    s = builder.to_sparql(g)
    assert 'CONTAINS(LCASE(STR(?m_modelName)), "clio")' in s and "REGEX" not in s
    assert GuidedQuery.model_validate(g.model_dump(mode="json")) == g


# ---- bornes et sûreté ---------------------------------------------------------------------------------------------------------------

def _err(env, g):
    c, pid = env
    r = c.post(f"/api/projects/{pid}/query/build", json={"guided": g})
    assert r.status_code == 422, r.text
    return r.json()["detail"]


def test_bounds(env):
    deep = group(group(group(group(year_ge(1)))))
    assert "profonde" in str(_err(env, q("VehicleModel", "m", deep)))
    assert "trop" in str(_err(env, q("VehicleModel", "m", group(*[year_ge(i) for i in range(builder.MAX_LOGIC_NODES)], ops=["or"] * 39)))).lower()
    assert "longue" in str(_err(env, q("VehicleModel", "m", group(text("modelName", "x" * 201), year_ge(1), ops=["or"]))))
    hops = related([("madeBy", "Brand")] * 4)
    assert "chemin" in str(_err(env, q("VehicleModel", "m", group(hops))))
    assert "opérateurs" in str(_err(env, q("VehicleModel", "m", group(year_ge(1), ops=["or", "or"]))))
    assert "inconnue" in str(_err(env, {"root": {"var": "m", "class_iri": AM + "VehicleModel"}, "logic": {"zz": group(year_ge(1))}}))
    bad_iri = related([("madeBy> } DROP ALL { <x", "Brand")])
    assert "IRI" in str(_err(env, q("VehicleModel", "m", group(bad_iri, year_ge(1), ops=["or"]))))


@pytest.mark.parametrize("value", ['Ren"ault } DROP ALL #', "a\\u0041b", ".*(x|y)", "line\nbreak", "'); MATCH (n) DETACH DELETE n //"])
def test_hostile_values_are_escaped(env, value):
    g = q("VehicleModel", "m", group(text("modelName", value), text("modelName", value + "2"), ops=["or"]))
    b = _build(env, g)
    prepareQuery(b["sparql"])
    ox.Store().query(b["sparql"])
    assert "DROP ALL" not in b["sparql"] and "DETACH" not in (b["cypher"] or "")
    rows, _ = _run(env, g)
    assert rows == set()


def test_nothing_searchable_is_an_explicit_error(env):
    assert "cherchable" in str(_err(env, q("VehicleModel", "m", group(text("modelName", "😀"), year_ge(1), ops=["or"]))))


def test_read_only_kept(env):
    c, pid = env
    r = c.post(f"/api/projects/{pid}/query/run", json={"sparql": "DELETE WHERE { ?s ?p ?o }", "endpoint": {"kind": "local"}})
    assert r.status_code in (400, 403, 422)


# ---- barre libre -> arbre (« Reprendre en phrase guidée ») ------------------------------------------------------------------------

@pytest.mark.parametrize("text,count", [("Model made by Renault or Toyota", 3), ("vehicles made by Renault or Toyota", 15),
                                        ("modèles fabriqués par Renault ou Toyota", 3), ("engines diesel or electric", None)])
def test_free_sentence_rebuilds_an_or_tree(env, text, count):
    c, pid = env
    js = c.post(f"/api/projects/{pid}/query/search/live", json={"text": text, "lang": "en", "endpoint": {"kind": "local"}}).json()
    tree = js["guided_tree"]
    assert tree is not None and tree["logic"]
    grp = next(iter(tree["logic"].values()))
    known = [i for i in grp["items"] if i["type"] == "filter" and i["filter"]["kind"] == "in_values"]
    if known:   # L95 (D-L95-01) : individus connus = UN critère « est l'un de » avec toutes les valeurs, jamais un OU de critères à une valeur
        assert len(known) == 1 and len(known[0]["filter"]["values"]) >= 2
    else:       # valeurs en texte : un OU de critères « contient »
        assert grp["ops"] == ["or"] * (len(grp["items"]) - 1) and len(grp["items"]) >= 2
    a, _ = _run(env, js["guided"])
    b, _ = _run(env, tree)
    assert a == b and (count is None or len(b) == count)


def test_free_sentence_without_or_has_no_tree(env):
    c, pid = env
    js = c.post(f"/api/projects/{pid}/query/search/live", json={"text": "Model made by Renault", "lang": "en", "endpoint": {"kind": "local"}}).json()
    assert js["guided_tree"] is None


def test_logic_tree_unit():
    f = builder.QFilter(var="b", kind="regex", property_iri=AM + "brandName", value="(x|y)")
    g = GuidedQuery(root=builder.Root(var="b", class_iri=AM + "Brand"), filters=[f])
    t = search.logic_tree(g, [(f, ["Renault", "Toyota"], False)])
    assert t.filters == [] and [i.filter.value for i in t.logic["b"].items] == ["Renault", "Toyota"]
    assert all(i.filter.fold for i in t.logic["b"].items)


# ---- sauvegarde : bibliothèque et .krk ----------------------------------------------------------------------------------------------

def test_saved_query_with_tree_and_krk_round_trip(env):
    c, pid = env
    g = CASES[2][1]
    r = c.post(f"/api/projects/{pid}/queries/saved", json={"name": "Combinée", "guided": g})
    assert r.status_code == 201, r.text
    old = {"root": {"var": "m", "class_iri": AM + "VehicleModel"}, "steps": [], "filters": [], "select": [], "order_by": [], "limit": 100}
    assert c.post(f"/api/projects/{pid}/queries/saved", json={"name": "Ancienne", "guided": old}).status_code == 201
    items = {x["name"]: x for x in c.get(f"/api/projects/{pid}/queries/saved").json()}
    assert items["Combinée"]["guided"]["logic"]["m"]["items"][0]["ops"] == ["or"]
    assert items["Ancienne"]["guided"]["logic"] == {}
    exp = c.get(f"/api/projects/{pid}/export.krk")
    assert exp.status_code == 200
    imp = c.post("/api/projects/import-krk", files={"file": ("p.krk", io.BytesIO(exp.content), "application/zip")})
    assert imp.status_code == 201, imp.text
    new = imp.json()["project"]["id"]
    items2 = {x["name"]: x for x in c.get(f"/api/projects/{new}/queries/saved").json()}
    assert items2["Combinée"]["guided"] == items["Combinée"]["guided"]
