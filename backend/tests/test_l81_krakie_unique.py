"""L81 : drapeau du prototype « Krakie unique » (D-L81-01 À CONFIRMER). Éteint par défaut, lecture seule, route classée."""
from __future__ import annotations

import os

from fastapi.testclient import TestClient


def _client():
    from ontoforge.main import app
    return TestClient(app)


def test_flag_off_by_default_then_on(monkeypatch):
    monkeypatch.delenv("ONTOFORGE_KRAKIE_UNIQUE", raising=False)
    c = _client()
    assert c.get("/api/features/krakie-unique").json() == {"enabled": False}
    for v in ("1", "true", "on", "YES"):
        monkeypatch.setenv("ONTOFORGE_KRAKIE_UNIQUE", v)
        assert c.get("/api/features/krakie-unique").json() == {"enabled": True}
    for v in ("0", "", "non", "false"):
        monkeypatch.setenv("ONTOFORGE_KRAKIE_UNIQUE", v)
        assert c.get("/api/features/krakie-unique").json() == {"enabled": False}


def test_route_is_classified_without_project_and_read_only():
    from ontoforge.collab.routes import NO_PROJECT
    assert ("GET", "/api/features/krakie-unique") in NO_PROJECT
    assert ("POST", "/api/features/krakie-unique") not in NO_PROJECT
    assert _client().post("/api/features/krakie-unique").status_code == 405


def test_compose_passes_the_flag_through_off_by_default():
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    with open(os.path.join(root, "docker-compose.yml"), encoding="utf-8") as f:
        assert "ONTOFORGE_KRAKIE_UNIQUE: ${ONTOFORGE_KRAKIE_UNIQUE:-}" in f.read()
