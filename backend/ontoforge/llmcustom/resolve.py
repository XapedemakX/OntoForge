"""Résolution d'un identifiant ``custom:<projet>:<id>`` en fournisseur utilisable (L90), avec les contrôles d'accès.

Règle (D-L90-03, 04, 06, 07) : drapeau allumé ; le compte a accès au projet ; fournisseur activé ET approuvé (empreinte du code
égale à l'empreinte approuvée) ; un compte non administrateur ne l'utilise (et ne le voit) que si la case « portée » est cochée.
Un refus pour portée ou accès répond « inconnu » (même message qu'un identifiant inexistant).

Lié à son projet (décision de Jerem, D-L90-07 6 révisé) : un fournisseur par code ne sert QUE dans son propre projet. La route
qui porte un projet ouvre ``project_scope(pid)`` autour de l'appel ; ``resolve`` refuse ``custom:<p>:<id>`` si ``<p>`` diffère du
projet de la requête, ou s'il n'y a pas de projet (assistant sans projet, aide des Paramètres), même pour un compte qui a accès aux
deux projets.
"""
from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any, Iterator, Optional

from ..assistant.providers.base import LLMError
from . import model as m


_SCOPE: ContextVar[Optional[str]] = ContextVar("ontoforge_llm_custom_project", default=None)


@contextmanager
def project_scope(pid: Optional[str]) -> Iterator[None]:
    """Projet de la requête en cours : seul un fournisseur par code de CE projet est résolu dans ce bloc."""
    token = _SCOPE.set(pid or None)
    try:
        yield
    finally:
        _SCOPE.reset(token)


def current_project() -> Optional[str]:
    return _SCOPE.get()


def enabled() -> bool:
    """Drapeau allumé ET instance protégée (L93, SEC-L90-01 : refusé sans authentification hors garde du mode PC ou dérogation)."""
    from ..api.system import custom_llm_enabled
    return custom_llm_enabled()


def _identity():
    from ..collab import access
    c = access.current()
    return c.identity if c is not None else access.Identity()


def _can_read(pid: str, ident: Any) -> bool:
    from ..collab import access
    from ..projects import store
    try:
        return store.exists(pid) and access.role_for(pid, ident) is not None
    except Exception:  # noqa: BLE001 — identifiant de projet invalide : inaccessible
        return False


def resolve(provider_id: str):
    from .runtime import CodeProvider
    parsed = m.parse_id(provider_id)
    unknown = LLMError(f"Fournisseur « {str(provider_id)[:120]} » inconnu ; configurez-le dans Paramètres.")
    if parsed is None:
        raise unknown
    if not enabled():
        from ..api.system import custom_llm_blocked, custom_llm_flag
        if custom_llm_flag() and custom_llm_blocked():
            raise LLMError("Les fournisseurs par code sont refusés sur une instance sans authentification (ONTOFORGE_AUTH=password, "
                           "ou ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1 si l'accès est filtré en amont).")
        raise LLMError("Les fournisseurs par code sont désactivés sur cette instance (variable ONTOFORGE_CUSTOM_LLM).")
    pid, cid = parsed
    if _SCOPE.get() != pid:   # lié à son projet : jamais depuis un autre projet, ni hors projet (n'apprend rien sur l'existence)
        raise LLMError(f"Fournisseur « {str(provider_id)[:120]} » : un fournisseur par code ne sert que dans son propre projet.")
    ident = _identity()
    if not _can_read(pid, ident):
        raise unknown
    try:
        cfg = m.get(pid, cid)
    except Exception:  # noqa: BLE001 — fichier illisible
        raise LLMError("Fournisseurs par code de ce projet illisibles ; un administrateur doit les vérifier.") from None
    if cfg is None or (not ident.is_admin and not cfg.shared):
        raise unknown
    if not cfg.approved:
        raise LLMError(f"Fournisseur par code « {cfg.name} » non approuvé (ou code modifié depuis l'approbation) : "
                       "un administrateur de cette instance doit relire et approuver le code.")
    if not cfg.enabled:
        raise LLMError(f"Fournisseur par code « {cfg.name} » désactivé par un administrateur.")
    return CodeProvider(cfg, pid, detail=bool(ident.is_admin), actor=str(ident.user)[:120], track=True)   # L93 : journal, extinction auto


def listing(pid: Optional[str]) -> list[dict[str, Any]]:
    """Fournisseurs par code d'un projet, pour un sélecteur : administrateur = tous (``configured`` dit s'il est utilisable) ;
    autre compte = seulement ceux dont la portée est ouverte ET utilisables. Vide si le drapeau est éteint ou sans accès."""
    if not pid or not enabled():
        return []
    ident = _identity()
    if not _can_read(pid, ident):
        return []
    try:
        provs = m.load(pid)
    except Exception:  # noqa: BLE001
        return []
    if ident.is_admin:
        return [p.member_view(pid) for p in provs]
    return [p.member_view(pid) for p in provs if p.shared and p.configured]


def usable_ids(pid: str) -> list[str]:
    return [x["id"] for x in listing(pid) if x["configured"]]
