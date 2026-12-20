"""Santé, exemples et drapeaux d'interface."""
from __future__ import annotations

import os

from fastapi import APIRouter

from .. import samples as samples_mod

router = APIRouter(prefix="/api", tags=["system"])
VERSION = "0.1.0"


@router.get("/health")
def health() -> dict:
    return {"status": "ok", "version": VERSION}


def krakie_unique_enabled() -> bool:
    """L81 : prototype « Krakie unique » (D-L81-01 À CONFIRMER), éteint par défaut ; ``ONTOFORGE_KRAKIE_UNIQUE=1`` l'allume."""
    return os.environ.get("ONTOFORGE_KRAKIE_UNIQUE", "").strip().lower() in ("1", "true", "yes", "on")


@router.get("/features/krakie-unique")
def feature_krakie_unique() -> dict:
    return {"enabled": krakie_unique_enabled()}


@router.get("/samples")
def list_samples() -> list[dict]:
    return [{"name": s["name"], "title": s["title"], "files": s["files"],
             "ontology": s["ontology"], "shapes": s["shapes"], "data": s["data"]}
            for s in samples_mod.list_samples()]
