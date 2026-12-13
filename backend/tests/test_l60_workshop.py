"""L60 : atelier souple (D-L60-01 à 05, D-L58-05). Contrat : journal/L60/contrat.md, CONTRACTS.md §22.3.

Cycle de vie optionnel par séance (frise, entité fantôme, astuce « passeport »), déroulé souple (agenda, modèles, phases
personnalisées, « phase n sur N », migration), pause / clôture / réouverture et instantanés (droits, lecture seule, limites,
événements, compte rendu, .krk), activation de l'IA par le propriétaire (tests/test_l59_secu_wall.py), marqueur ≠.
"""
from __future__ import annotations

import io
import json
import zipfile

import pytest

from ontoforge.workshop import snapshots as sn
from ontoforge.workshop.model import PHASES, Session

from tests.test_l58_board import local, note, ws  # noqa: F401  (fixtures)
from tests.test_l59_secu_wall import Room, auth_app  # noqa: F401  (fixture)

AM = "https://w3id.org/ontoforge/automaint#"


def events(s, last):
    return [(e["type"], e["data"]) for e in s.get(f"/events?poll=1&after={last}").json()["events"]]


def session(s, sid=None):
    return next(x for x in s.get().json()["sessions"] if x["id"] == (sid or s.sid))


def promoted_term(ws, term="Véhicule"):
    # L63 (D-L63-01) : né dans la séance, pour qu'une séance stricte (défaut) le montre
    t = ws.post("/glossary", {"term": term, "definition": "Engin du parc", "origin": {"session_id": ws.sid}}).json()
    ws.post(f"/glossary/{t['id']}/promote", {"kind": "class"})
    return t


def krakie_codes(ws):
    return [f["code"] for f in ws.post("/krakie/opinion", {"session_id": ws.sid, "propose": False}).json()["findings"]]


# ---- 1. cycle de vie optionnel -------------------------------------------------------------------------------------------

def test_lifecycle_off_by_default_exposes_nothing(ws):  # noqa: F811
    t = promoted_term(ws)
    w = ws.get().json()
    assert session(ws)["lifecycle_enabled"] is False
    assert all("lifecycle" not in g for g in w["glossary"])
    assert "phantom_entity" not in krakie_codes(ws)
    r = ws.put(f"/glossary/{t['id']}/lifecycle", {"session_id": ws.sid, "states": [{"label": "Actif"}]})
    assert r.status_code == 409 and r.json()["code"] == "lifecycle_disabled"
    assert "passport" not in [x["id"] for x in w["framework"]["facilitator_tips"]]   # D-L60-06
    assert w["framework"]["granularity_questions"] == []
    assert ws.get(f"/board/timeline?session_id={ws.sid}").json()["enabled"] is False


def test_lifecycle_on_states_transitions_phantom_and_toggle_keeps_data(ws):  # noqa: F811
    t = promoted_term(ws)
    plain = ws.post("/glossary", {"term": "Atelier"}).json()
    last = ws.get().json()["last_event_id"]
    assert ws.put(f"/sessions/{ws.sid}", {"lifecycle_enabled": True}).status_code == 200
    assert ("session.updated", {"id": ws.sid, "title": "Maintenance du parc", "lifecycle_enabled": True, "strict_scope": True}) in events(ws, last)
    c = [f for f in ws.post("/krakie/opinion", {"session_id": ws.sid, "propose": False}).json()["findings"] if f["code"] == "phantom_entity"]
    assert [f["targets"] for f in c] == [[{"kind": "term", "id": t["id"]}]]   # le terme promu sans cycle de vie, pas le terme non promu
    passport = next(x for x in ws.get().json()["framework"]["facilitator_tips"] if x["id"] == "passport")
    assert "vie" in passport["ask"]
    # refus
    r = ws.put(f"/glossary/{plain['id']}/lifecycle", {"session_id": ws.sid, "states": [{"label": "A"}]})
    assert r.status_code == 409 and r.json()["code"] == "term_not_promoted"
    bad = {"states": [{"label": "A"}, {"label": "a"}]}
    assert ws.put(f"/glossary/{t['id']}/lifecycle", {"session_id": ws.sid, **bad}).json()["code"] == "duplicate_state"
    assert ws.put(f"/glossary/{t['id']}/lifecycle", {"session_id": ws.sid, "states": []}).json()["code"] == "required"
    assert ws.put(f"/glossary/{t['id']}/lifecycle", {"session_id": ws.sid, "states": [{"label": "A"}],
                                                     "transitions": [{"name": "x", "source": "A", "target": "Z"}]}).json()["code"] == "bad_value"
    assert ws.put(f"/glossary/{t['id']}/lifecycle", {"session_id": ws.sid, "states": [{"label": "S"}] * 1,
                                                     "owner": "x"}).json()["code"] == "unknown_field"
    many = [{"label": f"E{i}"} for i in range(13)]
    assert ws.put(f"/glossary/{t['id']}/lifecycle", {"session_id": ws.sid, "states": many}).json()["code"] == "too_many"
    # écriture : états par libellé, transitions nommées
    last = ws.get().json()["last_event_id"]
    r = ws.put(f"/glossary/{t['id']}/lifecycle", {"session_id": ws.sid, "states": [{"label": "En service"}, {"label": "Immobilisé"}],
                                                  "transitions": [{"name": "tombe en panne", "source": "En service", "target": "immobilisé"}]})
    assert r.status_code == 200, r.text
    lc = r.json()["lifecycle"]
    assert [x["label"] for x in lc["states"]] == ["En service", "Immobilisé"]
    assert lc["transitions"][0]["source"] == lc["states"][0]["id"] and lc["transitions"][0]["target"] == lc["states"][1]["id"]
    assert ("term.lifecycle_changed", {"id": t["id"], "term": "Véhicule", "states": 2, "transitions": 1}) in events(ws, last)
    # ids gardés en réécriture, id inconnu refusé
    keep = ws.put(f"/glossary/{t['id']}/lifecycle", {"session_id": ws.sid, "states": [{"id": lc["states"][1]["id"], "label": "Immobilisé"},
                                                                                     {"id": lc["states"][0]["id"], "label": "En service"}]}).json()
    assert [x["id"] for x in keep["lifecycle"]["states"]] == [lc["states"][1]["id"], lc["states"][0]["id"]]
    assert ws.put(f"/glossary/{t['id']}/lifecycle", {"session_id": ws.sid, "states": [{"id": "st-00000000", "label": "X"}]}).json()["code"] == "bad_value"
    assert "phantom_entity" not in krakie_codes(ws)
    proj = ws.get(f"/sessions/{ws.sid}/projection").json()
    assert next(g for g in proj["glossary"] if g["id"] == t["id"])["lifecycle"]["states"] == ["Immobilisé", "En service"]
    # bascule : option éteinte, rien d'exposé, données gardées ; rallumée, tout revient
    ws.put(f"/sessions/{ws.sid}", {"lifecycle_enabled": False})
    assert all("lifecycle" not in g for g in ws.get().json()["glossary"])
    assert all("lifecycle" not in g for g in ws.get(f"/sessions/{ws.sid}/projection").json()["glossary"])
    from ontoforge.projects import store
    assert store.get(ws.pid).workshop.glossary[0].lifecycle is not None
    ws.put(f"/sessions/{ws.sid}", {"lifecycle_enabled": True})
    assert next(g for g in ws.get().json()["glossary"] if g["id"] == t["id"])["lifecycle"]["states"][0]["label"] == "Immobilisé"
    r = ws.delete(f"/glossary/{t['id']}/lifecycle?session_id={ws.sid}")
    assert r.status_code == 200 and r.json()["lifecycle"] is None and "phantom_entity" in krakie_codes(ws)


def test_tip_passport_only_with_the_session_option(ws, monkeypatch):  # noqa: F811
    """D-L60-06 : option éteinte, l'astuce « passeport ou tampon » n'est jamais proposée ; allumée, inchangée (L58)."""
    from ontoforge.workshop import messages, tips
    tips.reset()
    ws.post("/glossary", {"term": "Véhicule", "definition": "Engin de la flotte."})
    ws.put(f"/sessions/{ws.sid}", {"phase": "discovery", "krakie": {"facilitator": True}})
    monkeypatch.setattr(tips, "PRIORITY", ("passport",) + tuple(x for x in tips.PRIORITY if x != "passport"))
    off = ws.post("/krakie/tips", {"session_id": ws.sid}).json()
    assert off["tip"] is None or off["tip"]["id"] != "passport"
    tips.reset()
    ws.put(f"/sessions/{ws.sid}", {"lifecycle_enabled": True})
    on = ws.post("/krakie/tips", {"session_id": ws.sid}).json()["tip"]
    assert on["id"] == "passport" and on["ask"] == messages.TIPS["passport"][1][0]


def test_passport_questions_hidden_when_lifecycle_off_data_kept(ws):  # noqa: F811
    """D-L60-06 : option éteinte, ni questions d'or ni réponses dans les vues ; la décision reste ; rien n'est perdu."""
    ws.put(f"/sessions/{ws.sid}", {"lifecycle_enabled": True})
    v = ws.post("/glossary", {"term": "Véhicule"}).json()
    r = ws.put(f"/glossary/{v['id']}", {"granularity": {"lifecycle": True, "independent_links": False, "decision": "concept"}}).json()
    assert r["granularity"]["lifecycle"] is True and r["granularity_suggestion"] == "concept"
    w = ws.get().json()
    assert [q["id"] for q in w["framework"]["granularity_questions"]] == ["lifecycle", "independent_links"]
    assert "passport" in [x["id"] for x in w["framework"]["facilitator_tips"]]
    ws.put(f"/sessions/{ws.sid}", {"lifecycle_enabled": False})
    w = ws.get().json()
    g = next(x for x in w["glossary"] if x["id"] == v["id"])
    assert g["granularity"] == {"decision": "concept", "attribute_of": None} and g["granularity_suggestion"] is None
    assert w["framework"]["granularity_questions"] == []
    assert "passport" not in [x["id"] for x in w["framework"]["facilitator_tips"]]
    one = ws.put(f"/glossary/{v['id']}", {"definition": "Engin de la flotte."}).json()   # réponse d'écriture : même masquage
    assert "lifecycle" not in one["granularity"] and "independent_links" not in one["granularity"]
    from ontoforge.projects import store
    kept = store.get(ws.pid).workshop.glossary[0].granularity
    assert kept.lifecycle is True and kept.independent_links is False
    ws.put(f"/sessions/{ws.sid}", {"lifecycle_enabled": True})
    g = next(x for x in ws.get().json()["glossary"] if x["id"] == v["id"])
    assert g["granularity"]["lifecycle"] is True and g["granularity"]["independent_links"] is False


# ---- 2. déroulé souple --------------------------------------------------------------------------------------------------

def test_legacy_session_without_agenda_migrates():
    old = {"id": "s-1", "title": "Ancienne", "phase": "discovery", "created_at": "2026-01-01T00:00:00+00:00",
           "updated_at": "2026-01-01T00:00:00+00:00",
           "timers": {"framing": {"planned_min": 10, "elapsed_s": 60}, "discovery": {"planned_min": 50, "elapsed_s": 120}}}
    s = Session.model_validate(old)
    assert [a.id for a in s.agenda] == list(PHASES) and all(a.enabled for a in s.agenda)
    assert [a.planned_min for a in s.agenda][:2] == [10, 50] and s.status == "live" and s.lifecycle_enabled is False
    assert s.timers["discovery"].elapsed_s == 120
    legacy = Session.model_validate({**old, "phase": "glossary", "timers": {"glossary": {"planned_min": 20, "elapsed_s": 30}}})
    assert legacy.phase == "discovery" and len(legacy.agenda) == 6


def test_agenda_templates_reorder_custom_and_phase_n_of_n(ws):  # noqa: F811
    w = ws.get().json()
    assert {t["id"] for t in w["agenda_templates"]} == {"full", "concept_mapping", "express"}
    s = session(ws)
    assert [a["id"] for a in s["agenda"]] == list(PHASES) and s["timer"]["count"] == 6 and s["timer"]["index"] == 1
    # modèle « Cartographie des concepts » : sans sources ni règles
    s = ws.put(f"/sessions/{ws.sid}", {"agenda_template": "concept_mapping"}).json()
    assert [a["id"] for a in s["agenda"] if a["enabled"]] == ["framing", "discovery", "draft_modeling", "wrap_up"]
    assert s["timer"]["count"] == 4 and s["timer"]["order"] == ["framing", "discovery", "draft_modeling", "wrap_up"]
    r = ws.put(f"/sessions/{ws.sid}", {"phase": "rules_capture"})
    assert r.status_code == 409 and r.json()["code"] == "phase_disabled"
    # réordonner, renommer, ajouter une phase personnalisée avec sa consigne
    ag = s["agenda"]
    new = [ag[0], {"label": "Tour de table des irritants", "planned_min": 12, "instruction": "Chacun cite un irritant"},
           {**ag[2], "label": "Brouillon du modèle"}, ag[1], *ag[3:]]
    s = ws.put(f"/sessions/{ws.sid}", {"agenda": new}).json()
    custom = s["agenda"][1]
    assert custom["builtin"] is None and custom["id"].startswith("x-") and custom["instruction"] == "Chacun cite un irritant"
    assert s["timer"]["order"] == ["framing", custom["id"], "draft_modeling", "discovery", "wrap_up"]
    assert s["timer"]["phases"]["draft_modeling"]["label"] == "Brouillon du modèle"
    # navigation libre, « phase n sur N »
    s = ws.put(f"/sessions/{ws.sid}", {"phase": "wrap_up"}).json()
    assert (s["timer"]["index"], s["timer"]["count"]) == (5, 5)
    s = ws.put(f"/sessions/{ws.sid}", {"phase": custom["id"], "phase_minutes": {custom["id"]: 15}}).json()
    assert s["timer"]["index"] == 2 and s["timer"]["phases"][custom["id"]]["planned_min"] == 15
    proj = ws.get(f"/sessions/{ws.sid}/projection").json()
    assert proj["phase"]["label"] == "Tour de table des irritants" and proj["phase"]["instruction"] == "Chacun cite un irritant"
    assert proj["phase"]["index"] == 2 and proj["phase"]["count"] == 5
    # un post-it et un terme nés dans la phase personnalisée gardent leur phase
    n = note(ws, "Saisie en double").json()
    assert n["phase"] == custom["id"]
    t = ws.post("/glossary", {"term": "Irritant", "origin": {"session_id": ws.sid}}).json()
    assert t["origin"]["phase"] == custom["id"]
    # refus
    ag = s["agenda"]
    assert ws.put(f"/sessions/{ws.sid}", {"agenda": [a for a in ag if a["id"] != "framing"]}).json()["code"] == "agenda_builtin_missing"
    three = ag + [{"label": f"P{i}"} for i in range(3)]
    assert ws.put(f"/sessions/{ws.sid}", {"agenda": three}).json()["code"] == "agenda_too_many_custom"
    off = [{**a, "enabled": False} for a in ag]
    assert ws.put(f"/sessions/{ws.sid}", {"agenda": off}).json()["code"] == "agenda_empty"
    cur_off = [{**a, "enabled": a["id"] != custom["id"]} for a in ag]
    r = ws.put(f"/sessions/{ws.sid}", {"agenda": cur_off})
    assert r.status_code == 409 and r.json()["code"] == "agenda_current_phase"
    assert ws.put(f"/sessions/{ws.sid}", {"agenda": ag + [{"id": "x-00000000", "label": "Z"}]}).json()["code"] == "bad_value"
    assert ws.put(f"/sessions/{ws.sid}", {"agenda": ag + [ag[0]]}).json()["code"] == "agenda_duplicate"
    assert ws.put(f"/sessions/{ws.sid}", {"agenda": [{**ag[1], "label": ""}, *ag[:1], *ag[2:]]}).json()["code"] == "required"
    # retirer la phase personnalisée (après en être sortie) : rien n'est perdu
    ws.put(f"/sessions/{ws.sid}", {"phase": "discovery"})
    s = ws.put(f"/sessions/{ws.sid}", {"agenda": [a for a in ag if a["id"] != custom["id"]]}).json()
    assert all(a["builtin"] for a in s["agenda"])
    assert any(x["id"] == n["id"] and x["phase"] == custom["id"] for x in ws.get(f"/board?session_id={ws.sid}").json()["notes"])
    assert next(g for g in ws.get().json()["glossary"] if g["id"] == t["id"])["origin"]["phase"] == custom["id"]


def test_template_moves_current_phase_and_express_break(ws, monkeypatch):  # noqa: F811
    import datetime as dt
    from ontoforge.workshop import service
    ws.put(f"/sessions/{ws.sid}", {"phase": "rules_capture"})
    last = ws.get().json()["last_event_id"]
    s = ws.put(f"/sessions/{ws.sid}", {"agenda_template": "express"}).json()
    assert s["phase"] == "framing" and ("phase.changed" in [e[0] for e in events(ws, last)])
    assert sum(a["planned_min"] for a in s["agenda"] if a["enabled"]) == 60 and s["timer"]["break"]["applicable"] is True
    s = ws.put(f"/sessions/{ws.sid}", {"phase_minutes": {"framing": 5, "discovery": 10, "draft_modeling": 10, "wrap_up": 5}}).json()
    assert s["timer"]["break"]["applicable"] is False
    ws.put(f"/sessions/{ws.sid}", {"timer": "start"})
    t0 = service.now()
    monkeypatch.setattr(service, "now", lambda: t0 + dt.timedelta(minutes=46))
    assert session(ws)["timer"]["break"]["due"] is False   # 30 min prévues : pas de pause suggérée


def test_tips_in_custom_phase_and_disabled_phases(ws):  # noqa: F811
    from ontoforge.workshop import tips
    tips.reset()
    ag = session(ws)["agenda"]
    s = ws.put(f"/sessions/{ws.sid}", {"agenda": ag + [{"label": "Libre"}], "krakie": {"facilitator": True}}).json()
    cid = s["agenda"][-1]["id"]
    ws.put(f"/sessions/{ws.sid}", {"phase": cid})
    ws.post("/glossary", {"term": "Véhicule"})   # déclencheurs « passeport » et « nouveau venu » : pas dans une phase personnalisée
    r = ws.post("/krakie/tips", {"session_id": ws.sid}).json()
    assert r["enabled"] is True and r["tip"] is None and r["reason"] == "none"
    cat = {x["id"]: x["phases"] for x in ws.get().json()["framework"]["facilitator_tips"]}
    assert "custom" in cat["brain_break"] and "custom" in cat["naive_question"] and "passport" not in cat   # D-L60-06 : option éteinte


def test_report_follows_agenda_status_and_snapshots(ws):  # noqa: F811
    from tests.test_l59_exports import docx_text
    ag = session(ws)["agenda"]
    ws.put(f"/sessions/{ws.sid}", {"agenda": [*ag[:1], {"label": "Revue des irritants", "instruction": "Chacun cite un irritant"}, *ag[1:]]})
    ws.put(f"/sessions/{ws.sid}", {"agenda_template": "concept_mapping"})
    ag = session(ws)["agenda"]
    ws.put(f"/sessions/{ws.sid}", {"agenda": [*ag[:1], {"label": "Revue des irritants", "instruction": "Chacun cite un irritant"}, *ag[1:]],
                                   "lifecycle_enabled": True})
    t = promoted_term(ws)
    ws.put(f"/glossary/{t['id']}/lifecycle", {"session_id": ws.sid, "states": [{"label": "En service"}, {"label": "Réformé"}]})
    ws.post(f"/sessions/{ws.sid}/snapshots", {"label": "Mi-parcours"})
    ws.post(f"/sessions/{ws.sid}/close", {})
    d = ws.c.get(f"/api/projects/{ws.pid}/workshop/exports/sessions/{ws.sid}/report", params={"format": "docx"})
    assert d.status_code == 200, d.text
    txt = docx_text(d.content)
    for expect in ("Revue des irritants", "Chacun cite un irritant", "désactivée", "close le", "10. Instantanés", "Mi-parcours", "clôture",
                   "Cycle de vie", "En service → Réformé"):
        assert expect in txt, expect


# ---- 3. pause, clôture, réouverture, instantanés ------------------------------------------------------------------------

@pytest.fixture
def room(auth_app):  # noqa: F811
    return Room(auth_app)


def test_pause_freezes_timers_and_suspends_participants(room):
    alice, bob, carol = room.u["alice"], room.u["bob"], room.u["carol"]
    sid = room.sid
    n = room.note("bob", "Avant la pause").json()
    t = alice.post("/glossary", {"term": "Véhicule"}).json()
    alice.put(f"/sessions/{sid}", {"timer": "start"})
    last = alice.get().json()["last_event_id"]
    assert bob.post(f"/sessions/{sid}/pause", {}, ok=False).status_code == 403
    assert carol.post(f"/sessions/{sid}/pause", {}, ok=False).status_code == 409   # éditrice sans la main
    s = alice.post(f"/sessions/{sid}/pause", {"message": "Pause café, reprise à 10 h 30"}).json()
    assert s["status"] == "paused" and s["timer"]["running"] is False and s["timer"]["status"] == "paused" and "paused_running" not in s
    ev = [e for e in events(alice, last) if e[0] == "session.paused"][0][1]
    assert ev["message"] == "Pause café, reprise à 10 h 30" and ev["status"] == "paused" and set(ev) == {"id", "status", "message", "timer"}
    for r in (room.note("bob", "Pendant la pause"),
              bob.put(f"/board/notes/{n['id']}", {"text": "réécrit"}),
              bob.delete(f"/board/notes/{n['id']}"),
              bob.post("/board/dots", {"session_id": sid, "target": {"kind": "note", "id": n["id"]}}, ok=False),
              bob.post("/inbox", {"kind": "vote", "session_id": sid, "target": {"kind": "term", "id": t["id"]}}, ok=False),
              bob.post("/inbox", {"kind": "term", "session_id": sid, "text": "Pneu"}, ok=False)):
        assert r.status_code == 409 and r.json()["code"] == "session_paused", r.text
        assert "Pause café" in r.json()["detail"]
    assert alice.post("/board/notes", {"session_id": sid, "text": "Le scribe écrit"}, ok=False).status_code == 201
    assert alice.put(f"/sessions/{sid}", {"phase": "discovery"}).status_code == 200    # le scribe garde la main
    assert alice.put(f"/sessions/{sid}", {"timer": "start"}).json()["code"] == "session_paused"   # minuteurs figés
    assert bob.get(f"/board?session_id={sid}").json()["status"] == "paused"
    assert alice.post(f"/sessions/{sid}/pause", {}, ok=False).json()["code"] == "session_bad_transition"
    s = alice.post(f"/sessions/{sid}/resume", {}).json()
    assert s["status"] == "live" and s["timer"]["running"] is True and s["pause_message"] == ""
    assert room.note("bob", "Après la pause").status_code == 201


def test_close_snapshot_read_only_and_reopen(room):
    alice, bob = room.u["alice"], room.u["bob"]
    sid = room.sid
    room.note("bob", "Camion en panne", name="Bobby")
    t = alice.post("/glossary", {"term": "Véhicule"}).json()
    alice.post("/rules", {"text": "Un véhicule sans révision est immobilisé."})
    alice.post("/disagreements", {"session_id": sid, "kind": "same_word", "term_id": t["id"], "definition": "Tout engin", "said_by": "Zoé"})
    last = alice.get().json()["last_event_id"]
    out = alice.post(f"/sessions/{sid}/close", {"label": "Fin de séance"}).json()
    assert out["session"]["status"] == "closed" and out["session"]["closed_by"] == "alice" and out["snapshot"]["kind"] == "closing"
    assert out["snapshot"]["counts"]["notes"] == 1 and out["snapshot"]["counts"]["terms"] == 1 and out["dropped"] == []
    types = [e[0] for e in events(alice, last)]
    assert types[-2:] == ["snapshot.created", "session.closed"]
    # lecture seule pour tous, scribe compris
    for r in (room.note("bob", "x"), alice.post("/board/notes", {"session_id": sid, "text": "x"}, ok=False),
              alice.put(f"/sessions/{sid}", {"title": "Autre"}), alice.delete(f"/sessions/{sid}"),
              alice.post("/glossary", {"term": "Pneu", "origin": {"session_id": sid}}, ok=False),
              alice.post("/krakie/opinion", {"session_id": sid}, ok=False),
              alice.post("/disagreements", {"session_id": sid, "kind": "same_word", "term_id": t["id"], "definition": "y"}, ok=False),
              alice.post("/board/groups", {"session_id": sid, "name": "G"}, ok=False)):
        assert r.status_code == 409 and r.json()["code"] == "session_closed", r.text
    assert alice.post("/glossary", {"term": "Pneu"}, ok=False).status_code == 201   # le reste du projet vit
    # instantanés : liste et consultation par tout membre, sans compte ni prénom dans le mur
    lst = bob.get(f"/sessions/{sid}/snapshots").json()
    assert [x["kind"] for x in lst["snapshots"]] == ["closing"] and lst["limits"]["per_session"] == sn.LIMITS["per_session"]
    full = bob.get(f"/sessions/{sid}/snapshots/{out['snapshot']['id']}").json()
    c = full["content"]
    assert c["notes"][0]["author"] == {"kind": "human", "login": None, "name": ""} and c["session"]["status"] == "closed"
    dumped = json.dumps(c, ensure_ascii=False)
    for forbidden in ("Bobby", "Zoé", '"bob"'):
        assert forbidden not in dumped, forbidden
    assert c["dots"] == {} and c["timer"]["status"] == "closed" and c["rules"] and c["disagreements"]
    assert bob.get(f"/sessions/{sid}/snapshots/snap-nope").status_code == 404
    r = alice.delete(f"/sessions/{sid}/snapshots/{out['snapshot']['id']}")
    assert r.status_code == 409 and r.json()["code"] == "snapshot_protected"
    # compte rendu disponible, réouverture par le scribe
    assert bob.c.get(f"/api/projects/{room.pid}/workshop/exports/sessions/{sid}/report", params={"format": "docx"}).status_code == 200
    assert bob.post(f"/sessions/{sid}/reopen", {}, ok=False).status_code == 403
    s = alice.post(f"/sessions/{sid}/reopen", {}).json()
    assert s["status"] == "live" and s["reopened_at"]
    assert room.note("bob", "Après réouverture").status_code == 201
    assert len(bob.get(f"/sessions/{sid}/snapshots").json()["snapshots"]) == 1


def test_manual_snapshots_rights_limits_and_purge(room, monkeypatch):
    alice, bob, carol = room.u["alice"], room.u["bob"], room.u["carol"]
    sid = room.sid
    assert bob.post(f"/sessions/{sid}/snapshots", {}, ok=False).status_code == 403
    assert carol.post(f"/sessions/{sid}/snapshots", {}, ok=False).status_code == 409   # sans la main
    monkeypatch.setitem(sn.LIMITS, "per_session", 2)
    a = alice.post(f"/sessions/{sid}/snapshots", {"label": "Un"}).json()
    alice.post(f"/sessions/{sid}/snapshots", {"label": "Deux"})
    r = alice.post(f"/sessions/{sid}/snapshots", {"label": "Trois"}, ok=False)
    assert r.status_code == 409 and r.json()["code"] == "snapshot_limit"
    assert alice.post(f"/sessions/{sid}/snapshots", {"label": "x" * 121}, ok=False).json()["code"] == "too_long"
    # la clôture fait de la place en retirant le plus ancien manuel
    out = alice.post(f"/sessions/{sid}/close", {}).json()
    assert out["dropped"] == [a["id"]]
    assert [x["label"] for x in bob.get(f"/sessions/{sid}/snapshots").json()["snapshots"]] == ["Deux", ""]
    # taille plafonnée
    monkeypatch.setenv("ONTOFORGE_WORKSHOP_SNAPSHOT_KB", "16")
    alice.post(f"/sessions/{sid}/reopen", {})
    alice.post("/glossary", {"term": "Long", "definition": "d" * 1999})
    for i in range(9):
        alice.post("/glossary", {"term": f"Terme {i}", "definition": "d" * 1999})
    r = alice.post(f"/sessions/{sid}/snapshots", {}, ok=False)
    assert r.status_code in (409, 413) and r.json()["code"] in ("snapshot_too_big", "snapshot_limit")
    # suppression d'un manuel puis de la séance : ses instantanés partent avec elle
    deux = next(x for x in bob.get(f"/sessions/{sid}/snapshots").json()["snapshots"] if x["label"] == "Deux")
    assert alice.delete(f"/sessions/{sid}/snapshots/{deux['id']}").status_code == 200
    assert alice.delete(f"/sessions/{sid}").status_code == 200
    from ontoforge.projects import store
    assert not any(x.session_id == sid for x in sn.load(room.pid).snapshots)
    assert store.exists(room.pid)


def test_snapshot_rate(room, monkeypatch):
    alice = room.u["alice"]
    monkeypatch.setitem(sn.LIMITS, "per_minute", 2)
    from ontoforge.auth import limiter
    limiter.reset()
    for _ in range(2):
        alice.post(f"/sessions/{room.sid}/snapshots", {})
    r = alice.post(f"/sessions/{room.sid}/snapshots", {}, ok=False)
    assert r.status_code == 429 and r.json()["code"] == "snapshot_rate"


# ---- 4. marqueur ≠ ----------------------------------------------------------------------------------------------------------

def test_disagreement_markers_on_projection_and_board(ws):  # noqa: F811
    n1 = note(ws, "Engins").json()
    g = ws.post("/board/groups", {"session_id": ws.sid, "name": "Véhicule", "note_ids": [n1["id"]]}).json()
    t = ws.post(f"/board/groups/{g['id']}/to-term", {}).json()["term"]
    o = ws.post("/glossary", {"term": "Engin", "origin": {"session_id": ws.sid}}).json()   # L63 : séance stricte par défaut
    last = ws.get().json()["last_event_id"]
    d = ws.post("/disagreements", {"session_id": ws.sid, "kind": "two_words", "term_id": t["id"], "other_term_id": o["id"],
                                   "said_by": "Lina", "reason": "pas le même périmètre"}).json()
    ev = [e for e in events(ws, last) if e[0] == "markers.changed"]
    assert ev and set(ev[-1][1]["ids"]) >= {f"term:{t['id']}", f"term:{o['id']}", f"group:{g['id']}"}   # SEC-L60-07 : sans libellé
    assert ev[-1][1]["count"] >= 3 and ev[-1][1]["truncated"] is False and "Véhicule" not in json.dumps(ev[-1][1], ensure_ascii=False)
    proj = ws.get(f"/sessions/{ws.sid}/projection").json()["disagreement_markers"]
    board = ws.get(f"/board?session_id={ws.sid}").json()["disagreement_markers"]
    for marks in (proj, board):
        got = {(m["kind"], m["id"]): m for m in marks}
        assert got[("term", t["id"])]["label"] == "Véhicule" and got[("term", o["id"])]["label"] == "Engin"
        assert got[("group", g["id"])]["disagreement_ids"] == [d["id"]]
        dumped = json.dumps(marks, ensure_ascii=False)
        assert "Lina" not in dumped and "périmètre" not in dumped and "local" not in dumped
    assert {m["id"] for m in ws.get().json()["disagreement_markers"]} == {t["id"], o["id"]}
    ws.put(f"/disagreements/{d['id']}", {"status": "resolved", "outcome": "keep_both"})
    assert ws.get(f"/sessions/{ws.sid}/projection").json()["disagreement_markers"] == []
    assert ws.get(f"/board?session_id={ws.sid}").json()["disagreement_markers"] == []


# ---- 5. archive .krk ----------------------------------------------------------------------------------------------------------

def _rezip(content: bytes, path: str, new: bytes) -> bytes:
    import hashlib
    src = zipfile.ZipFile(io.BytesIO(content))
    m = json.loads(src.read("manifest.json"))
    for x in m["contents"]:
        if x["path"] == path:
            x["sha256"], x["size"] = hashlib.sha256(new).hexdigest(), len(new)
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("manifest.json", json.dumps(m))
        for n in src.namelist():
            if n != "manifest.json":
                zf.writestr(n, new if n == path else src.read(n))
    return out.getvalue()


def _import(c, data):
    return c.post("/api/projects/import-krk", files={"file": ("p.krk", data, "application/zip")})


def test_krk_round_trip_and_bounds_replayed(ws):  # noqa: F811
    ag = session(ws)["agenda"]
    ws.put(f"/sessions/{ws.sid}", {"agenda": ag + [{"label": "Libre", "instruction": "Consigne"}], "lifecycle_enabled": True})
    t = promoted_term(ws)
    ws.put(f"/glossary/{t['id']}/lifecycle", {"session_id": ws.sid, "states": [{"label": "Actif"}]})
    note(ws, "Panne")
    ws.post(f"/sessions/{ws.sid}/snapshots", {"label": "Photo"})
    ws.post(f"/sessions/{ws.sid}/pause", {"message": "Café"})
    raw = ws.c.get(f"/api/projects/{ws.pid}/export.krk").content
    assert "workshop/snapshots.json" in zipfile.ZipFile(io.BytesIO(raw)).namelist()
    r = _import(ws.c, raw)
    assert r.status_code == 201, r.text
    new = r.json()["project"]["id"]
    w = ws.c.get(f"/api/projects/{new}/workshop").json()
    s = w["sessions"][0]
    assert s["status"] == "paused" and s["pause_message"] == "Café" and s["agenda"][-1]["label"] == "Libre"
    assert w["glossary"][0]["lifecycle"]["states"][0]["label"] == "Actif"
    assert [x["label"] for x in ws.c.get(f"/api/projects/{new}/workshop/sessions/{s['id']}/snapshots").json()["snapshots"]] == ["Photo"]
    zf = zipfile.ZipFile(io.BytesIO(raw))
    # instantané d'une séance inconnue
    st = json.loads(zf.read("workshop/snapshots.json"))
    st["snapshots"][0]["session_id"] = "s-deadbeef"
    r = _import(ws.c, _rezip(raw, "workshop/snapshots.json", json.dumps(st).encode()))
    assert r.status_code == 422 and r.json()["code"] == "krk_invalid"
    # taille déclarée fausse
    st = json.loads(zf.read("workshop/snapshots.json"))
    st["snapshots"][0]["size"] = 1
    assert _import(ws.c, _rezip(raw, "workshop/snapshots.json", json.dumps(st).encode())).json()["code"] == "krk_invalid"
    # agenda trafiqué : quatre phases personnalisées, phase intégrée retirée
    p = json.loads(zf.read("project.json"))
    p["workshop"]["sessions"][0]["agenda"] += [{"id": f"x-0000000{i}", "builtin": None, "label": "P", "enabled": True,
                                                "planned_min": 5, "instruction": ""} for i in range(4)]
    assert _import(ws.c, _rezip(raw, "project.json", json.dumps(p).encode())).json()["code"] == "krk_invalid"
    p = json.loads(zf.read("project.json"))
    p["workshop"]["sessions"][0]["agenda"] = p["workshop"]["sessions"][0]["agenda"][1:]
    assert _import(ws.c, _rezip(raw, "project.json", json.dumps(p).encode())).json()["code"] == "krk_invalid"
    # cycle de vie trafiqué : transition vers un état absent
    p = json.loads(zf.read("project.json"))
    p["workshop"]["glossary"][0]["lifecycle"]["transitions"] = [{"id": "tr-1", "name": "x", "source": "st-x", "target": "st-y"}]
    assert _import(ws.c, _rezip(raw, "project.json", json.dumps(p).encode())).json()["code"] == "krk_invalid"
