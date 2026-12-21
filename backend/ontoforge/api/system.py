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


OFF_VALUES = frozenset({"0", "false", "no", "off"})
ON_VALUES = frozenset({"1", "true", "yes", "on"})


def flag_enabled(name: str, default: bool = True) -> bool:
    """Drapeau d'interface (casse indifférente).

    ``default=True`` (L85, drapeaux actifs par défaut) : absent ou vide = allumé ; ``0``, ``false``, ``no``, ``off`` le coupent.
    ``default=False`` (L90, D-L90-07 : fonction qu'un administrateur doit allumer, ex. ``ONTOFORGE_CUSTOM_LLM``) : allumé
    seulement par ``1``, ``true``, ``yes``, ``on`` ; absent, vide ou toute autre valeur = éteint (échec fermé)."""
    v = os.environ.get(name, "").strip().lower()
    if default:
        return v not in OFF_VALUES
    return v in ON_VALUES


def custom_llm_flag() -> bool:
    """L90 : drapeau brut des fournisseurs LLM par code (D-L90-07), ÉTEINT par défaut ; ``ONTOFORGE_CUSTOM_LLM=1`` l'allume."""
    return flag_enabled("ONTOFORGE_CUSTOM_LLM", default=False)


def custom_llm_blocked() -> str:
    """L93 (SEC-L90-01, D-L93-01) : raison pour laquelle la fonction reste fermée malgré le drapeau, sinon ``""``.

    Sans authentification (``ONTOFORGE_AUTH`` autre que ``password``) toute requête est l'administrateur local : une page web qui
    atteint l'API pourrait créer, approuver et exécuter du code. La fonction n'est donc ouverte sans authentification que si la garde
    Host / Origin du mode PC est RÉELLEMENT montée dans ce processus avec une écoute en boucle locale (L94, SEC-L93-03 : état posé
    par ``main.create_app``, ``localguard.pc_guard_active`` ; la variable ``ONTOFORGE_LOCAL_PC_PORT`` seule n'ouvre rien) ou si
    ``ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1`` est posé en connaissance de cause (accès filtré en amont)."""
    if os.environ.get("ONTOFORGE_AUTH", "").strip().lower() == "password":
        return ""
    from .. import localguard
    if localguard.pc_guard_active():
        return ""
    if flag_enabled("ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH", default=False):
        return ""
    return "noauth"


def custom_llm_enabled() -> bool:
    """Fournisseurs par code utilisables : drapeau allumé ET instance protégée (authentification, garde du mode PC ou dérogation)."""
    return custom_llm_flag() and not custom_llm_blocked()


def custom_llm_warning() -> str:
    """Avertissement de démarrage (SEC-L90-01) : drapeau allumé sans authentification ; ``""`` si rien à signaler."""
    if not custom_llm_flag() or os.environ.get("ONTOFORGE_AUTH", "").strip().lower() == "password":
        return ""
    if custom_llm_blocked():
        from .. import localguard
        why = (" (ONTOFORGE_LOCAL_PC_PORT ne suffit pas : la garde du mode PC n'est ouverte qu'avec une écoute sur 127.0.0.1, hors conteneur)"
               if localguard.guard_port() is not None else "")
        return ("ONTOFORGE_CUSTOM_LLM=1 sans authentification : fournisseurs par code REFUSÉS (une page web pourrait faire exécuter du code)"
                + why + ". Activez ONTOFORGE_AUTH=password, ou posez ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1 si l'accès est filtré en amont.")
    from .. import localguard
    if not localguard.pc_guard_active():
        return ("ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1 : fournisseurs par code ouverts SANS authentification ni garde Host / Origin ; "
                "toute page qui atteint l'API peut faire exécuter du code par le serveur.")
    return ""


def krakie_unique_enabled() -> bool:
    """L81 « Krakie unique » (D-L81-01), actif par défaut depuis L85 (décision de Jerem le 20/12) ; ``ONTOFORGE_KRAKIE_UNIQUE=0`` le coupe."""
    return flag_enabled("ONTOFORGE_KRAKIE_UNIQUE")


@router.get("/features/krakie-unique")
def feature_krakie_unique() -> dict:
    return {"enabled": krakie_unique_enabled()}


@router.get("/features/custom-llm")
def feature_custom_llm() -> dict:
    """``blocked`` (L93) : ``"noauth"`` quand le drapeau est allumé mais la fonction refusée faute d'authentification."""
    blocked = custom_llm_blocked() if custom_llm_flag() else ""
    return {"enabled": custom_llm_enabled(), **({"blocked": blocked} if blocked else {})}


@router.get("/samples")
def list_samples() -> list[dict]:
    return [{"name": s["name"], "title": s["title"], "files": s["files"],
             "ontology": s["ontology"], "shapes": s["shapes"], "data": s["data"]}
            for s in samples_mod.list_samples()]
