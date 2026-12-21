"""L91 (SEC-L91-01) : garde de l'instance « OntoForge sur ton PC » (aucune authentification, écoute 127.0.0.1).

Sans authentification, rien ne distingue la page OntoForge d'un site visité dans le même navigateur. Cette garde ferme les deux voies :
- **DNS rebinding** : l'en-tête ``Host`` doit être ``127.0.0.1``, ``localhost`` ou ``[::1]`` avec le port de l'instance (sinon 421) ;
- **requêtes inter-origines** (formulaire, multipart) : pour les méthodes non sûres, ``Origin`` doit être celui de l'hôte (``origin_ok``) (sinon 403) ;
- **requêtes venues d'un autre site** (SEC-L91-08) : sur tout ``/api/``, méthodes sûres comprises (des GET écrivent, ex. generate),
  ``Sec-Fetch-Site`` ne peut être ``cross-site`` ni ``same-site`` (sinon 403). Les pages de l'application (hors ``/api/``) restent
  ouvertes aux navigations. Clients hors navigateur (sans ces en-têtes) : acceptés.
Activée seulement par le lanceur (``ONTOFORGE_LOCAL_PC_PORT``) ; jamais en Docker ni sur le serveur public. Jeton par instance : non retenu
(demanderait un cookie et un échange d'URL ; la garde ci-dessus suffit et ne change rien à l'usage).
"""
from __future__ import annotations

import json
import os
import re
from typing import Any, Optional

from .auth.middleware import header, origin_ok

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}
ENV_PORT = "ONTOFORGE_LOCAL_PC_PORT"
FOREIGN_SITES = ("cross-site", "same-site")
_PORT = re.compile(r"[0-9]{1,5}")   # chiffres ASCII seulement (SEC-L91-10 : « ² » passe str.isdigit mais pas int())


def guard_port() -> Optional[int]:
    v = os.environ.get(ENV_PORT, "").strip()
    return int(v) if _PORT.fullmatch(v) and 0 < int(v) < 65536 else None


# L94 (SEC-L93-03) : ÉTAT posé dans le processus par ``main.create_app`` quand ``LocalGuard`` est réellement monté. La variable
# d'environnement seule ne prouve rien (elle peut être héritée d'un ``.env``) : ``custom_llm_blocked`` lit cet état, jamais la variable.
_mounted: dict[str, Any] = {"port": None, "loopback": False}


def mark_mounted(port: Optional[int], loopback: bool) -> None:
    """Appelée par ``create_app`` à chaque construction : ``port`` None = garde non montée (état remis à zéro)."""
    _mounted["port"] = port if type(port) is int else None
    _mounted["loopback"] = bool(loopback) and _mounted["port"] is not None


def mounted_port() -> Optional[int]:
    return _mounted["port"]


def pc_guard_active() -> bool:
    """Vrai seulement si la garde est montée dans CE processus, que l'écoute est en boucle locale (vérifié au montage) et que la
    variable n'a pas changé depuis (une valeur posée après coup ne correspond à aucune garde)."""
    p = _mounted["port"]
    return p is not None and bool(_mounted["loopback"]) and guard_port() == p


def is_api_path(path: str) -> bool:
    return path == "/api" or path.startswith("/api/")


def allowed_hosts(port: int) -> set[str]:
    return {f"127.0.0.1:{port}", f"localhost:{port}", f"[::1]:{port}"}


class LocalGuard:
    def __init__(self, app: Any, port: int) -> None:
        self.app, self.hosts = app, allowed_hosts(port)

    async def _deny(self, send: Any, status: int, text: str) -> None:
        data = json.dumps({"detail": text}, ensure_ascii=False).encode("utf-8")
        await send({"type": "http.response.start", "status": status, "headers": [(b"content-type", b"application/json"),
                                                                                   (b"content-length", str(len(data)).encode()), (b"cache-control", b"no-store")]})
        await send({"type": "http.response.body", "body": data})

    async def __call__(self, scope: dict, receive: Any, send: Any) -> None:
        if scope["type"] not in ("http", "websocket"):
            return await self.app(scope, receive, send)
        if header(scope, "host").strip().lower() not in self.hosts:
            if scope["type"] == "websocket":
                return await send({"type": "websocket.close", "code": 1008})
            return await self._deny(send, 421, "Adresse refusée : OntoForge sur ce PC ne répond qu'à 127.0.0.1 / localhost.")
        foreign = header(scope, "sec-fetch-site").strip().lower() in FOREIGN_SITES
        if is_api_path(scope.get("path", "")) and (foreign or (scope["type"] == "websocket" and not origin_ok(scope))):   # SEC-L91-08
            if scope["type"] == "websocket":
                return await send({"type": "websocket.close", "code": 1008})
            return await self._deny(send, 403, "Requête refusée : elle ne vient pas de la page OntoForge.")
        if scope["type"] == "http" and scope.get("method", "GET").upper() not in SAFE_METHODS and (foreign or not origin_ok(scope)):
            return await self._deny(send, 403, "Requête refusée : elle ne vient pas de la page OntoForge.")
        return await self.app(scope, receive, send)
