"""L100 : fiche d'un objet (types, attributs, liens sortants et entrants, suite d'une relation), droits et données hostiles."""
from __future__ import annotations

import json
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from ontoforge import ratelimit
from ontoforge.collab.routes import ROUTES
from ontoforge.queries import endpoint as ep_mod, objects as ob, sparql_lock
from ontoforge.queries.vocabulary import Vocabulary

ROOT = Path(__file__).resolve().parents[2]
AM = "https://w3id.org/ontoforge/automaint#"
LABEL = "http://www.w3.org/2000/01/rdf-schema#label"
LOCAL = {"kind": "local"}


@pytest.fixture(scope="module")
def vocab():
    return Vocabulary(json.loads((ROOT / "qgi" / "fixtures" / "vocabulary.automaint.json").read_text(encoding="utf-8")))


@pytest.fixture(scope="module")
def env(tmp_path_factory):
    import os
    old = {k: os.environ.get(k) for k in ("ONTOFORGE_DATA",)}
    os.environ["ONTOFORGE_DATA"] = str(tmp_path_factory.mktemp("l100"))
    from ontoforge.main import app
    try:
        with TestClient(app) as c:
            pid = c.post("/api/projects", json={"name": "L100", "sample": "automaint"}).json()["id"]
            assert c.post(f"/api/projects/{pid}/store/load", data={"sample": "demo"}).status_code == 200
            yield c, pid
    finally:
        for k, v in old.items():
            os.environ.pop(k, None) if v is None else os.environ.__setitem__(k, v)


def post(c, pid, iri, **kw):
    return c.post(f"/api/projects/{pid}/query/object", json={"iri": iri, "endpoint": LOCAL, "lang": "fr", **kw})


def group(d, direction, name):
    return next(g for g in d["links"] if g["direction"] == direction and g["iri"] == AM + name)


def test_card_of_a_demo_vehicle(env):
    c, pid = env
    t0 = time.perf_counter()
    d = post(c, pid, AM + "veh_28").json()
    assert time.perf_counter() - t0 < 15
    assert d["found"] and d["label"] and d["label"] != "veh_28" and AM + "Vehicle" in [t["iri"] for t in d["types"]]
    assert all(t["known"] for t in d["types"]) and d["links_error"] is None
    model = group(d, "out", "ofModel")
    assert model["count"] == 1 and model["items"][0]["iri"] == AM + "model_yaris_h" and model["items"][0]["label"] != "model_yaris_h"
    # la démonstration enregistre concerns ET son inverse hasRepairOrder : les ordres ne sont montrés qu'une fois
    orders = group(d, "out", "hasRepairOrder")
    assert orders["count"] >= 2 and AM + "ro_117" in [i["iri"] for i in orders["items"]]
    assert not [g for g in d["links"] if g["direction"] == "in" and g["iri"] == AM + "concerns"]
    assert orders["items"][0]["type"]["iri"] == AM + "RepairOrder"
    assert any(a["known"] and a["values"] for a in d["attributes"])


def test_more_of_one_relation_without_gap_or_repeat(env):
    c, pid = env
    d = post(c, pid, AM + "RepairOrder_absent").json()
    assert d["found"] is False and d["label"] == "RepairOrder_absent"
    d = post(c, pid, AM + "brand_toyota").json()
    g = max(d["links"], key=lambda x: x["count"])
    r = post(c, pid, AM + "brand_toyota", property=g["iri"], direction=g["direction"], offset=0).json()
    assert [i["iri"] for i in r["items"]][:len(g["items"])] == [i["iri"] for i in g["items"]]
    assert len(r["items"]) == min(g["count"], ob.PAGE) and (r["next"] is None) == (g["count"] <= ob.PAGE)


def test_api_rejects_bad_input_and_keeps_the_same_guards(env):
    c, pid = env
    for bad in ("", "x", "http://x/a> ?p ?o } #", "http://x/a\n", "http://x/\u202eb", "http://x/" + "a" * 600):
        assert post(c, pid, bad).status_code == 422, bad
    assert post(c, pid, AM + "veh_28", property="http://x/p> . } DELETE").status_code == 422
    assert post(c, pid, AM + "veh_28", property=AM + "concerns", direction="both").status_code == 422
    assert post(c, pid, AM + "veh_28", config_endpoint="x").status_code == 422
    assert post(c, pid, AM + "veh_28", endpoint=None, config_endpoint="inconnu").status_code == 404
    assert post(c, "inconnu", AM + "veh_28").status_code == 404
    assert c.post(f"/api/projects/{pid}/query/object", json={"iri": AM + "veh_28"}).status_code == 409
    assert ROUTES[("POST", "/api/projects/{pid}/query/object")][0] == "read"
    assert ratelimit.category("/api/projects/abc/query/object") == "heavy"


def test_queries_are_selects(vocab):
    i = "http://ex.org/a"
    for q in (ob.facts_query(vocab, i), ob.counts_query(vocab, i), ob.names_query(vocab, [i]), ob.recount_query(vocab, i, [AM + "concerns"]), ob.page_query(vocab, i, AM + "concerns", "in", 30),
              ob.items_query(vocab, i, [("out", AM + "concerns"), ("in", AM + "madeBy")])):
        assert ep_mod.query_form(q) == "SELECT"
        sparql_lock.parse_query(q)


def u(v): return {"type": "uri", "value": v}
def lit(v, **k): return {"type": "literal", "value": v, **k}


def test_hostile_rows_are_cleaned_and_bounded(vocab):
    rows = [{"p": u(LABEL), "v": lit("A\u202eB\x00C", **{"xml:lang": "fr"})}, {"p": u("http://x/a b"), "v": lit("x")},
            {"p": u("http://x/long"), "v": lit("y" * 9000, datatype="javascript:x y")}, {"p": u(ob.TYPE), "v": u("http://x/<b>")},
            {"p": None, "v": None}, {"p": u("http://x/n"), "v": lit("l1\nl2")}]
    d = ob.read_facts(vocab, "http://x/o", rows)
    assert d["label"] == "AB C" and d["types"] == []
    by = {a["iri"]: a for a in d["attributes"]}
    assert set(by) == {LABEL, "http://x/long", "http://x/n"} and len(by["http://x/long"]["values"][0]["value"]) == ob.MAX_VALUE
    assert by["http://x/long"]["values"][0]["datatype"] is None and by["http://x/n"]["values"][0]["value"] == "l1\nl2"
    assert by[LABEL]["known"] and not by["http://x/n"]["known"] and d["attributes"][0]["iri"] == LABEL
    g = ob.read_counts(vocab, [{"d": lit("out"), "p": u(AM + "madeBy"), "b": lit("false"), "n": lit("2")}, {"d": lit("out"), "p": u(AM + "madeBy"), "b": lit("true"), "n": lit("3")},
                               {"d": lit("zz"), "p": u(AM + "madeBy"), "n": lit("2")}, {"d": lit("in"), "p": u("http://x/p"), "b": lit("false"), "n": lit("NaN")}])
    assert [(x["count"], x["anonymous"]) for x in g] == [(2, 3)]


def test_links_failure_keeps_attributes(vocab):
    def execute(q, n):
        if "COUNT" in q:
            raise ep_mod.EndpointError("Délai dépassé", 504)
        return ep_mod.QueryResult(rows=[{"p": u(LABEL), "v": lit("Objet")}])
    d = ob.card(vocab, "http://x/o", execute, ep_mod.EndpointError)
    assert d["label"] == "Objet" and d["links"] == [] and d["links_error"] == "Délai dépassé" and d["found"]


def test_mirror_links_are_removed_only_when_really_mirrored(vocab):
    """Deux ordres concernent l'objet, un seul est aussi enregistré dans l'autre sens : l'autre reste visible parmi les liens entrants."""
    import pyoxigraph as ox
    st, o = ox.Store(), "http://x/veh"
    n = ox.NamedNode
    for s_, p, x in ((AM + "ro1", "concerns", o), (AM + "ro2", "concerns", o), (o, "hasRepairOrder", AM + "ro1")):
        st.add(ox.Quad(n(s_), n(AM + p), n(x)))

    def execute(q, limit):
        res = st.query(q)
        cell = lambda t: None if t is None else u(t.value) if isinstance(t, ox.NamedNode) else lit(t.value)  # noqa: E731
        return ep_mod.QueryResult(rows=[{v.value: cell(r[v.value]) for v in res.variables} for r in res])
    d = ob.card(vocab, o, execute, ep_mod.EndpointError)
    got = {(g["direction"], g["iri"].split("#")[1]): (g["count"], [i["iri"][-3:] for i in g["items"]]) for g in d["links"]}
    assert got == {("out", "hasRepairOrder"): (1, ["ro1"]), ("in", "concerns"): (1, ["ro2"])}
    assert [i["iri"] for i in ob.page(vocab, o, AM + "concerns", "in", 0, execute)["items"]] == [AM + "ro2"]


def test_most_precise_type_first(vocab):
    sub = next((c for c, e in vocab.classes.items() if e.get("parents") and e["parents"][0] in vocab.classes), None)
    parent = vocab.classes[sub]["parents"][0]
    ts = ob.shown_types(vocab, [parent, "http://www.w3.org/2002/07/owl#NamedIndividual", sub])
    assert [t["iri"] for t in ts] == [sub]
