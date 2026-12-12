"""Localisation des messages générés côté serveur (constats, validations, conformité, notes, questions de compétence).

Le moteur de transposition produit du français (c'est la langue source des règles, de l'ontologie d'exemple et des tests).
Quand ``settings.language.ui`` vaut ``en``, les réponses d'API sont traduites ici, à la frontière HTTP :
- catalogue de règles et justifications de profils : tables ``catalog_en`` / ``profile_en`` (clé = SHA-1[:6] du texte français) ;
- messages composés (détails, validations, notes) : table de fragments ``phrases.PHRASES`` appliquée du plus long au plus court.
Un texte sans traduction reste en français (jamais d'erreur). Couverture sur l'exemple automaint : ``tests/test_english.py``
(``test_analysis_texts_have_no_french_in_english``, ``test_conformance_and_error_messages_in_english``) et ``tests/test_generation_lang.py``.
"""
from __future__ import annotations

import hashlib
import re
from contextvars import ContextVar
from typing import Any, Optional

from . import catalog_en, datatype_en, profile_en
from .phrases import PHRASES, REGEXES

# La langue des libellés lus par le moteur (LABEL_LANG) est dans core/lang.py, pas ici (DF-B01, L52).

_EXACT: dict[str, str] = {**catalog_en.EN, **profile_en.EN}
_PROFIL = re.compile(r"^(?P<head>.*?) — Profil (?P<t>curiosity|neo4j) : (?P<prof>.*)$", re.S)


def key_of(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8")).hexdigest()[:6]


def _datatype_notes() -> dict[str, str]:
    """Notes de datatypes des profils (texte français lu dans les profils) -> anglais, via leur clé SHA-1."""
    from ..mapping import profile_api
    from ..mapping.profiles import curiosity, neo4j
    notes = {v["note"] for v in neo4j.XSD_TYPE_MAP.values() if v.get("note")} | {neo4j._DEFAULT_TYPE["note"]}
    notes |= {v[2] for v in curiosity.XSD_TYPE_MAP.values() if v[2]} | {curiosity.DEFAULT_TYPE[2]}
    notes |= {v[2] for v in profile_api._FALLBACK_TYPES.values() if v[2]}
    return {n: datatype_en.EN[key_of(n)] for n in notes if key_of(n) in datatype_en.EN}


def _build() -> list[tuple[str, str]]:
    items = dict(PHRASES)
    try:
        items.update(_datatype_notes())
    except Exception:  # noqa: BLE001 — profils indisponibles : seuls les fragments de base restent
        pass
    return sorted(items.items(), key=lambda kv: -len(kv[0]))


_SORTED = _build()


# L42 : langue du compte connecté pour la requête en cours (posée par l'authentification) ; ``None`` = réglage global (mode local, ou compte sans choix).
REQUEST_LANG: ContextVar[Optional[str]] = ContextVar("request_lang", default=None)


def ui_lang() -> str:
    """Langue des messages affichés à l'écran : celle du compte connecté (L42), sinon ``settings.language.ui`` ; ``fr`` si les paramètres sont illisibles."""
    own = REQUEST_LANG.get()
    if own in ("fr", "en"):
        return own  # type: ignore[return-value]
    try:
        from ..settings import store
        return store.languages().ui   # L62 : en cache (lu une fois tant que settings.json ne change pas)
    except Exception:  # noqa: BLE001 — jamais d'échec dur pour une traduction
        return "fr"


def assistant_lang() -> str:
    """Langue par défaut des réponses de Krakie : celle du compte connecté (L42), sinon ``settings.language.assistant``."""
    own = REQUEST_LANG.get()
    if own in ("fr", "en"):
        return own  # type: ignore[return-value]
    try:
        from ..settings import store
        return store.languages().assistant   # L62 : en cache (lu une fois tant que settings.json ne change pas)
    except Exception:  # noqa: BLE001
        return "fr"


def labels_lang() -> str:
    try:
        from ..settings import store
        return store.languages().labels   # L62 : en cache (lu une fois tant que settings.json ne change pas)
    except Exception:  # noqa: BLE001
        return "fr"


def tr(text: Optional[str], lang: str = "en") -> Optional[str]:
    """Traduit un message français généré par le serveur ; renvoie ``text`` inchangé si ``lang != 'en'`` ou si rien ne correspond."""
    if not text or lang != "en":
        return text
    hit = _EXACT.get(key_of(text))
    if hit:
        return hit
    m = _PROFIL.match(text)
    if m:
        return f"{tr(m['head'], lang)} — Profile {m['t']}: {tr(m['prof'], lang)}"
    out = text
    for fr, en in _SORTED:
        if fr in out:
            out = out.replace(fr, en)
    for rx, rep in REGEXES:
        out = rx.sub(rep, out)
    return out


def localize_pg(pg: Any, lang: str) -> Any:
    """Traduit en place les textes d'un PGModel (constats, options, validations, matérialisations, notes) ; renvoie ``pg``."""
    if lang != "en":
        return pg
    for f in pg.findings:
        f.title = tr(f.title, lang) or f.title
        f.detail = tr(f.detail, lang) or f.detail
        f.rationale = tr(f.rationale, lang)
        f.auto_reason = tr(f.auto_reason, lang)
        for o in f.options:
            o.label = tr(o.label, lang) or o.label
            o.impact = tr(o.impact, lang) or o.impact
    for v in pg.validations:
        v.description = tr(v.description, lang) or v.description
    for m in pg.materializations:
        m.description = tr(m.description, lang) or m.description
        if m.definition:
            m.definition = tr(m.definition, lang)
    for e in pg.edge_types:
        e.description = tr(e.description, lang)
        e.note = tr(e.note, lang)
    for nt in pg.node_types.values():
        nt.description = tr(nt.description, lang)
        for p in nt.properties:
            p.note = tr(p.note, lang)
            p.description = tr(p.description, lang)
    return pg


def tr_deep(obj: Any, lang: str) -> Any:
    """Traduit récursivement toutes les chaînes d'une structure JSON (listes, dict) ; les clés ne changent pas."""
    if lang != "en":
        return obj
    if isinstance(obj, str):
        return tr(obj, lang)
    if isinstance(obj, list):
        return [tr_deep(x, lang) for x in obj]
    if isinstance(obj, dict):
        return {k: tr_deep(v, lang) for k, v in obj.items()}
    return obj


def localize_conformance(report: dict, lang: str) -> dict:
    """Rapport de conformité : messages, violations de profil et notes de raisonneur ; codes, IRIs et références inchangés."""
    if lang != "en":
        return report
    out = dict(report)
    for k in ("profile_violations", "notes", "reasoner_notes", "warnings"):
        if k in out:
            out[k] = tr_deep(out[k], lang)
    if "issues" in out:
        out["issues"] = [{**i, "message": tr(i.get("message"), lang), **({"spec_ref": tr(i["spec_ref"], lang)} if i.get("spec_ref") else {})} if isinstance(i, dict) else i for i in out["issues"]]
    return out


# Fragments ajoutés par le moteur autour d'un texte de l'ontologie (libellé, commentaire) : seuls eux sont traduits.
_ENGINE_FRAGMENTS = (
    ("[DÉPRÉCIÉ]", "[DEPRECATED]"),
    (" Données de référence : ", " Reference data: "),
    (" Nœuds de référence : ", " Reference nodes: "),
    ("IRI de la ressource (K01).", "IRI of the resource (K01)."),
)


def _tr_framed(text: Optional[str]) -> Optional[str]:
    """Traduit les fragments du moteur, jamais le texte de l'ontologie (libellés, commentaires : des données)."""
    if not text:
        return text
    for fr, en in _ENGINE_FRAGMENTS:
        text = text.replace(fr, en)
    return text


def localize_pg_for_export(pg: Any, lang: str) -> Any:
    """Comme ``localize_pg`` pour les fichiers exportés, mais sans toucher aux textes issus de l'ontologie.

    Les descriptions de types de nœuds, de propriétés et de relations reprennent les commentaires et libellés de
    l'ontologie : ce sont des données, ``tr`` (qui remplace des fragments de français) les déformerait.
    Les constats, validations, matérialisations et notes sont du texte du moteur : traduits."""
    if lang != "en":
        return pg
    keep = {id(nt): nt.description for nt in pg.node_types.values()}
    keep_p = {(id(nt), i): p.description for nt in pg.node_types.values() for i, p in enumerate(nt.properties)}
    keep_e = {id(e): e.description for e in pg.edge_types}
    localize_pg(pg, lang)
    for nt in pg.node_types.values():
        nt.description = _tr_framed(keep[id(nt)])
        for i, p in enumerate(nt.properties):
            p.description = _tr_framed(keep_p[(id(nt), i)])
    for e in pg.edge_types:
        e.description = _tr_framed(keep_e[id(e)])
    return pg
