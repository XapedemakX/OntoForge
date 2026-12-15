"""Administration de la configuration d'instance du requêtage (L74) : ``/api/admin/query-config``.

Réservé aux administrateurs par le garde ``collab.middleware`` (préfixe ``/api/admin``) ; en usage local sans authentification,
l'identité implicite est administratrice. État (source, requêtes, endpoints sans secret, avertissements avec chemin et ligne) et
rechargement à chaud ; le rechargement est écrit au journal d'administration (sans contenu du fichier).
"""
from __future__ import annotations

import logging
from typing import Any, Optional

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from .. import localize
from ..collab import access
from ..queries import instance_config

router = APIRouter(prefix="/api/admin/query-config", tags=["admin"])
NOSTORE = {"Cache-Control": "no-store"}
log = logging.getLogger("ontoforge.queries.config")


def _lang(lang: Optional[str]) -> str:
    return lang if lang in ("fr", "en") else localize.ui_lang()


@router.get("")
def status(lang: Optional[str] = None) -> JSONResponse:
    return JSONResponse(instance_config.current().admin(_lang(lang)), headers=NOSTORE)


@router.post("/reload")
def reload(request: Request, lang: Optional[str] = None) -> JSONResponse:
    cfg = instance_config.reload()
    c = access.current()
    actor = c.identity.user if c is not None else access.LOCAL_USER
    try:
        request.app.state.accounts.audit(actor, "query_config_reload", "query-config", queries=len(cfg.queries),
                                         endpoints=len(cfg.endpoints), warnings=len(cfg.notices))
    except Exception:  # noqa: BLE001 — le rechargement est fait ; journal indisponible : trace serveur seulement
        log.warning("rechargement de la configuration de requêtes non écrit au journal d'administration")
    return JSONResponse(cfg.admin(_lang(lang)), headers=NOSTORE)
