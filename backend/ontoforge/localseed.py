"""L91 : prépare le projet d'exemple « OntoForge sur ton PC » (idempotent).

Crée (une seule fois) un projet depuis ``samples/automaint`` puis charge son jeu de démonstration dans le triplestore local du projet,
pour que l'écran Requêtes réponde dès l'arrivée. Parle à l'instance par HTTP sur la boucle locale (stdlib seule, aucun secret).
"""
from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Optional

SAMPLE = "automaint"
PROJECT_NAME = "AutoMaint (exemple sur ce PC)"
PROJECT_DESCRIPTION = "Exemple livré avec OntoForge : maintenance automobile, données de démonstration chargées dans le triplestore local."


class SeedError(RuntimeError):
    pass


def _call(base: str, method: str, path: str, body: Optional[dict] = None, form: Optional[dict] = None, timeout: float = 120) -> Any:
    if not base.startswith("http://127.0.0.1:") and not base.startswith("http://localhost:"):
        raise SeedError("L'amorçage ne parle qu'à la boucle locale.")
    data, headers = None, {"Accept": "application/json"}
    if body is not None:
        data, headers["Content-Type"] = json.dumps(body).encode("utf-8"), "application/json"
    elif form is not None:
        data, headers["Content-Type"] = urllib.parse.urlencode(form).encode("ascii"), "application/x-www-form-urlencoded"
    req = urllib.request.Request(base + path, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:   # noqa: S310 : schéma et hôte vérifiés plus haut
            raw = r.read()
    except urllib.error.HTTPError as e:
        raise SeedError(f"{method} {path} : HTTP {e.code} {e.read()[:300].decode('utf-8', 'replace')}") from None
    except (urllib.error.URLError, OSError) as e:
        raise SeedError(f"{method} {path} : {e}") from None
    return json.loads(raw) if raw else None


def wait_ready(base: str, timeout: float = 60) -> None:
    end = time.monotonic() + timeout
    last = ""
    while time.monotonic() < end:
        try:
            if _call(base, "GET", "/api/health", timeout=3).get("status") == "ok":
                return
        except SeedError as e:
            last = str(e)
        time.sleep(0.3)
    raise SeedError(f"L'instance ne répond pas après {timeout:.0f} s ({last}).")


def _has_demo_data(stats: dict) -> bool:
    return any(g.get("kind") == "data" and int(g.get("triples", 0) or 0) > 0 for g in (stats.get("graphs") or []) if isinstance(g, dict))


def seed(base: str) -> str:
    """Retourne l'identifiant du projet d'exemple (créé au besoin), données de démonstration chargées."""
    projects = _call(base, "GET", "/api/projects") or []
    found = next((p for p in projects if p.get("name") == PROJECT_NAME), None)
    if found is None:
        found = _call(base, "POST", "/api/projects", body={"name": PROJECT_NAME, "description": PROJECT_DESCRIPTION, "sample": SAMPLE})
    pid = found["id"]
    stats = _call(base, "GET", f"/api/projects/{pid}/store/stats")
    if not _has_demo_data(stats):
        _call(base, "POST", f"/api/projects/{pid}/store/load", form={"sample": "demo"}, timeout=300)
    return pid
