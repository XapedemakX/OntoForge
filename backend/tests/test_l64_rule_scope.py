"""L64 lot C (SRC-06, D-L64-02) : portée d'une règle sur la fiche (CONTRACTS.md §22.x).

Deux axes choisis par une personne : nature (structurelle ou métier) et données nécessaires (le lot en mémoire suffit, ou il faut
le graphe déjà chargé, autres sources comprises). Suggestion déterministe d'après les clauses et les sources, jamais stockée ;
entrée dans la fiche, la complétude, l'export RuleCard, le Word / PDF, les instantanés et le .krk. Exemples neutres (automaint).
"""
from __future__ import annotations

import hashlib
import io
import json
import zipfile

from ontoforge.core.project import Project
from ontoforge.projects import store
from ontoforge.workshop import rulecard
from ontoforge.workshop.model import BusinessRule, RuleClause, RuleLogic, RuleScope, WorkshopState

from tests.test_l58_board import local, ws  # noqa: F401  (fixtures)
from tests.test_l58_rulecard import sheet
from tests.test_l59_exports import docx_text, pdf_text


def _rule(cond=None, ands=(), action=None, cs="", as_="", **kw) -> BusinessRule:
    return BusinessRule(id="r-1", text="x", created_at="t", updated_at="t", condition_source=cs, action_source=as_,
                        logic=RuleLogic(condition=cond, and_conditions=list(ands), action=action), **kw)


def C(entity, attribute, operator, value="", values=()):
    return RuleClause(entity=entity, attribute=attribute, operator=operator, value=value, values=list(values))


# ---- suggestion déterministe ---------------------------------------------------------------------------------------------------

def test_suggestion_nature_from_clauses():
    w = WorkshopState()
    s = rulecard.suggest_scope
    # ALORS seul, présence obligatoire : structurelle
    assert s(w, _rule(action=C("Véhicule", "plaque", "must_not_be_empty")))["nature"] == "structural"
    # SI présence ET ALORS liste fermée sur la même entité : structurelle
    r = _rule(cond=C("Véhicule", "plaque", "is_not_empty"), action=C("Véhicule", "energie", "must_be_in", values=["diesel", "électrique"]))
    assert s(w, r)["nature"] == "structural" and s(w, r)["reasons"][0]["code"] == "shape_only"
    # « devient » : inférence, donc métier
    r = _rule(cond=C("Véhicule", "km", "greater_than", "100000"), action=C("Véhicule", "etat", "becomes", "à réviser"))
    assert s(w, r)["nature"] == "business" and s(w, r)["reasons"][0]["code"] == "derives_value"
    # comparaison de valeur en condition : métier
    r = _rule(cond=C("Véhicule", "km", "greater_than", "100000"), action=C("Véhicule", "etat", "must_equal", "à réviser"))
    assert s(w, r)["reasons"][0]["code"] == "compares_values"
    # présence seulement mais deux entités : métier
    r = _rule(cond=C("Ordre de réparation", "vehicule", "is_not_empty"), action=C("Véhicule", "atelier", "must_not_be_empty"))
    assert s(w, r)["reasons"][0]["code"] == "several_entities"
    # logique incomplète : pas de suggestion ; une ligne ET SI inachevée est ignorée
    assert s(w, _rule(cond=C("Véhicule", "km", "greater_than", "1")))["nature"] is None
    r = _rule(action=C("Véhicule", "plaque", "must_not_be_empty"), ands=[C("Véhicule", "", "")])
    assert s(w, r)["nature"] == "structural"


def test_suggestion_context_from_sources():
    w = WorkshopState()
    a = C("Véhicule", "plaque", "must_not_be_empty")
    assert rulecard.suggest_scope(w, _rule(action=a))["context"] == "batch"
    assert rulecard.suggest_scope(w, _rule(action=a))["reasons"][1]["code"] == "sources_unknown"
    assert rulecard.suggest_scope(w, _rule(action=a, cs="Carnet d'entretien", as_=" carnet  D'ENTRETIEN"))["reasons"][1]["code"] == "one_source"
    r = _rule(action=a, cs="Carnet d'entretien", as_="Planning du parc")
    assert rulecard.suggest_scope(w, r)["context"] == "loaded_graph" and rulecard.suggest_scope(w, r)["reasons"][1]["code"] == "two_sources"
    # même source, plusieurs entités : le connecteur contrôle les liens après les Link
    r = _rule(cond=C("Ordre de réparation", "vehicule", "is_not_empty"), action=a, cs="GMAO", as_="GMAO")
    assert rulecard.suggest_scope(w, r)["reasons"][1]["code"] == "links_after_link"
    # déterministe : même fiche, même suggestion
    assert rulecard.suggest_scope(w, r) == rulecard.suggest_scope(w, r)


def test_matrix_lines_decide_the_source_system(ws):  # noqa: F811
    d1 = ws.post("/data-sources", {"concept": "Véhicule", "system": "GMAO", "pivot_id": "id_vehicule"}).json()
    d2 = ws.post("/data-sources", {"concept": "Ordre de réparation", "system": "gmao", "pivot_id": "id_or"}).json()
    d3 = ws.post("/data-sources", {"concept": "Tournée", "system": "Planification", "pivot_id": "id_t"}).json()
    r, _, _ = sheet(ws, condition_source_id=d1["id"], action_source_id=d2["id"])
    assert r.json()["scope_view"]["suggested"]["context"] == "batch"
    x = ws.put(f"/rules/{r.json()['id']}", {"action_source_id": d3["id"]}).json()
    assert x["scope_view"]["suggested"]["context"] == "loaded_graph"
    assert x["scope_view"]["runs_in"] == "post_load_query" and "À VÉRIFIER" in x["scope_view"]["runs_in_text"]


# ---- choix humain, API, complétude -----------------------------------------------------------------------------------------

def test_human_choice_wins_and_is_partial_update(ws):  # noqa: F811
    r, _, _ = sheet(ws)
    x = r.json()
    assert x["scope"] == {"nature": None, "context": None}
    assert x["completeness"]["status"] == "complete" and x["completeness"]["scope"] == "to_choose"   # pas comptée (D-L64-02)
    sv = x["scope_view"]
    assert sv["suggested"]["nature"] == "business" and sv["effective"]["from_suggestion"] == ["nature", "context"]
    assert all(r_["message"] for r_ in sv["suggested"]["reasons"])
    u = ws.put(f"/rules/{x['id']}", {"scope": {"nature": "structural"}}).json()
    assert u["scope"] == {"nature": "structural", "context": None} and u["completeness"]["scope"] == "partial"
    assert u["scope_view"]["effective"]["nature"] == "structural"   # le choix humain l'emporte sur la suggestion
    u = ws.put(f"/rules/{x['id']}", {"scope": {"context": "loaded_graph"}}).json()
    assert u["scope"] == {"nature": "structural", "context": "loaded_graph"} and u["completeness"]["scope"] == "chosen"
    assert u["scope_view"]["runs_in"] == "post_load_query" and u["scope_view"]["effective"]["from_suggestion"] == []
    u = ws.put(f"/rules/{x['id']}", {"scope": {"nature": None}}).json()
    assert u["scope"] == {"nature": None, "context": "loaded_graph"}
    assert ws.put(f"/rules/{x['id']}", {"scope": None}).json()["scope"] == {"nature": None, "context": None}
    # contrôle sans enregistrement : suggestion en direct
    v = ws.post(f"/rules/validate?rule_id={x['id']}", {"scope": {"context": "batch"}}).json()
    assert v["scope_view"]["context"] == "batch" and v["completeness"]["scope"] == "partial"
    assert ws.get().json()["rule_sheet"]["scope"] == {"nature": ["structural", "business"], "context": ["batch", "loaded_graph"]}


def test_scope_input_checks(ws):  # noqa: F811
    def code(scope):
        return sheet(ws, scope=scope)[0].json().get("code")

    assert code({"nature": "urgent"}) == "bad_value"
    assert code({"context": "elsewhere"}) == "bad_value"
    assert code({"nature": "business", "where": "x"}) == "unknown_field"
    assert code("business") == "bad_body"
    assert code({"nature": 1}) == "bad_value"


def test_old_rule_without_scope_loads(ws):  # noqa: F811
    old = {"id": "r-0000abcd", "text": "Un véhicule a une immatriculation.", "created_at": "2026-11-01T10:00:00+00:00",
           "updated_at": "2026-11-01T10:00:00+00:00"}
    x = BusinessRule.model_validate(old)
    assert x.scope == RuleScope()
    p = store.get(ws.pid)
    p.workshop.rules.append(x)
    store.save(p)
    r = next(r for r in ws.get().json()["rules"] if r["id"] == "r-0000abcd")
    assert r["scope_view"]["suggested"]["nature"] is None and r["scope_view"]["runs_in"] is None


# ---- sorties : RuleCard JSON, Word / PDF, instantané, .krk ------------------------------------------------------------------

def test_rulecard_json_and_exports(ws):  # noqa: F811
    r, _, _ = sheet(ws)
    rid = r.json()["id"]
    ws.put(f"/rules/{rid}", {"scope": {"nature": "business", "context": "loaded_graph"}})
    card = ws.c.get(ws.url(f"/rules/{rid}/rulecard")).json()
    assert card["scope"]["nature"] == "business" and card["scope"]["runs_in"] == "post_load_query"
    base = f"/api/projects/{ws.pid}/workshop/exports"
    txt = docx_text(ws.c.get(f"{base}/rules/{rid}", params={"format": "docx"}).content)
    assert "Portée de la règle" in txt and "il faut le graphe déjà chargé" in txt and "Exécution conseillée" in txt
    en = pdf_text(ws.c.get(f"{base}/rules/{rid}", params={"format": "pdf", "lang": "en"}).content)
    assert "Rule scope" in en
    rep = docx_text(ws.c.get(f"{base}/sessions/{ws.sid}/report", params={"format": "docx", "scope": "project"}).content)
    assert "Portée" in rep and "métier ; il faut le graphe déjà chargé" in rep
    # une valeur non choisie apparaît comme suggérée
    ws.put(f"/rules/{rid}", {"scope": {"context": None}})
    rep = docx_text(ws.c.get(f"{base}/sessions/{ws.sid}/report", params={"format": "docx", "scope": "project"}).content)
    assert "(suggéré, à confirmer)" in rep


def test_snapshot_keeps_the_scope(ws):  # noqa: F811
    r, _, _ = sheet(ws, scope={"nature": "structural", "context": "batch"})
    snap = ws.post(f"/sessions/{ws.sid}/snapshots", {"label": "Portée"}).json()
    sid = snap.get("id") or snap["snapshot"]["id"]
    full = ws.c.get(ws.url(f"/sessions/{ws.sid}/snapshots/{sid}")).json()
    rules = (full.get("content") or full)["rules"]
    assert rules[0]["scope"] == {"nature": "structural", "context": "batch"}


def _krk(project: dict) -> bytes:
    pj = json.dumps(project).encode()
    man = {"format": "krk", "format_version": 1, "ontoforge_version": "0.1.0", "created_at": "2026-12-06T00:00:00+00:00",
           "contents": [{"path": "project.json", "kind": "x", "sha256": hashlib.sha256(pj).hexdigest(), "size": len(pj)}]}
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("manifest.json", json.dumps(man))
        zf.writestr("project.json", pj)
    return buf.getvalue()


def test_krk_round_trip_and_bounds(ws):  # noqa: F811
    r, _, _ = sheet(ws, scope={"nature": "business", "context": "loaded_graph"})
    data = ws.c.get(f"/api/projects/{ws.pid}/export.krk").content
    out = ws.c.post("/api/projects/import-krk", files={"file": ("p.krk", data, "application/zip")})
    assert out.status_code == 201, out.text
    new = out.json()["project"]["id"] if "project" in out.json() else out.json()["id"]
    assert store.get(new).workshop.rules[0].scope == RuleScope(nature="business", context="loaded_graph")

    p = Project(id="h-1", name="H", created_at="2026-01-01T00:00:00+00:00", updated_at="2026-01-01T00:00:00+00:00",
                workshop=WorkshopState(rules=[_rule(action=C("V", "a", "must_not_be_empty"))])).model_dump(mode="json")
    imp = lambda b: ws.c.post("/api/projects/import-krk", files={"file": ("p.krk", b, "application/zip")})  # noqa: E731
    assert imp(_krk(p)).status_code == 201
    for bad in ({"nature": "everything"}, {"context": "x" * 5000}, {"nature": "business", "extra": "y"}, "business"):
        p["workshop"]["rules"][0]["scope"] = bad
        res = imp(_krk(p))
        assert res.status_code in (400, 422) and res.json().get("code") == "krk_invalid", (bad, res.text)
