"""L74 — fichier de configuration d'instance du requêtage : lecture YAML / JSON, validation stricte entrée par entrée (une entrée
invalide est ignorée avec un avertissement à chemin et ligne), aucune configuration = comportement d'avant, rechargement à chaud,
secrets jamais dans le fichier ni renvoyés, parité du validateur embarqué avec jsonschema, copie des schémas à jour."""
from __future__ import annotations

import copy
import json
import shutil
from pathlib import Path

import pytest
import yaml

from ontoforge.queries import instance_config as ic, schema_lite

ROOT = Path(__file__).resolve().parents[2]
EX = ROOT / "qgi" / "contracts" / "examples"
PRED = json.loads((EX / "predefined-queries.example.json").read_text(encoding="utf-8"))


def write(tmp: Path, doc, name="query-config.yaml", raw: str | None = None) -> Path:
    p = tmp / name
    p.write_text(raw if raw is not None else (json.dumps(doc) if name.endswith(".json") else yaml.safe_dump(doc, allow_unicode=True)),
                 encoding="utf-8")
    return p


def base(**kw) -> dict:
    d = {"contract_version": "0.2.0", "predefined_queries": copy.deepcopy(PRED),
         "endpoints": [{"id": "project-store", "labels": {"fr": "Projet"}, "kind": "host", "provider": "ontoforge"}],
         "default_endpoint": "project-store"}
    d.update(kw)
    return d


def paths(cfg) -> list[str]:
    return [n.path for n in cfg.notices]


# ---- présence / absence ------------------------------------------------------------------------------------------------------

def test_absent_file_means_empty_config(tmp_path, monkeypatch):
    monkeypatch.delenv(ic.ENV_PATH, raising=False)
    monkeypatch.setenv("ONTOFORGE_DATA", str(tmp_path))
    cfg = ic.load()
    assert not cfg.present and cfg.queries == () and cfg.endpoints == () and cfg.notices == ()


def test_default_location_in_data_dir(tmp_path, monkeypatch):
    monkeypatch.delenv(ic.ENV_PATH, raising=False)
    monkeypatch.setenv("ONTOFORGE_DATA", str(tmp_path))
    write(tmp_path, base())
    cfg = ic.load()
    assert cfg.present and len(cfg.queries) == 4 and cfg.notices == ()


def test_env_path_missing_file_is_a_warning_not_a_crash(tmp_path, monkeypatch):
    monkeypatch.setenv(ic.ENV_PATH, str(tmp_path / "nope.yaml"))
    cfg = ic.load()
    assert cfg.present and cfg.queries == () and "introuvable" in cfg.notices[0].message


def test_example_instance_file_loads_without_warning():
    cfg = ic.load(EX / "ontoforge-instance.automaint.yaml")
    assert cfg.notices == (), [n.public() for n in cfg.notices]
    assert {q["id"] for q in cfg.queries} == {"brands", "models_by_brand", "vehicles_by_fuel", "repair_orders_since"}
    assert [e.id for e in cfg.endpoints] == ["project-store", "catalogue"] and cfg.default_endpoint == "project-store"


def test_json_and_yaml_equivalent(tmp_path):
    a = ic.load(write(tmp_path, base(), "a.json"))
    b = ic.load(write(tmp_path, base(), "b.yaml"))
    assert a.queries == b.queries and a.endpoints == b.endpoints and a.notices == b.notices == ()


def test_implicit_project_store_endpoint(tmp_path):
    d = base()
    del d["endpoints"], d["default_endpoint"]
    cfg = ic.load(write(tmp_path, d))
    assert [e.id for e in cfg.endpoints] == ["project-store"] and cfg.endpoints[0].kind == "host" and cfg.default_endpoint == "project-store"


def test_predefined_file_reference_and_traversal_refused(tmp_path):
    shutil.copy(EX / "predefined-queries.example.json", tmp_path / "pq.json")
    cfg = ic.load(write(tmp_path, base(predefined_queries="pq.json")))
    assert len(cfg.queries) == 4 and cfg.notices == ()
    for bad in ("../pq.json", "/etc/passwd", "https://evil.example/q.json", "sub/../../pq.json", "pq.txt"):
        cfg = ic.load(write(tmp_path, base(predefined_queries=bad)))
        assert cfg.queries == () and paths(cfg) == ["/predefined_queries"], bad


# ---- entrées invalides ignorées, chemins et lignes ------------------------------------------------------------------------------

def test_invalid_entries_are_ignored_with_precise_paths(tmp_path):
    d = base()
    qs = d["predefined_queries"]["queries"]
    qs[1]["parameters"][0]["binds"] = ["/filters/9/value"]           # pointeur absent
    qs[2]["read_only"] = False                                        # écriture
    qs.append(copy.deepcopy(qs[0]))                                   # id en double
    qs.append({"id": "bad", "labels": {"fr": "B"}, "sparql": "SELECT ?s WHERE { ?s ?p ?o }",
               "parameters": [{"name": "nope", "type": "text", "labels": {"fr": "N"}}]})   # variable absente
    d["endpoints"].append({"id": "x", "labels": {"fr": "X"}, "kind": "sparql-http", "url": "https://ok.example.org/q",
                           "headers": {"Authorization": "Bearer abc"}})
    d["unknown_key"] = 1
    cfg = ic.load(write(tmp_path, d))
    assert {q["id"] for q in cfg.queries} == {"brands", "repair_orders_since"}
    p = paths(cfg)
    assert "/predefined_queries/queries/1/parameters/0/binds/0" in p
    assert "/predefined_queries/queries/2/read_only" in p
    assert "/predefined_queries/queries/4/id" in p
    assert "/predefined_queries/queries/5/parameters/0/name" in p
    assert "/endpoints/1/headers/Authorization" in p and "/unknown_key" in p
    assert all(n.line for n in cfg.notices), [n.public() for n in cfg.notices]
    assert [e.id for e in cfg.endpoints] == ["project-store"]


def test_line_numbers_point_into_yaml(tmp_path):
    raw = ("contract_version: '0.2.0'\nendpoints:\n  - id: Bad Id\n    labels: {fr: X}\n    kind: host\n"
           "predefined_queries:\n  contract_version: '0.2.0'\n  queries: []\n")
    cfg = ic.load(write(tmp_path, None, raw=raw))
    n = cfg.notices[0]
    assert n.path == "/endpoints/0/id" and n.line == 3 and "ignoré" in n.message


@pytest.mark.parametrize("raw,why", [
    ("a: &x [1]\nb: *x\n", "alias"),
    ("contract_version: [\n", "YAML invalide"),
    ("!!python/object/apply:os.system ['true']\n", "YAML invalide"),
    ("- 1\n- 2\n", "objet attendu"),
    ("\xff", None),
])
def test_unreadable_files_give_empty_config(tmp_path, raw, why):
    p = tmp_path / "query-config.yaml"
    p.write_bytes(raw.encode("latin-1") if raw == "\xff" else raw.encode("utf-8"))
    cfg = ic.load(p)
    assert cfg.present and cfg.queries == () and cfg.notices
    if why:
        assert why in cfg.notices[0].message


def test_oversized_file_refused(tmp_path):
    p = tmp_path / "query-config.yaml"
    p.write_text("# " + "x" * (ic.MAX_FILE_BYTES + 10), encoding="utf-8")
    assert "volumineux" in ic.load(p).notices[0].message


def test_yaml_dates_stay_strings(tmp_path):
    raw = yaml.safe_dump(base()).replace("default: '2025-01-01'", "default: 2025-01-01")
    assert "default: 2025-01-01" in raw
    cfg = ic.load(write(tmp_path, None, raw=raw))
    assert cfg.notices == () and cfg.query("repair_orders_since")["parameters"][0]["default"] == "2025-01-01"


def test_duplicate_keys_are_reported(tmp_path):
    cfg = ic.load(write(tmp_path, None, raw="contract_version: '0.2.0'\ndefault_endpoint: a\ndefault_endpoint: project-store\n"))
    assert any("double" in n.message and n.line == 3 for n in cfg.notices)


def test_endpoint_policy_rules(tmp_path):
    ep = {"id": "cat", "labels": {"fr": "C"}, "kind": "sparql-http", "url": "https://sparql.example.org/q"}
    cfg = ic.load(write(tmp_path, base(endpoints=[ep])))
    assert cfg.endpoints == () and "allowed_hosts" in cfg.notices[0].message
    cfg = ic.load(write(tmp_path, base(endpoints=[ep], endpoint_policy={"allowed_hosts": ["*.example.org"]})))
    assert [e.id for e in cfg.endpoints] == ["cat"] and cfg.default_endpoint == "cat"
    cfg = ic.load(write(tmp_path, base(endpoints=[ep], endpoint_policy={"allowed_hosts": ["sparql.example.org:8443"]})))
    assert cfg.endpoints == ()
    cfg = ic.load(write(tmp_path, base(endpoints=[ep], endpoint_policy={"deny_private_networks": False})))
    assert cfg.endpoints == () and any(n.path.startswith("/endpoint_policy") for n in cfg.notices)
    cfg = ic.load(write(tmp_path, base(endpoints=[{**ep, "kind": "host", "url": None, "provider": "other"}])))
    assert cfg.endpoints == ()


def test_queries_pinned_to_ignored_endpoint_are_ignored(tmp_path):
    d = base(endpoints=[{"id": "other", "labels": {"fr": "O"}, "kind": "host", "provider": "ontoforge"}], default_endpoint="other")
    cfg = ic.load(write(tmp_path, d))
    assert "repair_orders_since" not in {q["id"] for q in cfg.queries}
    assert any(n.path == "/predefined_queries/queries/3/endpoint" for n in cfg.notices)


def test_access_rules_validated(tmp_path):
    cfg = ic.load(write(tmp_path, base(predefined_access={"brands": {"roles": ["admin"]}, "ghost": {"projects": ["x"]},
                                                          "models_by_brand": {"projects": ["P1"], "roles": ["owner"]}})))
    assert cfg.access["brands"] == {"projects": [], "roles": []}            # règle invalide : masquée
    assert cfg.access["models_by_brand"] == {"projects": ["P1"], "roles": ["owner"]}
    assert {"/predefined_access/brands/roles", "/predefined_access/ghost"} <= set(paths(cfg))


# ---- secrets -------------------------------------------------------------------------------------------------------------------

def test_auth_ref_resolution_and_fail_closed(tmp_path, monkeypatch):
    ep = {"id": "cat", "labels": {"fr": "C"}, "kind": "sparql-http", "url": "https://sparql.example.org/q", "auth_ref": "cat-reader"}
    d = base(endpoints=[ep], endpoint_policy={"allowed_hosts": ["sparql.example.org"]})
    monkeypatch.delenv("ONTOFORGE_ENDPOINT_AUTH_CAT_READER", raising=False)
    cfg = ic.load(write(tmp_path, d))
    assert cfg.endpoints == () and "ONTOFORGE_ENDPOINT_AUTH_CAT_READER" in cfg.notices[0].message
    monkeypatch.setenv("ONTOFORGE_ENDPOINT_AUTH_CAT_READER", "bearer:tok-SECRET-123")
    cfg = ic.load(write(tmp_path, d))
    assert [e.id for e in cfg.endpoints] == ["cat"]
    dump = json.dumps(cfg.admin("fr")) + json.dumps([e.public("fr") for e in cfg.endpoints])
    assert "tok-SECRET-123" not in dump and json.loads(json.dumps(cfg.admin("fr")))["endpoints"][0]["auth_resolved"] is True
    assert "sparql.example.org/q" not in json.dumps([e.public("fr") for e in cfg.endpoints])
    f = tmp_path / "secret.txt"
    f.write_text("basic:user:pa:ss\n")
    monkeypatch.delenv("ONTOFORGE_ENDPOINT_AUTH_CAT_READER")
    monkeypatch.setenv("ONTOFORGE_ENDPOINT_AUTH_CAT_READER_FILE", str(f))
    assert ic.resolve_auth("cat-reader") == ("basic", ("user", "pa:ss"))
    for bad in ("token-without-kind", "bearer:", "basic:nouser", "bearer:a\nb"):
        monkeypatch.setenv("ONTOFORGE_ENDPOINT_AUTH_X", bad)
        assert ic.resolve_auth("x") is None, bad


def test_secret_values_never_accepted_in_file(tmp_path):
    ep = {"id": "cat", "labels": {"fr": "C"}, "kind": "sparql-http", "url": "https://sparql.example.org/q"}
    for extra in ({"password": "x"}, {"secret": "x"}, {"headers": {"X-Api-Key": "k"}}, {"url": "https://u:p@sparql.example.org/q"}):
        cfg = ic.load(write(tmp_path, base(endpoints=[{**ep, **extra}], endpoint_policy={"allowed_hosts": ["sparql.example.org"]})))
        assert cfg.endpoints == (), extra


# ---- rechargement à chaud -----------------------------------------------------------------------------------------------------

def test_hot_reload(tmp_path, monkeypatch):
    p = write(tmp_path, base())
    monkeypatch.setenv(ic.ENV_PATH, str(p))
    assert len(ic.reload().queries) == 4
    d = base()
    d["predefined_queries"]["queries"] = d["predefined_queries"]["queries"][:1]
    write(tmp_path, d)
    assert len(ic.current().queries) == 4            # pas relu tant qu'on ne recharge pas
    assert len(ic.reload().queries) == 1 and len(ic.current().queries) == 1
    p.write_text("{ broken", encoding="utf-8")
    cfg = ic.reload()
    assert cfg.queries == () and cfg.notices                     # jamais de plantage
    monkeypatch.delenv(ic.ENV_PATH)
    ic.reset()


def test_labels_pick():
    assert ic.pick({"fr": "Bonjour", "en": "Hello"}, "en") == "Hello"
    assert ic.pick({"fr": "Bonjour", "en": "Hello"}, "en-GB") == "Hello"
    assert ic.pick({"de": "Hallo"}, "en") == "Hallo"
    assert ic.pick({"en": "Hello"}, "fr") == "Hello"


# ---- validateur embarqué : schémas copiés et parité avec jsonschema -------------------------------------------------------------

@pytest.mark.parametrize("name", schema_lite.NAMES)
def test_packaged_schemas_identical_to_contracts(name):
    assert (schema_lite.SCHEMA_DIR / f"{name}.schema.json").read_bytes() == (ROOT / "qgi" / "contracts" / f"{name}.schema.json").read_bytes()


def _jsonschema_verdict(doc, ref):
    js = pytest.importorskip("jsonschema")
    referencing = pytest.importorskip("referencing")
    schemas = [json.loads((ROOT / "qgi" / "contracts" / f"{n}.schema.json").read_text(encoding="utf-8")) for n in schema_lite.NAMES]
    reg = referencing.Registry().with_resources([(s["$id"], referencing.Resource.from_contents(s)) for s in schemas])
    v = js.Draft202012Validator({"$ref": ref}, registry=reg)
    return not list(v.iter_errors(doc))


def _cases():
    q = PRED["queries"]
    ep = {"id": "e", "labels": {"fr": "E"}, "kind": "sparql-http", "url": "https://sparql.example.org/q"}
    P, E = "urn:qgi:contracts:predefined-queries#/$defs/query", "urn:qgi:contracts:config#/$defs/endpoint"
    cases = [(x, P) for x in q]
    cases += [({**q[0], "tree": {**q[0]["tree"], "zzz": 1}}, P), ({**q[3], "tree": q[0]["tree"]}, P), ({**q[0], "id": "A"}, P),
              ({**q[0], "labels": {}}, P), ({**q[0], "read_only": False}, P), ({**q[1], "parameters": [{**q[1]["parameters"][0], "type": "choice"}]}, P),
              ({**q[3], "parameters": [{**q[3]["parameters"][0], "default": "demain"}]}, P), ({**q[0], "order": -1}, P),
              ({**q[0], "tags": ["a", "a"]}, P), ({**q[0], "tree": {**q[0]["tree"], "limit": 0}}, P), (3, P), ({"id": "x"}, P)]
    cases += [(ep, E), ({**ep, "kind": "host"}, E), ({**ep, "url": "http://10.1.2.3/"}, E), ({**ep, "headers": {"cookie": "a"}}, E),
              ({**ep, "headers": {"Accept": "x\ny"}}, E), ({**ep, "timeout_s": 0.1}, E), ({**ep, "max_rows": 1.0}, E), ({**ep, "max_rows": True}, E),
              ({"id": "h", "labels": {"fr": "H"}, "kind": "host", "provider": "ontoforge"}, E), ({**ep, "auth_ref": "a b"}, E)]
    return cases


@pytest.mark.parametrize("i", range(len(_cases())))
def test_schema_lite_parity_with_jsonschema(i):
    doc, ref = _cases()[i]
    assert (schema_lite.validate(doc, ref) == []) == _jsonschema_verdict(doc, ref)


def test_schema_lite_refuses_unknown_keywords():
    with pytest.raises(schema_lite.SchemaLiteError):
        schema_lite._audit({"type": "object", "patternProperties": {}}, "t")
