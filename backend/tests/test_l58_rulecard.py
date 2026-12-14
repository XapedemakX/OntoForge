"""L58 : fiche de règle Data Therapy (Rule Capture Sheet générique, CONTRACTS.md §22.1).

Fiche structurée rétrocompatible (une règle en texte libre de L56 devient une fiche incomplète), complétude calculée,
« Data Gap », niveaux de classification configurables par projet. Exemples neutres (automaint).
"""
from __future__ import annotations

from ontoforge.projects import store
from ontoforge.workshop.model import BusinessRule

from tests.test_l58_board import local, ws  # noqa: F401  (fixtures)


def term(s, name, definition=""):
    """Terme du glossaire, créé au premier appel puis réutilisé."""
    found = next((t for t in s.get().json()["glossary"] if t["term"] == name), None)
    return found or s.post("/glossary", {"term": name, "definition": definition}).json()


def sheet(s, **over):
    """Fiche complète, exemple neutre (atelier de maintenance d'un parc de véhicules)."""
    v = term(s, "Véhicule", "Engin du parc suivi en maintenance")
    o = term(s, "Ordre de réparation", "Demande d'intervention sur un véhicule")
    body = {
        "domain": "Maintenance du parc", "business_analyst": "Lina", "domain_expert": "Marc",
        "abstract": "Un véhicule dont la révision est dépassée ne doit pas sortir : risque de panne en tournée.",
        "text": "Un véhicule en retard de révision est immobilisé jusqu'à la révision.",
        "logic": {"condition": {"entity": "Véhicule", "attribute": "date_prochaine_revision", "operator": "less_than", "value": "aujourd'hui",
                                "term_id": v["id"]},
                  "and_conditions": [{"entity": "Ordre de réparation", "attribute": "statut", "operator": "not_equals", "value": "clos",
                                      "term_id": o["id"]}],
                  "action": {"entity": "Véhicule", "attribute": "disponibilite", "operator": "becomes", "value": "immobilisé"}},
        "because": "La révision à temps évite les pannes en tournée.",
        "condition_source": "Carnet d'entretien", "action_source": "Planning du parc",
        "impact": "Panne en tournée, coût de dépannage", "severity": "medium", "classification": "internal",
        "remarks": "À revoir avec le chef d'atelier.", "related_terms": [v["id"], o["id"]],
    }
    body.update(over)
    return s.post("/rules", body, ok=False), v, o


def test_legacy_rule_loads_as_incomplete_sheet(ws):  # noqa: F811
    old = {"id": "r-0000abcd", "text": "Un véhicule a une immatriculation.", "category": "mandatory", "created_at": "2026-11-01T10:00:00+00:00",
           "updated_at": "2026-11-01T10:00:00+00:00"}
    x = BusinessRule.model_validate(old)
    assert x.code == "" and x.logic.condition is None and x.severity is None
    p = store.get(ws.pid)
    p.workshop.rules.append(x)
    store.save(p)
    r = next(r for r in ws.get().json()["rules"] if r["id"] == "r-0000abcd")
    assert r["completeness"]["status"] == "incomplete" and "text" not in r["completeness"]["missing"]
    assert "logic.condition" in r["completeness"]["missing"] and r["data_gap"] is True
    # le texte libre L56 reste l'énoncé « pour un nouveau venu » ; ajouter les champs n'efface rien
    u = ws.put("/rules/r-0000abcd", {"severity": "low"}).json()
    assert u["text"] == old["text"] and u["category"] == "mandatory" and u["severity"] == "low"


def test_plain_rule_creation_still_works_and_gets_a_code(ws):  # noqa: F811
    a = ws.post("/rules", {"text": "Un véhicule a une immatriculation."}).json()
    b = ws.post("/rules", {"text": "Un ordre de réparation vise un véhicule."}).json()
    assert (a["code"], b["code"]) == ("BR-001", "BR-002")
    assert a["completeness"]["status"] == "incomplete" and a["completeness"]["total"] == 14
    assert ws.post("/rules", {}, ok=False).json()["code"] == "required"


def test_full_sheet_is_complete(ws):  # noqa: F811
    r, v, o = sheet(ws)
    assert r.status_code == 201, r.text
    x = r.json()
    assert x["completeness"] == {"status": "complete", "missing": [], "filled": 15, "total": 15, "scope": "to_choose"} and x["data_gap"] is False
    assert x["logic"]["condition"]["term_id"] == v["id"] and x["logic"]["action"]["operator"] == "becomes"
    assert x["related_terms"] == [v["id"], o["id"]]
    # mise à jour partielle de la logique : seul l'emplacement donné change
    u = ws.put(f"/rules/{x['id']}", {"logic": {"and_conditions": []}}).json()
    assert u["logic"]["and_conditions"] == [] and u["logic"]["condition"]["entity"] == "Véhicule"
    u = ws.put(f"/rules/{x['id']}", {"logic": {"action": {"entity": "Véhicule", "attribute": "disponibilite", "operator": "becomes"}}}).json()
    assert u["completeness"]["missing"] == ["logic.action"]
    u = ws.put(f"/rules/{x['id']}", {"logic": {"action": {"entity": "Véhicule", "attribute": "plaque", "operator": "must_not_be_empty"}}}).json()
    assert u["completeness"]["status"] == "complete"
    u = ws.put(f"/rules/{x['id']}", {"logic": {"and_conditions": [{"entity": "Véhicule", "operator": "in"}]}}).json()
    assert u["completeness"]["missing"] == ["logic.and_conditions[0]"]


def test_sheet_input_checks(ws):  # noqa: F811
    def code(**over):
        return sheet(ws, **over)[0].json().get("code")

    assert code(severity="urgent") == "bad_value"
    assert code(classification="secret-defense") == "bad_value"
    assert code(logic={"condition": {"entity": "Véhicule", "attribute": "x", "operator": "becomes", "value": "1"}}) == "bad_value"   # action seulement
    assert code(logic={"action": {"entity": "Véhicule", "attribute": "x", "operator": "equals"}}) == "bad_value"   # condition seulement
    assert code(logic={"condition": {"entity": "V", "colour": "x"}}) == "unknown_field"
    assert code(logic={"and_conditions": [{"entity": "V"}] * 6}) == "too_many"
    assert code(business_analyst="lina@example.org") == "bad_first_name"
    assert code(domain_expert="Krakie") == "bad_first_name"
    assert code(related_terms=["t-ffffffff"]) == "term_not_found"
    assert code(condition_source_id="d-ffffffff") == "data_source_not_found"
    assert code(code="BR 01") == "bad_rule_code"
    assert code(abstract="x" * 1001) == "too_long"
    assert code(remarks="a‮b") == "bad_chars"
    assert code(logic={"condition": {"entity": "V", "attribute": "a", "operator": "in", "values": ["x"] * 51}}) == "too_many"
    ok = ws.post("/rules", {"text": "Règle A", "code": "QA-7"}).json()
    assert ws.post("/rules", {"text": "Règle B", "code": "qa-7"}, ok=False).json()["code"] == "duplicate_rule_code"
    assert ws.put(f"/rules/{ok['id']}", {"code": "QA-7"}).status_code == 200   # la même fiche garde son identifiant


def test_classification_levels_default_and_project_setting(ws):  # noqa: F811
    s = ws.get().json()["settings"]
    assert [x["id"] for x in s["classification_levels"]] == ["public", "internal", "confidential", "restricted"]


def test_data_gap(ws):  # noqa: F811
    r, _, _ = sheet(ws, condition_source="")
    x = r.json()
    assert x["data_gap"] is True and "condition_source" in x["completeness"]["missing"]


def test_deleting_a_term_leaves_no_dangling_reference(ws):  # noqa: F811
    r, v, o = sheet(ws)
    x = r.json()
    assert ws.delete(f"/glossary/{v['id']}").status_code == 200
    y = next(r for r in ws.get().json()["rules"] if r["id"] == x["id"])
    assert y["related_terms"] == [o["id"]] and y["logic"]["condition"]["term_id"] is None


def test_sheet_survives_a_reload(ws):  # noqa: F811
    r, _, _ = sheet(ws)
    p = store.get(ws.pid)
    assert p.workshop.rules[0].logic.action.value == "immobilisé" and p.workshop.rules[0].severity == "medium"


# ---- étape 2 : API (contrôle sans enregistrement, rattachement, réglages, contributions, événements, droits) -------------

def test_validate_without_saving(ws):  # noqa: F811
    before = len(ws.get().json()["rules"])
    r = ws.c.post(ws.url("/rules/validate"), json={"text": "Un véhicule a une plaque.", "severity": "low"})   # sans la main
    assert r.status_code == 200, r.text
    assert r.json()["completeness"]["status"] == "incomplete" and "domain" in r.json()["completeness"]["missing"]
    assert len(ws.get().json()["rules"]) == before
    assert ws.c.post(ws.url("/rules/validate"), json={"severity": "fatal"}).json()["code"] == "bad_value"
    x = sheet(ws)[0].json()
    r = ws.c.post(ws.url(f"/rules/validate?rule_id={x['id']}"), json={"impact": ""}).json()
    assert r["completeness"]["missing"] == ["impact"]
    assert next(y for y in ws.get().json()["rules"] if y["id"] == x["id"])["impact"]   # rien d'enregistré


def test_link_and_unlink_terms(ws):  # noqa: F811
    x = ws.post("/rules", {"text": "Un véhicule a une plaque."}).json()
    v = term(ws, "Véhicule")
    assert ws.post(f"/rules/{x['id']}/terms", {"term_id": v["id"]}).json()["related_terms"] == [v["id"]]
    assert ws.post(f"/rules/{x['id']}/terms", {"term_id": v["id"]}).json()["related_terms"] == [v["id"]]   # sans doublon
    assert ws.post(f"/rules/{x['id']}/terms", {"term_id": "t-00000000"}, ok=False).status_code == 404
    assert ws.delete(f"/rules/{x['id']}/terms/{v['id']}").json()["related_terms"] == []
    assert ws.c.post(ws.url(f"/rules/{x['id']}/terms"), json={"term_id": v["id"]}).status_code == 409   # sans la main


def test_classification_levels_setting(ws):  # noqa: F811
    levels = [{"id": "open", "label": "Ouvert"}, {"id": "internal", "label": ""}, {"id": "sensitive", "label": "Sensible"}]
    out = ws.put("/settings", {"classification_levels": levels}).json()
    assert [x["id"] for x in out["classification_levels"]] == ["open", "internal", "sensitive"]
    meta = ws.get().json()["rule_sheet"]
    assert [x["label"] for x in meta["classification_levels"]] == ["Ouvert", "Interne", "Sensible"]
    assert "becomes" in meta["operators"]["action"] and "equals" in meta["operators"]["condition"]
    x = ws.post("/rules", {"text": "Règle", "classification": "sensitive"}).json()
    assert ws.put("/settings", {"classification_levels": levels[:2]}).json()["code"] == "classification_in_use"
    ws.put(f"/rules/{x['id']}", {"classification": None})
    assert ws.put("/settings", {"classification_levels": levels[:2]}).status_code == 200
    for bad, code in (([], "bad_type"), ([{"id": "Top Secret"}], "bad_level_id"), ([{"id": "a"}, {"id": "a"}], "duplicate_level"),
                      ([{"id": f"l{i}"} for i in range(13)], "too_many")):
        assert ws.put("/settings", {"classification_levels": bad}).json()["code"] == code


def test_participant_proposes_a_rule(ws):  # noqa: F811
    r = ws.c.post(ws.url("/inbox"), json={"kind": "rule", "text": "Un véhicule sans révision ne sort pas.", "detail": "Risque de panne"})
    assert r.status_code == 201, r.text
    c = r.json()
    out = ws.post(f"/inbox/{c['id']}/accept", {}).json()
    x = out["created"]
    assert x["text"] == "Un véhicule sans révision ne sort pas." and x["abstract"] == "Risque de panne"
    assert x["completeness"]["status"] == "incomplete" and x["code"].startswith("BR-")


def test_rule_events_are_typed(ws):  # noqa: F811
    from ontoforge.workshop import events
    x = sheet(ws)[0].json()
    evs = [e for e in events.poll(ws.pid, f"{events.EPOCH}-0")["events"] if e["type"] == "rule.added"]
    d = evs[-1]["data"]
    assert d == {"id": x["id"], "code": x["code"], "text": x["text"], "severity": "medium", "completeness": "complete", "data_gap": False}


# ---- étape 3 : export RuleCard JSON et brouillon SHACL / SPARQL « à relire » ---------------------------------------------

def _parse(draft):
    import rdflib
    from rdflib.plugins.sparql import prepareQuery
    g = rdflib.Graph().parse(data=draft["shacl"], format="turtle")
    sh = rdflib.Namespace("http://www.w3.org/ns/shacl#")
    qs = [str(o) for p in (sh.select, sh.construct) for o in g.objects(None, p)]
    assert len(qs) == 1
    prepareQuery(qs[0])
    prepareQuery(draft["sparql"])
    return g, qs[0]


def test_rulecard_export_one_and_all(ws):  # noqa: F811
    x = sheet(ws)[0].json()
    ws.post("/rules", {"text": "Règle en texte libre."})
    c = ws.c.get(ws.url(f"/rules/{x['id']}/rulecard")).json()
    assert c["format"] == "ontoforge.rulecard" and c["version"] == 1 and c["rule_id"] == "BR-001"
    assert c["logic"]["if"]["expression"] == "Véhicule.date_prochaine_revision less_than aujourd'hui"
    assert c["logic"]["then"]["value"] == "immobilisé" and c["logic"]["if"]["term"]["term"] == "Véhicule"
    assert c["classification"] == {"id": "internal", "label": "Interne"} and c["data_mapping"]["condition_source"]["text"] == "Carnet d'entretien"
    assert "created_by" not in c and c["completeness"]["status"] == "complete"
    allc = ws.c.get(ws.url("/rules/rulecards")).json()
    assert allc["count"] == 2 and allc["complete"] == 1 and [k["rule_id"] for k in allc["cards"]] == ["BR-001", "BR-002"]
    assert ws.c.get(ws.url("/rules/r-00000000/rulecard")).status_code == 404


def test_draft_inference_is_valid_and_marked_to_review(ws):  # noqa: F811
    x = sheet(ws)[0].json()
    before = store.get(ws.pid).model_dump()
    d = ws.c.get(ws.url(f"/rules/{x['id']}/draft")).json()
    assert d["status"] == "to_review" and d["applied"] is False and d["kind"] == "inference"
    assert d["shacl"].startswith("# BROUILLON À RELIRE") and d["sparql"].startswith("# BROUILLON À RELIRE")
    g, q = _parse(d)
    assert "CONSTRUCT" in q and '"immobilisé"' in q
    assert {w["code"] for w in d["warnings"]} >= {"entity_guessed", "attribute_guessed", "path_guessed"}
    assert store.get(ws.pid).model_dump() == before   # jamais appliqué au modèle


def test_draft_constraint_uses_model_names_and_severity(ws):  # noqa: F811
    r, v, o = sheet(ws, severity="critical", logic={
        "condition": {"entity": "Véhicule", "attribute": "kilometrage", "operator": "greater_than", "value": "15000"},
        "action": {"entity": "Véhicule", "attribute": "plaque", "operator": "must_be_in", "values": ['AB "1"', "CD\\2"]}})
    x = r.json()
    ws.post(f"/glossary/{v['id']}/promote", {"kind": "class"})
    d = ws.c.get(ws.url(f"/rules/{x['id']}/draft")).json()
    g, q = _parse(d)
    assert d["kind"] == "constraint" and "sh:severity sh:Violation" in d["shacl"] and "NOT IN" in q
    cls = store.get(ws.pid).workshop.glossary[0].promoted.iri
    assert {"kind": "entity", "text": "Véhicule", "iri": cls, "in_model": True} in d["resolved"]
    assert "path_guessed" not in {w["code"] for w in d["warnings"]}   # même entité dans le SI et l'ALORS


def test_every_operator_gives_a_parsable_draft(ws):  # noqa: F811
    from ontoforge.workshop.model import ACTION_OPERATORS, CONDITION_OPERATORS, LIST_OPERATORS, NO_VALUE_OPERATORS
    x = sheet(ws)[0].json()

    def clause(op, attr="niveau"):
        c = {"entity": "Pièce détachée", "attribute": attr, "operator": op}
        if op in LIST_OPERATORS:
            c["values"] = ["a", "b"]
        elif op not in NO_VALUE_OPERATORS:
            c["value"] = "12" if "than" in op or "or_" in op else "x"
        return c

    for cop in CONDITION_OPERATORS:
        for aop in ACTION_OPERATORS:
            ws.put(f"/rules/{x['id']}", {"logic": {"condition": clause(cop), "and_conditions": [clause("is_empty", "lot")],
                                                    "action": clause(aop, "état")}})
            _parse(ws.c.get(ws.url(f"/rules/{x['id']}/draft")).json())


def test_draft_refused_while_logic_incomplete(ws):  # noqa: F811
    x = ws.post("/rules", {"text": "Règle en texte libre."}).json()
    r = ws.c.get(ws.url(f"/rules/{x['id']}/draft"))
    assert r.status_code == 409 and r.json()["code"] == "rule_logic_incomplete" and r.json()["missing"] == ["logic.condition", "logic.action"]
    full = sheet(ws)[0].json()
    d = ws.c.get(ws.url("/rules/drafts")).json()
    assert [y["internal_id"] for y in d["drafts"]] == [full["id"]] and d["skipped"][0]["id"] == x["id"] and d["applied"] is False


# ---- étape 4 : matrice des sources, passeport ou tampon, rôles des participants, désaccords, signaux ----------------------

def test_source_matrix_and_data_gap(ws):  # noqa: F811
    v = term(ws, "Véhicule", "Engin du parc")
    ws.put(f"/glossary/{v['id']}", {"granularity": {"lifecycle": True}})
    d = ws.post("/data-sources", {"term_id": v["id"], "system": "Gestion de parc", "owner": "Marc", "classification": "internal"}).json()
    assert d["concept"] == "Véhicule" and d["gaps"] == ["pivot_id"]
    r, _, _ = sheet(ws, condition_source="", condition_source_id=d["id"])
    assert r.json()["data_gap"] is True   # ligne liée sans identifiant pivot
    ws.put(f"/data-sources/{d['id']}", {"pivot_id": "Immatriculation"})
    x = next(y for y in ws.get().json()["rules"] if y["id"] == r.json()["id"])
    assert x["data_gap"] is False and x["completeness"]["status"] == "complete"
    m = ws.c.get(ws.url("/data-sources/matrix")).json()
    row = next(y for y in m["rows"] if y["term_id"] == v["id"])
    assert row["covered"] and not row["missing_pivot"] and m["data_gaps"] == []
    for bad, code in (({"concept": ""}, "required"), ({"concept": "A", "owner": "a@b.c"}, "bad_first_name"),
                      ({"concept": "A", "classification": "x"}, "bad_value"), ({"concept": "A", "term_id": "t-00000000"}, "term_not_found")):
        assert ws.post("/data-sources", bad, ok=False).json()["code"] == code
    assert ws.delete(f"/data-sources/{d['id']}").status_code == 200
    x = next(y for y in ws.get().json()["rules"] if y["id"] == r.json()["id"])
    assert x["condition_source_id"] is None and x["data_gap"] is True


def test_passport_or_stamp(ws):  # noqa: F811
    ws.put(f"/sessions/{ws.sid}", {"lifecycle_enabled": True})   # D-L60-06 : questions visibles option allumée seulement
    v = term(ws, "Véhicule")
    k = term(ws, "Kilométrage")
    t = ws.put(f"/glossary/{v['id']}", {"granularity": {"lifecycle": True, "independent_links": True}}).json()
    assert t["granularity_suggestion"] == "concept"
    t = ws.put(f"/glossary/{k['id']}", {"granularity": {"lifecycle": False}}).json()
    assert t["granularity_suggestion"] == "attribute" and t["granularity"]["decision"] is None
    t = ws.put(f"/glossary/{k['id']}", {"granularity": {"decision": "attribute", "attribute_of": v["id"]}}).json()
    assert t["granularity"] == {"lifecycle": False, "independent_links": None, "decision": "attribute", "attribute_of": v["id"]}
    assert ws.put(f"/glossary/{k['id']}", {"granularity": {"attribute_of": k["id"]}}).json()["code"] == "bad_value"
    assert ws.put(f"/glossary/{k['id']}", {"granularity": {"lifecycle": "oui"}}).json()["code"] == "bad_type"
    ws.delete(f"/glossary/{v['id']}")
    assert next(x for x in ws.get().json()["glossary"] if x["id"] == k["id"])["granularity"]["attribute_of"] is None
    fw = ws.get().json()["framework"]
    assert [q["id"] for q in fw["granularity_questions"]] == ["lifecycle", "independent_links"]


def test_participant_roles_and_group_size_alert(ws):  # noqa: F811
    people = [{"first_name": n, "framework_role": r} for n, r in
              (("Lina", "facilitator"), ("Marc", "domain_expert"), ("Sami", "data_owner"), ("Noé", "neophyte"))]
    s = ws.put(f"/sessions/{ws.sid}", {"participants": people}).json()
    pc = s["participants_check"]
    assert pc["count"] == 4 and not pc["over"] and pc["missing"] == ["domain_expert"] and pc["roles"]["neophyte"] == 1
    s = ws.put(f"/sessions/{ws.sid}", {"participants": people + [{"first_name": n} for n in ("Ana", "Bob", "Eve")]}).json()
    assert s["participants_check"]["over"] and s["participants_check"]["unassigned"] == 3
    assert ws.put(f"/sessions/{ws.sid}", {"participants": [{"first_name": "Zoé", "framework_role": "boss"}]}).json()["code"] == "bad_value"


def test_disagreement_three_outcomes(ws):  # noqa: F811
    a = term(ws, "Ordre de réparation", "Demande d'intervention")
    b = term(ws, "Bon de travaux", "Document d'atelier")
    # deux choses
    r = ws.post(f"/glossary/{a['id']}/disagreement", {"kind": "two_words", "other_term_id": b["id"], "outcome": "keep_both"}).json()
    assert r["term"]["not_confused_with"] == "Bon de travaux" and r["other"]["not_confused_with"] == "Ordre de réparation"
    # ne pas trancher : point ouvert avec responsable, échéance et termes
    r = ws.post(f"/glossary/{a['id']}/disagreement", {"kind": "two_words", "other_term_id": b["id"], "outcome": "open_point",
                                                      "owner": "Marc", "due": "2026-12-20"}).json()
    op = r["open_point"]
    assert op["owner"] == "Marc" and op["due"] == "2026-12-20" and op["related_terms"] == [a["id"], b["id"]] and "Bon de travaux" in op["text"]
    # un seul sens : fusion, l'autre mot devient synonyme, les références suivent
    x = ws.post("/rules", {"text": "Règle", "related_terms": [b["id"]]}).json()
    r = ws.post(f"/glossary/{a['id']}/disagreement", {"kind": "two_words", "other_term_id": b["id"], "outcome": "merge"}).json()
    assert r["deleted"] == b["id"] and "Bon de travaux" in r["term"]["synonyms"]
    w = ws.get().json()
    assert b["id"] not in {t["id"] for t in w["glossary"]}
    assert next(y for y in w["rules"] if y["id"] == x["id"])["related_terms"] == [a["id"]]
    assert next(o for o in w["open_points"] if o["id"] == op["id"])["related_terms"] == [a["id"]]
    # même mot, deux définitions : deux choses, ou un seul sens
    c = term(ws, "Clôture", "Fin des travaux")
    r = ws.post(f"/glossary/{c['id']}/disagreement", {"kind": "same_word", "outcome": "keep_both", "term": "Clôture comptable",
                                                      "definition": "Facture réglée"}).json()
    assert r["created"]["term"] == "Clôture comptable" and r["created"]["not_confused_with"] == "Clôture"
    r = ws.post(f"/glossary/{c['id']}/disagreement", {"kind": "same_word", "outcome": "merge", "definition": "Fin des travaux validée"}).json()
    assert r["term"]["definition"] == "Fin des travaux validée"
    assert ws.post(f"/glossary/{c['id']}/disagreement", {"kind": "same_word", "outcome": "merge"}, ok=False).json()["code"] == "required"
    assert ws.post(f"/glossary/{c['id']}/disagreement", {"kind": "two_words", "other_term_id": c["id"], "outcome": "merge"},
                   ok=False).json()["code"] == "bad_value"


def test_merge_refused_when_other_is_promoted(ws):  # noqa: F811
    a, b = term(ws, "Véhicule"), term(ws, "Engin")
    ws.post(f"/glossary/{b['id']}/promote", {"kind": "class"})
    r = ws.post(f"/glossary/{a['id']}/disagreement", {"kind": "two_words", "other_term_id": b["id"], "outcome": "merge"}, ok=False)
    assert r.status_code == 409 and r.json()["code"] == "merge_promoted"


def test_krakie_missing_pivot_and_everything_critical(ws):  # noqa: F811
    for i in range(3):
        ws.post("/rules", {"text": f"Règle {i}", "severity": "critical"})
    codes = [f["code"] for f in ws.post("/krakie/opinion", {"session_id": ws.sid, "propose": False}).json()["findings"]]
    assert "everything_critical" in codes and "missing_pivot" in codes
