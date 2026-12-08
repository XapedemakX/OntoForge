"""L58 : Krakie participant sans IA (D-L57-02, D-L57-03, CONTRACTS.md §22).

Rôles déterministes (doublons, couverture, désaccords, temps, signaux d'alerte, animateur), volume silencieux / discret /
actif, identité réservée, post-it au bac du scribe, et aucun appel au modèle de langue, IA éteinte ou non.
Exemples neutres (automaint).
"""
from __future__ import annotations

import pytest

from ontoforge.workshop import board

from tests.test_l58_board import local, note, ws  # noqa: F401  (fixtures)


@pytest.fixture(autouse=True)
def no_model(monkeypatch):
    """Tout appel à un fournisseur de modèle fait échouer le test."""
    from ontoforge.assistant import providers

    def boom(*a, **k):
        raise AssertionError("appel au modèle de langue interdit")
    monkeypatch.setattr(providers, "get_provider", boom)
    monkeypatch.setattr(providers, "from_config", boom)


def ask(s, **kw):
    return s.post("/krakie/opinion", {"session_id": s.sid, **kw}, ok=False)


def codes(r):
    return [f["code"] for f in r.json()["findings"]]


def test_defaults_and_settings(ws):  # noqa: F811
    s = ws.get().json()
    assert s["sessions"][0]["krakie"] == {"volume": "discreet", "facilitator": False} and s["settings"]["ai_enabled"] is False
    assert ws.put(f"/sessions/{ws.sid}", {"krakie": {"volume": "active"}}).json()["krakie"]["volume"] == "active"
    assert ws.put(f"/sessions/{ws.sid}", {"krakie": {"volume": "loud"}}).json()["code"] == "bad_value"
    assert ws.put(f"/sessions/{ws.sid}", {"krakie": {"facilitator": "yes"}}).json()["code"] == "bad_type"
    assert ws.put("/settings", {"ai_enabled": True}).json()["ai_enabled"] is True
    assert ws.put("/settings", {"provider": "x"}).json()["code"] == "unknown_field"
    # L60 (D-L60-04) : l'IA se règle par le propriétaire, sans la main ; les niveaux de classification exigent toujours la main
    assert ws.c.put(ws.url("/settings"), json={"ai_enabled": False}).status_code == 200
    assert ws.c.put(ws.url("/settings"), json={"classification_levels": [{"id": "public"}]}).status_code == 409


def test_duplicates_and_disagreements(ws):  # noqa: F811
    ws.post("/glossary", {"term": "Véhicule"})
    ws.post("/glossary", {"term": "Véhicules"})
    ws.post("/glossary", {"term": "Camion", "synonyms": ["Poids lourd"]})
    ws.post("/glossary", {"term": "Poids lourd"})
    note(ws, "Ordre de réparation")
    note(ws, "Ordres de réparation")
    r = ask(ws)
    assert r.status_code == 200
    c = codes(r)
    assert {"dup_terms", "dup_notes", "two_words"} <= set(c)
    out = r.json()
    assert out["ai"] == {"enabled": False, "used": False} and out["bubbles"] == []   # discret : pas de bulle
    assert len(out["proposed"]) == 2 and all(n["author"]["kind"] == "krakie" and n["status"] == "pending" for n in out["proposed"])
    # pas de doublon de post-it de Krakie au deuxième avis
    assert ask(ws).json()["proposed"] == []
    b = ws.get(f"/board?session_id={ws.sid}").json()
    assert len(b["pending"]) == 2 and all(n["nature"] == "question" for n in b["pending"])


def test_volume_silent_and_active(ws):  # noqa: F811
    note(ws, "Pièce")
    note(ws, "Pièces")
    ws.put(f"/sessions/{ws.sid}", {"krakie": {"volume": "silent"}})
    r = ask(ws).json()
    assert r["findings"] and r["proposed"] == [] and r["bubbles"] == []   # répond au BA, ne propose rien, ne diffuse rien
    last = ws.get().json()["last_event_id"]
    ws.put(f"/sessions/{ws.sid}", {"krakie": {"volume": "active"}})
    r = ask(ws).json()
    assert r["bubbles"] and len(r["proposed"]) == 1
    types = [e["type"] for e in ws.get(f"/events?poll=1&after={last}").json()["events"]]
    assert "krakie.said" in types and "note.pending" in types
    ev = next(e for e in ws.get(f"/events?poll=1&after={last}").json()["events"] if e["type"] == "note.pending")
    assert set(ev["data"]) == {"id"}   # le texte du bac n'est pas diffusé


def test_signals(ws):  # noqa: F811
    ids = [note(ws, f"Info {i}").json()["id"] for i in range(8)]
    ws.post("/board/groups", {"session_id": ws.sid, "name": "Divers", "note_ids": ids})
    g1 = ws.post("/board/groups", {"session_id": ws.sid, "name": "Fantôme"}).json()
    g2 = ws.post("/board/groups", {"session_id": ws.sid, "name": "Atelier"}).json()
    ws.post("/board/links", {"session_id": ws.sid, "source": g1["id"], "target": g2["id"]})
    note(ws, "Colonne id_vehicule de la table")
    note(ws, "Cliquer sur exporter dans l'onglet suivi")
    c = codes(ask(ws, propose=False))
    for code in ("catch_all_object", "arrow_without_verb", "technical_jargon", "spreadsheet_syndrome", "how_not_what"):
        assert code in c, code
    # L60 (D-L60-01) : l'entité fantôme est un terme promu sans cycle de vie (tests/test_l60_workshop.py), plus un groupe vide
    assert "phantom_entity" not in c
    assert all(f["signal"] for f in ask(ws, propose=False).json()["findings"] if f["role"] == "signals")


def test_coverage_and_time(ws, monkeypatch):  # noqa: F811
    import datetime as dt
    from ontoforge.workshop import service
    ws.post("/questions", {"text": "Quels fournisseurs livrent les filtres ?"})
    g = ws.post("/board/groups", {"session_id": ws.sid, "name": "Filtre", "note_ids": [note(ws, "Filtre").json()["id"]]}).json()
    t0 = dt.datetime(2026, 12, 3, 9, 0, tzinfo=dt.timezone.utc)
    clock = {"t": t0}
    monkeypatch.setattr(service, "now", lambda: clock["t"])
    ws.put(f"/sessions/{ws.sid}", {"phase": "draft_modeling", "timer": "start"})
    clock["t"] = t0 + dt.timedelta(minutes=47)
    c = codes(ask(ws, propose=False))
    assert {"uncovered", "groups_not_terms", "overrun", "break"} <= set(c)
    ws.post(f"/board/groups/{g['id']}/to-term", {})
    assert "groups_not_terms" not in codes(ask(ws, propose=False))


def test_facilitator_off_by_default(ws, monkeypatch):  # noqa: F811
    ws.put(f"/sessions/{ws.sid}", {"participants": [{"first_name": "Lina"}, {"first_name": "Marc"}]})
    note(ws, "Véhicule", name="Lina")
    assert not any(f["role"] == "facilitator" for f in ask(ws, propose=False).json()["findings"])
    ws.put(f"/sessions/{ws.sid}", {"krakie": {"facilitator": True}})
    fs = ask(ws, propose=False).json()["findings"]
    assert any(f["code"] == "relaunch" and "Marc" in f["message"] for f in fs)


def test_ai_enabled_still_sends_nothing(ws):  # noqa: F811
    ws.put("/settings", {"ai_enabled": True})
    note(ws, "Pièce")
    r = ask(ws).json()   # la fixture no_model ferait échouer tout appel au fournisseur
    assert r["ai"] == {"enabled": True, "used": False, "reason": "ai_on_request",
                       "roles": ["definitions", "what_if", "notes", "summary_draft"]}   # l'IA ne part que par POST …/krakie/ai


def test_krakie_identity_is_reserved(ws):  # noqa: F811
    assert note(ws, "x", name="krakie").json()["code"] == "bad_first_name"
    assert ws.post("/board/notes", {"session_id": ws.sid, "text": "x", "author": "krakie"}, ok=False).json()["code"] == "unknown_field"
    n = note(ws, "Pièce").json()
    assert n["author"]["kind"] == "human"
    # un post-it de Krakie n'est pas modifiable par un participant : seul le scribe le corrige ou le décide
    from ontoforge.projects import store
    k = board.add_note(ws.pid, store.get(ws.pid).workshop, {"session_id": ws.sid, "text": "Pièce ou article ?"}, krakie=True)
    assert ws.c.put(ws.url(f"/board/notes/{k.id}"), json={"text": "y"}).status_code == 403
    assert ws.c.post(ws.url(f"/board/notes/{k.id}/accept"), json={}).status_code == 409   # sans la main


def test_ask_and_ai_toggle_are_writes():
    # couvert par la table des routes : opinion et settings sont des écritures (éditeur + scribe)
    from ontoforge.collab.routes import ROUTES, P
    assert ROUTES[("POST", P + "/workshop/krakie/opinion")][0] == "write"
    assert ROUTES[("PUT", P + "/workshop/settings")][0] == "write"
