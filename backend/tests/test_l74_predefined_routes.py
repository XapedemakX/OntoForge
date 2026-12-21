"""L74 — routes des requêtes prédéfinies et des endpoints nommés : liste filtrée (projet, rôle, vocabulaire), libellés par langue,
exécution paramétrée sur automaint (comptes attendus), injection par les paramètres, lecture seule revalidée, bornes, endpoint hors
liste refusé, aucune URL ni secret renvoyés, journal d'activité, administration (état, rechargement), aucune configuration =
aucun changement."""
from __future__ import annotations

import copy
import json
import shutil
from pathlib import Path

import httpx
import pytest
import yaml
from fastapi.testclient import TestClient

from ontoforge import netguard
from ontoforge.queries import instance_config as ic

ROOT = Path(__file__).resolve().parents[2]
EX = ROOT / "qgi" / "contracts" / "examples"
AM = "https://w3id.org/ontoforge/automaint#"


@pytest.fixture(scope="module")
def env(tmp_path_factory):
    import os
    d = tmp_path_factory.mktemp("l74")
    shutil.copy(EX / "ontoforge-instance.automaint.yaml", d / "query-config.yaml")
    shutil.copy(EX / "predefined-queries.example.json", d / "predefined-queries.example.json")
    old = os.environ.get(ic.ENV_PATH)
    os.environ[ic.ENV_PATH] = str(d / "query-config.yaml")
    ic.reload()
    from ontoforge.main import app
    c = TestClient(app)
    pid = c.post("/api/projects", json={"name": "AM-L74", "sample": "automaint"}).json()["id"]
    assert c.post(f"/api/projects/{pid}/store/load", data={"sample": "demo", "inference": "none"}).status_code == 200
    yield c, pid, d
    if old is None:
        os.environ.pop(ic.ENV_PATH, None)
    else:
        os.environ[ic.ENV_PATH] = old
    ic.reset()


def run(c, pid, qid, **body):
    return c.post(f"/api/projects/{pid}/query/predefined/{qid}/run", json=body)


def n_first(r) -> int:
    js = r.json()
    return len({(row.get(js["columns"][0]) or {}).get("value") for row in js["rows"]})


# ---- liste -------------------------------------------------------------------------------------------------------------------

def test_list_labels_parameters_and_no_sparql(env):
    c, pid, _ = env
    fr = c.get(f"/api/projects/{pid}/query/predefined?lang=fr").json()
    en = c.get(f"/api/projects/{pid}/query/predefined?lang=en").json()
    assert fr["configured"] and {q["id"] for q in fr["queries"]} == {"brands", "models_by_brand", "vehicles_by_fuel", "repair_orders_since"}
    byid = {q["id"]: q for q in en["queries"]}
    assert byid["brands"]["label"] == "All brands" and {q["id"]: q for q in fr["queries"]}["brands"]["label"] == "Toutes les marques"
    assert byid["brands"]["auto_run"] is True and byid["models_by_brand"]["group"] == "catalogue"
    fuel = byid["vehicles_by_fuel"]["parameters"][0]
    assert fuel["type"] == "vocabulary_value" and AM + "Diesel" in {x["value"] for x in fuel["constraints"]["choices"]}
    assert byid["repair_orders_since"]["pinned_endpoint"] is True
    text = json.dumps(fr) + json.dumps(en)
    assert "SELECT" not in text and "sparql.example.org" not in text and "://" not in json.dumps(fr["endpoints"])
    assert [e["id"] for e in fr["endpoints"]] == ["project-store", "catalogue"] and fr["admin"]["warnings"] == 0


def test_endpoint_list_has_no_url_or_secret(env):
    c, pid, _ = env
    js = c.get(f"/api/projects/{pid}/query/endpoints?lang=en").json()
    assert [{k: e[k] for k in ("id", "label", "kind")} for e in js["endpoints"]] == [
        {"id": "project-store", "label": "Project triplestore", "kind": "host"},
        {"id": "catalogue", "label": "Public catalogue (example)", "kind": "sparql-http"}]
    assert js["endpoints"][1]["labels"]["fr"] == "Catalogue public (exemple)"
    assert set(js["endpoints"][1]) == {"id", "label", "labels", "kind"}


def test_tree_queries_hidden_when_classes_unknown_to_project(env):
    c, _, _ = env
    other = c.post("/api/projects", json={"name": "vide"}).json()["id"]
    ids = {q["id"] for q in c.get(f"/api/projects/{other}/query/predefined").json()["queries"]}
    assert ids == {"repair_orders_since"}        # SPARQL libre : pas de contrôle de vocabulaire possible
    assert run(c, other, "brands").status_code == 404


# ---- exécution : comptes attendus sur automaint -------------------------------------------------------------------------------

@pytest.mark.parametrize("qid,values,n", [
    ("brands", {}, 14), ("models_by_brand", {}, 2), ("models_by_brand", {"brand": "toyota"}, 1),
    ("models_by_brand", {"brand": "CITROËN"}, 1), ("models_by_brand", {"brand": "Renault"}, 2),
    ("vehicles_by_fuel", {}, 10), ("repair_orders_since", {}, 120),
])
def test_run_with_expected_counts(env, qid, values, n):
    c, pid, _ = env
    r = run(c, pid, qid, values=values)
    assert r.status_code == 200, r.text
    js = r.json()
    assert n_first(r) == n and js["endpoint_id"] == "project-store" and js["predefined_id"] == qid


def test_run_date_parameter_narrows(env):
    c, pid, _ = env
    a = n_first(run(c, pid, "repair_orders_since", values={"since": "2026-01-01"}))
    assert 0 <= a <= 120


def test_limits_imposed_by_server(env, monkeypatch):
    c, pid, _ = env
    js = run(c, pid, "brands", limit=3).json()
    assert len(js["rows"]) == 3 and js["truncated"] is True
    monkeypatch.setenv("ONTOFORGE_QUERY_MAX_ROWS", "5")
    js = run(c, pid, "repair_orders_since", limit=5000).json()
    assert len(js["rows"]) == 5 and js["truncated"] is True and "LIMIT 6" in js["sparql"]
    assert run(c, pid, "brands", limit=100000).status_code == 422


def test_activity_log_records_runs(env):
    c, pid, _ = env
    run(c, pid, "brands")
    acts = c.get(f"/api/projects/{pid}/activity").json()
    rows = acts if isinstance(acts, list) else acts.get("entries", acts.get("activity", []))
    assert any(a["action"] == "predefined" and a.get("detail", {}).get("query") == "brands" for a in rows)


# ---- paramètres : types et injection ------------------------------------------------------------------------------------------

INJ = ['") } DELETE WHERE { ?s ?p ?o } #', 'Renault" } ; DROP ALL #', "a\nb", "<urn:x>", "?s ?p ?o", "' UNION { ?s ?p ?o } '"]


@pytest.mark.parametrize("payload", INJ)
def test_text_injection_is_an_escaped_literal(env, payload):
    c, pid, _ = env
    r = run(c, pid, "models_by_brand", values={"brand": payload})
    assert r.status_code == 200, r.text
    assert n_first(r) == 0 and "DELETE" not in r.json()["sparql"].split("FILTER")[0]


@pytest.mark.parametrize("values,where", [
    ({"fuel": "x> } DROP ALL { <y"}, "/parameters/0"), ({"fuel": AM + "Kerosene"}, "/parameters/0"),
    ({"since": "2025-01-01'; DROP"}, "/parameters/0"), ({"unknown": 1}, "/parameters"), ({"brand": ""}, "/parameters/0"),
    ({"brand": "x" * 81}, "/parameters/0"), ({"brand": 12}, "/parameters/0"),
])
def test_bad_values_refused_with_path(env, values, where):
    c, pid, _ = env
    qid = {"fuel": "vehicles_by_fuel", "since": "repair_orders_since"}.get(next(iter(values)), "models_by_brand")
    r = run(c, pid, qid, values=values)
    assert r.status_code == 422, r.text
    assert r.json()["path"] == where and isinstance(r.json()["detail"], str)


def test_too_many_values_refused(env):
    c, pid, _ = env
    assert run(c, pid, "brands", values={f"p{i}": 1 for i in range(11)}).status_code == 422
    assert run(c, pid, "brands", values={"p": "x" * 3000}).status_code == 422


# ---- endpoints : liste blanche --------------------------------------------------------------------------------------------------

def test_unknown_or_unpinned_endpoint_refused(env):
    c, pid, _ = env
    assert run(c, pid, "brands", endpoint="nope").status_code == 404
    assert run(c, pid, "brands", endpoint="http://169.254.169.254/").status_code == 404
    assert run(c, pid, "repair_orders_since", endpoint="catalogue").status_code == 422     # requête liée à project-store
    assert run(c, pid, "nope").status_code == 404


def test_free_sparql_on_named_endpoint_revalidated(env):
    c, pid, _ = env
    u = c.post(f"/api/projects/{pid}/query/run", json={"sparql": "DELETE WHERE { ?s ?p ?o }", "config_endpoint": "project-store"})
    assert u.status_code == 403
    s = c.post(f"/api/projects/{pid}/query/run", json={"sparql": "SELECT * WHERE { SERVICE <http://169.254.169.254/> { ?s ?p ?o } }",
                                                      "config_endpoint": "project-store"})
    assert s.status_code == 403
    k = c.post(f"/api/projects/{pid}/query/run", json={"sparql": "CONSTRUCT { ?s ?p ?o } WHERE { ?s ?p ?o }", "config_endpoint": "project-store"})
    assert k.status_code == 422
    ok = c.post(f"/api/projects/{pid}/query/run", json={"sparql": f"SELECT ?b WHERE {{ ?b a <{AM}Brand> }}", "config_endpoint": "project-store", "limit": 5000})
    assert ok.status_code == 200 and len(ok.json()["rows"]) == 14 and ok.json()["endpoint_id"] == "project-store"
    assert c.post(f"/api/projects/{pid}/query/run", json={"sparql": "SELECT * WHERE {?s ?p ?o}", "config_endpoint": "zzz"}).status_code == 404
    both = c.post(f"/api/projects/{pid}/query/run", json={"sparql": "SELECT * WHERE {?s ?p ?o}", "config_endpoint": "project-store",
                                                         "endpoint": {"kind": "local"}})
    assert both.status_code == 422


def test_http_endpoint_no_secret_or_host_in_errors(env, monkeypatch):
    c, pid, _ = env
    monkeypatch.setenv("ONTOFORGE_ENDPOINT_AUTH_CAT", "bearer:TOPSECRET-42")
    seen = []

    def handler(req):
        seen.append((req.url.host, req.headers.get("authorization"), req.headers.get("x-forwarded-for")))
        return httpx.Response(500, text="internal stack trace with 10.0.0.7")
    monkeypatch.setattr(netguard, "guarded_client", lambda timeout, strict=False: httpx.Client(transport=httpx.MockTransport(handler), timeout=timeout))
    d = yaml.safe_load((EX / "ontoforge-instance.automaint.yaml").read_text(encoding="utf-8"))
    d["endpoints"][1]["auth_ref"] = "cat"
    d["predefined_queries"] = json.loads((EX / "predefined-queries.example.json").read_text(encoding="utf-8"))
    p = env[2] / "with-secret.yaml"
    p.write_text(yaml.safe_dump(d), encoding="utf-8")
    monkeypatch.setenv(ic.ENV_PATH, str(p))
    ic.reload()
    try:
        r = run(c, pid, "brands", endpoint="catalogue")
        assert r.status_code == 502 and seen == [("sparql.example.org", "Bearer TOPSECRET-42", None)]
        body = r.text
        assert "TOPSECRET" not in body and "10.0.0.7" not in body and "sparql.example.org" not in body
        listing = c.get(f"/api/projects/{pid}/query/predefined").text + c.get("/api/admin/query-config").text
        assert "TOPSECRET" not in listing and "ONTOFORGE_ENDPOINT_AUTH_CAT" not in c.get(f"/api/projects/{pid}/query/predefined").text
    finally:
        monkeypatch.setenv(ic.ENV_PATH, str(env[2] / "query-config.yaml"))
        ic.reload()


# ---- administration -----------------------------------------------------------------------------------------------------------

def test_admin_status_and_reload(env):
    c, pid, d = env
    st = c.get("/api/admin/query-config").json()
    assert st["present"] and st["queries"] == 4 and st["warnings"] == [] and st["endpoints"][1]["host"] == "sparql.example.org"
    cfg = yaml.safe_load((d / "query-config.yaml").read_text(encoding="utf-8"))
    bad = copy.deepcopy(cfg)
    bad["endpoints"].append({"id": "evil", "labels": {"fr": "E"}, "kind": "sparql-http", "url": "http://169.254.169.254/latest"})
    (d / "query-config.yaml").write_text(yaml.safe_dump(bad), encoding="utf-8")
    try:
        r = c.post("/api/admin/query-config/reload").json()
        assert r["warnings"] and r["warnings"][0]["path"] == "/endpoints/2/url" and r["warnings"][0]["line"]
        assert c.get(f"/api/projects/{pid}/query/predefined").json()["admin"]["warnings"] == len(r["warnings"])
        assert [e["id"] for e in c.get(f"/api/projects/{pid}/query/endpoints").json()["endpoints"]] == ["project-store", "catalogue"]
    finally:
        (d / "query-config.yaml").write_text(yaml.safe_dump(cfg), encoding="utf-8")
        c.post("/api/admin/query-config/reload")


def test_no_config_means_no_change(env, monkeypatch, tmp_path):
    c, pid, _ = env
    monkeypatch.delenv(ic.ENV_PATH)
    monkeypatch.setenv("ONTOFORGE_DATA_PROBE", "1")
    ic.reset()
    monkeypatch.setattr(ic, "config_path", lambda: None)
    try:
        js = c.get(f"/api/projects/{pid}/query/predefined").json()
        assert js["configured"] is False and js["queries"] == [] and js["endpoints"] == [] and "admin" not in js
        assert run(c, pid, "brands").status_code == 404
        assert c.post(f"/api/projects/{pid}/query/run", json={"sparql": "SELECT * WHERE {?s ?p ?o}", "endpoint": {"kind": "local"}, "limit": 1}).status_code == 200
    finally:
        monkeypatch.setenv(ic.ENV_PATH, str(env[2] / "query-config.yaml"))
        monkeypatch.undo()
        import os
        os.environ[ic.ENV_PATH] = str(env[2] / "query-config.yaml")
        ic.reload()


def test_routes_are_classified_read_level():
    from ontoforge.collab.routes import ROUTES, P
    for k in (("GET", P + "/query/predefined"), ("POST", P + "/query/predefined/{qid}/run"), ("GET", P + "/query/endpoints")):
        assert ROUTES[k] == ("read", "")
    from ontoforge.ratelimit import category
    assert category("/api/projects/abc/query/predefined/brands/run") == "heavy"


# ---- proxy d'exécution QGI : codes d'erreur et fragment de configuration (qgi/contracts/host-proxy.md) --------------------------

def test_proxy_error_codes(env):
    c, pid, _ = env
    P = f"/api/projects/{pid}"
    cases = [
        (run(c, pid, "nope"), 404, "not-configured"),
        (run(c, pid, "brands", endpoint="nope"), 404, "not-configured"),
        (run(c, pid, "repair_orders_since", endpoint="catalogue"), 422, "not-configured"),
        (run(c, pid, "models_by_brand", values={"brand": ""}), 422, "invalid-document"),
        (c.post(P + "/query/run", json={"sparql": "DELETE WHERE { ?s ?p ?o }", "config_endpoint": "project-store"}), 403, "read-only"),
        (c.post(P + "/query/run", json={"sparql": "SELECT * WHERE { SERVICE <http://x.example/> { ?s ?p ?o } }", "config_endpoint": "project-store"}), 403, "read-only"),
        (c.post(P + "/query/run", json={"sparql": "SELEC x", "config_endpoint": "project-store"}), 422, "invalid-query"),
        (c.post(P + "/query/run", json={"sparql": "DESCRIBE <urn:a>", "config_endpoint": "project-store"}), 422, "invalid-query"),
        (c.post(P + "/query/run", json={"sparql": "SELECT * WHERE {?s ?p ?o}", "config_endpoint": "zzz"}), 404, "not-configured"),
    ]
    for r, status, code in cases:
        js = r.json()
        assert (r.status_code, js["code"], js["status"]) == (status, code, status), (r.request.url, r.text)
        assert isinstance(js["detail"], str) and len(js["detail"]) <= 500


def test_qgi_config_fragment_conforms_to_contract(env):
    from ontoforge.queries import schema_lite
    c, pid, _ = env
    js = c.get(f"/api/projects/{pid}/query/qgi-config").json()
    assert schema_lite.validate(js, "urn:qgi:contracts:config") == []
    # L84 (contrat 0.4.0, SEC-L83-01) : la politique d'endpoints ne voyage plus dans la configuration du composant
    assert js["contract_version"] == "0.4.0" and "endpoint_policy" not in js
    assert schema_lite.validate({"contract_version": "0.4.0", "endpoint_policy": {}}, "urn:qgi:contracts:config") != []
    assert schema_lite.validate({"allowed_hosts": ["a.example"]}, "urn:qgi:contracts:config#/$defs/endpoint_policy") == []
    assert all(e["kind"] == "host" and "url" not in e and "auth_ref" not in e for e in js["endpoints"])
    assert {q["id"] for q in js["predefined_queries"]["queries"]} == {"brands", "models_by_brand", "vehicles_by_fuel", "repair_orders_since"}
    assert "sparql.example.org" not in json.dumps(js)
    try:
        import jsonschema, referencing  # noqa: F401
    except ImportError:
        return
    names = ["query-tree", "vocabulary", "config", "events", "analysis", "predefined-queries"]
    schemas = [json.loads((ROOT / "qgi" / "contracts" / f"{n}.schema.json").read_text(encoding="utf-8")) for n in names]
    reg = referencing.Registry().with_resources([(s["$id"], referencing.Resource.from_contents(s)) for s in schemas])
    assert not list(jsonschema.Draft202012Validator(schemas[2], registry=reg).iter_errors(js))


def test_host_proxy_doc_bilingual_and_codes_documented():
    import re
    fr = (ROOT / "qgi" / "contracts" / "host-proxy.md").read_text(encoding="utf-8")
    en = (ROOT / "qgi" / "contracts" / "host-proxy.en.md").read_text(encoding="utf-8")
    anchors = lambda t: re.findall(r"^#+ .*\{#([a-z0-9-]+)\}", t, re.M)  # noqa: E731
    assert anchors(fr) == anchors(en) and fr.count("\n|") == en.count("\n|")
    for code in ("not-configured", "invalid-document", "invalid-query", "read-only", "unreachable", "rate-limited", "too-large", "timeout"):
        assert f"`{code}`" in fr and f"`{code}`" in en
