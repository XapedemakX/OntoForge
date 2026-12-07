"""L58 : déroulé Data Therapy (D-L58-03, D-L58-04, CONTRACTS.md §22) et migration des séances L56/L57."""
from __future__ import annotations

import datetime as dt
import json

from ontoforge.workshop import messages, service
from ontoforge.workshop.model import LEGACY_PHASES, PHASE_MINUTES, PHASES, Session, WorkshopState

from tests.test_l58_board import local, ws  # noqa: F401  (fixtures)


def test_data_therapy_phases_and_labels():
    assert PHASES == ("framing", "discovery", "draft_modeling", "source_mapping", "rules_capture", "wrap_up")
    assert [PHASE_MINUTES[p] for p in PHASES[1:5]] == [45, 30, 30, 45]   # durées du playbook
    assert set(messages.PHASE_LABELS) == set(PHASES)
    assert messages.PHASE_LABELS["source_mapping"][1] == "3 · Source-to-Concept mapping"
    assert set(LEGACY_PHASES.values()) <= set(PHASES)


def test_legacy_session_migrates_on_load():
    """Une séance enregistrée avec les phases L56/L57 se charge avec les phases Data Therapy ; le temps passé s'additionne."""
    legacy = {
        "sessions": [{"id": "s-00000001", "title": "Ancienne séance", "phase": "rules", "phase_started_at": None, "created_at": "x",
                      "updated_at": "x", "timers": {"framing": {"planned_min": 10, "elapsed_s": 60}, "glossary": {"planned_min": 35, "elapsed_s": 100},
                                                    "use_cases": {"planned_min": 35, "elapsed_s": 200}, "examples": {"planned_min": 25, "elapsed_s": 5},
                                                    "rules": {"planned_min": 25, "elapsed_s": 7}, "wrap_up": {"planned_min": 20, "elapsed_s": 0}}}],
        "glossary": [{"id": "t-00000001", "term": "Véhicule", "created_at": "x", "updated_at": "x",
                      "origin": {"session_id": "s-00000001", "phase": "entities"}}],
    }
    w = WorkshopState.model_validate(json.loads(json.dumps(legacy)))
    s = w.sessions[0]
    assert s.phase == "rules_capture"
    assert s.timers["framing"].planned_min == 10 and s.timers["framing"].elapsed_s == 60
    assert s.timers["discovery"].elapsed_s == 300 and s.timers["discovery"].planned_min == 45
    assert s.timers["rules_capture"].elapsed_s == 12
    assert w.glossary[0].origin.phase == "draft_modeling"
    # aller-retour stable
    again = WorkshopState.model_validate_json(w.model_dump_json())
    assert again == w


def test_legacy_phase_project_on_disk_through_the_api(ws):  # noqa: F811
    from ontoforge.projects import store
    p = store.get(ws.pid)
    raw = json.loads(p.model_dump_json(by_alias=True))
    raw["workshop"]["sessions"][0]["phase"] = "prioritization"
    (store.project_dir(ws.pid) / "project.json").write_text(json.dumps(raw), encoding="utf-8")
    w = ws.get().json()
    assert w["sessions"][0]["phase"] == "discovery" and w["name"] == "Data Therapy"   # décision de Jerem (06/12) : phase 1
    assert [x["id"] for x in w["phases"]] == list(PHASES) and w["legacy_phases"]["entities"] == "draft_modeling"
    assert ws.put(f"/sessions/{ws.sid}", {"phase": "source_mapping"}).json()["phase"] == "source_mapping"
    assert ws.put(f"/sessions/{ws.sid}", {"phase": "phase9"}).status_code == 422


def test_break_suggested_every_45_minutes(ws, monkeypatch):  # noqa: F811
    t0 = dt.datetime(2026, 12, 3, 9, 0, tzinfo=dt.timezone.utc)
    clock = {"t": t0}
    monkeypatch.setattr(service, "now", lambda: clock["t"])
    ws.put(f"/sessions/{ws.sid}", {"timer": "start"})
    clock["t"] = t0 + dt.timedelta(minutes=30)
    b = ws.put(f"/sessions/{ws.sid}", {"phase": "discovery"}).json()["timer"]["break"]
    assert b["due"] is False and b["next_at_s"] == 2700 and (b["every_min"], b["minutes"]) == (45, 5)
    clock["t"] = t0 + dt.timedelta(minutes=47)
    b = ws.get().json()["sessions"][0]["timer"]["break"]
    assert b["worked_s"] == 47 * 60 and b["due"] is True
    clock["t"] = t0 + dt.timedelta(minutes=52)
    assert ws.get().json()["sessions"][0]["timer"]["break"]["due"] is False


def test_prioritization_goes_to_discovery_with_its_time():
    """Décision de Jerem (06/12) : l'ancienne phase « prioritization » rejoint la phase 1 ; son temps s'ajoute à celui de la phase 1."""
    from ontoforge.workshop.model import LEGACY_PHASES, Session
    assert LEGACY_PHASES["prioritization"] == "discovery"
    s = Session.model_validate({"id": "s-1", "title": "t", "phase": "prioritization", "created_at": "x", "updated_at": "x",
                                "timers": {"glossary": {"planned_min": 35, "elapsed_s": 100},
                                           "prioritization": {"planned_min": 15, "elapsed_s": 60}}})
    assert s.phase == "discovery" and s.timers["discovery"].elapsed_s == 160 and s.timers["discovery"].planned_min == 45
    assert "wrap_up" not in s.timers
