"""L81 : drapeau « Krakie unique » (D-L81-01). Actif par défaut depuis L85 (décision de Jerem le 20/12), coupable, lecture seule, route classée."""
from __future__ import annotations

import os

from fastapi.testclient import TestClient


def _client():
    from ontoforge.main import app
    return TestClient(app)


def test_flag_on_by_default_and_can_be_cut(monkeypatch):
    monkeypatch.delenv("ONTOFORGE_KRAKIE_UNIQUE", raising=False)
    c = _client()
    assert c.get("/api/features/krakie-unique").json() == {"enabled": True}
    for v in ("", "  ", "1", "true", "on", "YES"):
        monkeypatch.setenv("ONTOFORGE_KRAKIE_UNIQUE", v)
        assert c.get("/api/features/krakie-unique").json() == {"enabled": True}, v
    for v in ("0", "false", "no", "off", "OFF", " False "):
        monkeypatch.setenv("ONTOFORGE_KRAKIE_UNIQUE", v)
        assert c.get("/api/features/krakie-unique").json() == {"enabled": False}, v


def test_shared_flag_reader_same_semantics_for_both_flags(monkeypatch):
    from ontoforge.api import akinator, system
    for v, on in ((None, True), ("", True), ("1", True), ("0", False), ("off", False), ("No", False)):
        for name in ("ONTOFORGE_KRAKIE_UNIQUE", "ONTOFORGE_AKINATOR"):
            if v is None:
                monkeypatch.delenv(name, raising=False)
            else:
                monkeypatch.setenv(name, v)
        assert system.krakie_unique_enabled() is on and akinator.enabled() is on, v


def test_route_is_classified_without_project_and_read_only():
    from ontoforge.collab.routes import NO_PROJECT
    assert ("GET", "/api/features/krakie-unique") in NO_PROJECT
    assert ("POST", "/api/features/krakie-unique") not in NO_PROJECT
    assert _client().post("/api/features/krakie-unique").status_code == 405


def test_compose_passes_the_flag_through_on_by_default():
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    with open(os.path.join(root, "docker-compose.yml"), encoding="utf-8") as f:
        compose = f.read()
    assert "ONTOFORGE_KRAKIE_UNIQUE: ${ONTOFORGE_KRAKIE_UNIQUE:-}" in compose   # vide = allumé
    assert "ONTOFORGE_AKINATOR: ${ONTOFORGE_AKINATOR:-}" in compose
    with open(os.path.join(root, "deploy", "cloudrun", "env.yaml"), encoding="utf-8") as f:
        env = f.read()
    assert 'ONTOFORGE_KRAKIE_UNIQUE: "1"' in env and 'ONTOFORGE_AKINATOR: "1"' in env
