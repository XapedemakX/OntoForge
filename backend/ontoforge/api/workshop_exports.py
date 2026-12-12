"""Exports Word et PDF de l'atelier Data Therapy (L59) : fiche de règle, compte rendu de séance, gabarit OntoForge.

Lecture (tout membre, comme les autres exports) : ``GET …/workshop/exports/rules[/{id}]`` (fiche de règle, une ou toutes),
``GET …/workshop/exports/sessions/{sid}/report`` (compte rendu), ``GET …/workshop/exports/template`` et ``…/template/logo``.
Écriture du gabarit (éditeur et propriétaire, comme les réglages de l'atelier) : ``PUT …/exports/template``,
``POST`` et ``DELETE …/exports/template/logo``. Aucune de ces routes ne touche ``project.json`` : le gabarit vit dans deux fichiers
annexes. Google Docs : le .docx s'importe tel quel (Fichier > Ouvrir > Importer) ; aucune API Google n'est appelée.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any, Optional
from urllib.parse import quote

from fastapi import APIRouter, Body, File, HTTPException, Query, Response, UploadFile

from .. import fsutil
from ..collab import routes as _routes
from ..projects import store
from ..workshop import exports_content as ec
from ..workshop import exports_docx, exports_pdf
from ..workshop import exports_template as tpl
from ..workshop import service as ws_svc
from ._common import load_project

router = APIRouter(prefix="/api", tags=["workshop-exports"])
E = "/projects/{pid}/workshop/exports"
_P = "/api/projects/{pid}/workshop/exports"

# Niveaux d'accès (collab/routes.py) : classées ici pour ne pas toucher le fichier partagé ; test_collab vérifie qu'aucune route n'est oubliée.
_routes.ROUTES.update({
    ("GET", _P + "/template"): ("read", ""), ("GET", _P + "/template/logo"): ("read", ""),
    ("PUT", _P + "/template"): ("write", "workshop"), ("POST", _P + "/template/logo"): ("write", "workshop"),
    ("DELETE", _P + "/template/logo"): ("write", "workshop"),
    ("GET", _P + "/rules"): ("read", ""), ("GET", _P + "/rules/{item_id}"): ("read", ""),
    ("GET", _P + "/sessions/{sid}/report"): ("read", ""),
})

FORMATS = {"docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "pdf": "application/pdf"}
MAX_OUTPUT_BYTES = 25 * 1024 * 1024
PER_MINUTE = 12
RETRY_AFTER_S = 5
CACHE_ENTRIES = 8
CACHE_BYTES = 48 * 1024 * 1024


def _env_int(name: str, default: int, lo: int, hi: int) -> int:
    import os
    try:
        return max(lo, min(hi, int(os.environ.get(name, str(default)))))
    except ValueError:
        return default


# SEC-L59-08 : rendu Word/PDF limité à quelques rendus simultanés pour toute l'instance (503 + Retry-After au-delà), et résultat
# gardé en mémoire par révision : même projet, même gabarit, même document, même format et même langue → mêmes octets.
import threading as _threading
from collections import OrderedDict as _OrderedDict

_renders = _threading.BoundedSemaphore(_env_int("ONTOFORGE_EXPORT_RENDERS", 2, 1, 16))
_cache: "_OrderedDict[tuple, tuple[bytes, str]]" = _OrderedDict()
_cache_lock = _threading.Lock()


def _signature(pid: str) -> tuple:
    """Révision des données qui font un export : project.json, gabarit et logo, instantanés (section 10) et demandes des
    participants (section 11, L61) : date de modification et taille."""
    from ..workshop import requests as rq
    from ..workshop import snapshots as sn
    out = []
    for name in ("project.json", tpl.SETTINGS_FILE, tpl.LOGO_FILE, sn.FILE, rq.FILE):
        f = store.project_dir(pid) / name
        try:
            out.append(fsutil.signature(f))   # L62 : écritures différées comprises
        except OSError:
            out.append(None)
    return tuple(out)


def _cache_get(key: tuple) -> Optional[tuple[bytes, str]]:
    with _cache_lock:
        hit = _cache.get(key)
        if hit is not None:
            _cache.move_to_end(key)
        return hit


def _cache_put(key: tuple, value: tuple[bytes, str]) -> None:
    with _cache_lock:
        _cache[key] = value
        _cache.move_to_end(key)
        while len(_cache) > CACHE_ENTRIES or sum(len(v[0]) for v in _cache.values()) > CACHE_BYTES:
            _cache.popitem(last=False)


def cache_clear() -> None:
    with _cache_lock:
        _cache.clear()

_MSG: dict[str, tuple[str, str]] = {
    "bad_body": ("Corps invalide : un objet JSON est attendu.", "Invalid body: a JSON object is expected."),
    "bad_type": ("Le champ « {field} » n'a pas le bon type.", "The “{field}” field has the wrong type."),
    "bad_chars": ("Le champ « {field} » contient des caractères de contrôle.", "The “{field}” field contains control characters."),
    "too_long": ("Le champ « {field} » dépasse {max} caractères.", "The “{field}” field is longer than {max} characters."),
    "unknown_field": ("Champ inconnu : « {field} ».", "Unknown field: “{field}”."),
    "bad_color": ("« {field} » : couleur #RRGGBB attendue.", "“{field}”: a #RRGGBB colour is expected."),
    "bad_value": ("Valeur invalide pour « {field} » ; valeurs : {allowed}.", "Invalid value for “{field}”; values: {allowed}."),
    "logo_format": ("Logo refusé : PNG, JPEG ou SVG attendu (le contenu du fichier est contrôlé, pas son nom).",
                    "Logo refused: PNG, JPEG or SVG expected (the file content is checked, not its name)."),
    "logo_empty": ("Logo refusé : fichier vide.", "Logo refused: empty file."),
    "logo_too_big": ("Logo refusé : {max} Ko au plus.", "Logo refused: {max} KB at most."),
    "logo_dimensions": ("Logo refusé : image trop grande ({max} pixels au plus par côté).", "Logo refused: image too large ({max} pixels per side at most)."),
    "logo_corrupt": ("Logo refusé : image illisible ou corrompue.", "Logo refused: unreadable or corrupt image."),
    "logo_svg_unsafe": ("Logo SVG refusé : fichier illisible ou contenu non autorisé.", "SVG logo refused: unreadable file or disallowed content."),
    "logo_svg_size": ("Logo SVG refusé : dimensions manquantes (viewBox ou width et height).", "SVG logo refused: missing size (viewBox or width and height)."),
    "logo_svg_too_complex": ("Logo SVG refusé : trop complexe.", "SVG logo refused: too complex."),
    "bad_format": ("Format inconnu « {value} » : docx ou pdf.", "Unknown format “{value}”: docx or pdf."),
    "bad_lang": ("Langue inconnue « {value} » : fr ou en.", "Unknown language “{value}”: fr or en."),
    "bad_scope": ("Portée inconnue « {value} » : session ou project.", "Unknown scope “{value}”: session or project."),
    "rate": ("Trop d'exports à la suite : réessayez dans une minute.", "Too many exports in a row: try again in a minute."),
    "busy": ("Des exports sont déjà en cours de préparation : réessayez dans quelques secondes.",
             "Exports are already being prepared: try again in a few seconds."),
    "too_big": ("Le document dépasse la taille permise.", "The document exceeds the allowed size."),
    "no_logo": ("Aucun logo enregistré.", "No logo stored."),
    "no_file": ("Aucun fichier reçu (champ « file »).", "No file received (“file” field)."),
}


def _err(status: int, code: str, **params: Any) -> HTTPException:
    i = 1 if ws_svc.lang() == "en" else 0
    return HTTPException(status_code=status, detail=_MSG[code][i].format(**params))


def _tpl_err(e: tpl.TemplateError) -> HTTPException:
    return _err(413 if e.code == "logo_too_big" else 422, e.code if e.code in _MSG else "bad_body", **e.params)


def _lang_for(pid: str, lang: Optional[str]) -> str:
    if lang is not None:
        if lang not in ("fr", "en"):
            raise _err(422, "bad_lang", value=ec.safe(lang, 20))
        return lang
    own = tpl.load_settings(pid)["language"]
    return own if own in ("fr", "en") else ws_svc.lang()


def filename(name: str, ext: str) -> tuple[str, str]:
    """Safe file name: letters, digits, dot, dash, underscore only (no path, quote, control or bidi character, no leading dot).
    Returns (ASCII fallback, UTF-8 name) for ``Content-Disposition``."""
    s = unicodedata.normalize("NFC", ec.safe(name, 200))
    uni = re.sub(r"[^\w.\-]+", "-", s, flags=re.UNICODE).strip("-._")[:80] or "export"
    asc = re.sub(r"[^A-Za-z0-9.\-_]+", "-", unicodedata.normalize("NFKD", uni).encode("ascii", "ignore").decode()).strip("-._") or "export"
    return f"{asc}.{ext}", f"{uni}.{ext}"


def _respond(build: Any, pid: str, fmt: str, what: tuple) -> Response:
    """``build()`` construit le document ; il n'est appelé qu'en l'absence d'export en cache pour cette révision."""
    from ..auth import limiter
    if not limiter.allow(f"workshop-export:{pid}:{ws_svc.user()}", PER_MINUTE):
        raise _err(429, "rate")
    key = (pid, what, fmt, _signature(pid))
    hit = _cache_get(key)
    if hit is None:
        if not _renders.acquire(blocking=False):
            raise HTTPException(status_code=503, detail=_MSG["busy"][1 if ws_svc.lang() == "en" else 0],
                                headers={"Retry-After": str(RETRY_AFTER_S)})
        try:
            doc = build()
            settings = tpl.load_settings(pid)
            logo = tpl.logo_png(pid) if settings["use_logo"] else None
            data = exports_docx.render(doc, settings, logo) if fmt == "docx" else exports_pdf.render(doc, settings, logo)
        finally:
            _renders.release()
        if len(data) > MAX_OUTPUT_BYTES:
            raise _err(413, "too_big")
        hit = (data, doc.filename)
        _cache_put(key, hit)
    data, name = hit
    asc, uni = filename(name, fmt)
    return Response(data, media_type=FORMATS[fmt], headers={
        "Content-Disposition": f"attachment; filename=\"{asc}\"; filename*=UTF-8''{quote(uni, safe='')}",
        "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"})


def _fmt(value: str) -> str:
    if value not in FORMATS:
        raise _err(422, "bad_format", value=ec.safe(value, 20))
    return value


# ---- documents -----------------------------------------------------------------------------------------------------------

@router.get(E + "/rules")
def export_all_rules(pid: str, format: str = Query("docx", max_length=10), lang: Optional[str] = Query(None, max_length=5)) -> Response:
    """Toutes les fiches de règle en un seul document (sommaire puis une fiche par page)."""
    fmt = _fmt(format)
    p = load_project(pid)
    lg = _lang_for(pid, lang)
    return _respond(lambda: ec.rule_sheet(p, None, lg), pid, fmt, ("rules", None, lg))


@router.get(E + "/rules/{item_id}")
def export_rule(pid: str, item_id: str, format: str = Query("docx", max_length=10), lang: Optional[str] = Query(None, max_length=5)) -> Response:
    """Une fiche de règle (Rule Capture Sheet) ; marquée « brouillon » si elle est incomplète."""
    fmt = _fmt(format)
    p = load_project(pid)
    lg = _lang_for(pid, lang)
    ec.svc.find((p.workshop.rules if p.workshop else []), item_id, "rule_not_found")   # 404 avant le cache
    return _respond(lambda: ec.rule_sheet(p, item_id, lg), pid, fmt, ("rules", item_id, lg))


@router.get(E + "/sessions/{sid}/report")
def export_report(pid: str, sid: str, format: str = Query("docx", max_length=10), lang: Optional[str] = Query(None, max_length=5),
                  scope: str = Query("session", max_length=10)) -> Response:
    """Compte rendu Data Therapy de la séance. ``scope=project`` : tout le glossaire, les règles et les points du projet."""
    fmt = _fmt(format)
    if scope not in ("session", "project"):
        raise _err(422, "bad_scope", value=ec.safe(scope, 20))
    p = load_project(pid)
    lg = _lang_for(pid, lang)
    ec.svc.find((p.workshop.sessions if p.workshop else []), sid, "session_not_found")   # 404 avant le cache
    return _respond(lambda: ec.session_report(p, sid, lg, scope), pid, fmt, ("report", sid, scope, lg))


# ---- gabarit -------------------------------------------------------------------------------------------------------------

@router.get(E + "/template")
def get_template(pid: str) -> dict:
    load_project(pid)
    return tpl.view(pid)


@router.put(E + "/template")
def put_template(pid: str, body: Any = Body(...)) -> dict:
    load_project(pid, "write")
    try:
        tpl.update_settings(pid, body)
    except tpl.TemplateError as e:
        raise _tpl_err(e) from None
    return tpl.view(pid)


@router.get(E + "/template/logo")
def get_logo(pid: str) -> Response:
    load_project(pid)
    png = tpl.logo_png(pid)
    if png is None:
        raise _err(404, "no_logo")
    return Response(png, media_type="image/png", headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store",
                                                         "Content-Security-Policy": "default-src 'none'; sandbox"})


@router.post(E + "/template/logo", status_code=201)
async def post_logo(pid: str, file: Optional[UploadFile] = File(None)) -> dict:
    """Téléverse le logo (PNG, JPEG ou SVG, 512 Ko au plus) : contrôlé par le contenu, ré-encodé en PNG, jamais gardé tel quel."""
    load_project(pid, "write")
    if file is None:
        raise _err(422, "no_file")
    data = await file.read(tpl.MAX_LOGO_BYTES + 1)   # lecture bornée
    try:
        info = tpl.save_logo(pid, data)
    except tpl.TemplateError as e:
        raise _tpl_err(e) from None
    return {**info, **tpl.view(pid)}


@router.delete(E + "/template/logo")
def delete_logo(pid: str) -> dict:
    load_project(pid, "write")
    tpl.delete_logo(pid)
    return tpl.view(pid)
