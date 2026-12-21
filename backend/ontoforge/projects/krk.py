"""Archive de projet ``.krk`` (« Krakie ») : export et import d'un projet complet (L59, CONTRACTS.md §23).

Format : une archive zip avec ``manifest.json`` (format, version de format, version d'OntoForge, date, empreinte SHA-256 et taille de
chaque fichier) puis l'état du projet : ``project.json`` (modèle ``Project`` complet : ontologie, shapes, décisions et notes de décision,
périmètres, cartes métier, versions de cible, atelier Data Therapy...), les fichiers annexes du dossier du projet (``annex/``),
le tableau blanc et la file de contributions de l'atelier (``workshop/``), les jeux de données du triplestore local en N-Triples
(``local-store/``) et une copie lisible de l'ontologie et des shapes (``readable/``, ignorée à l'import).

Exclu, volontairement : partage et propriétaire (``collab.json``), journal d'activité (``activity.jsonl``), jeton de siège du scribe
(``workshop-seat.json``), comptes, réglages de l'instance et secrets (``settings.json``, clés d'API), fichiers générés (recalculés).

Import hostile par défaut (``read_archive``) : tailles compressée et décompressée bornées, nombre de fichiers, ratio de compression,
noms (liste blanche exacte : aucun chemin de l'archive n'est jamais utilisé pour écrire sur le disque), liens symboliques, entrées
chiffrées ou méthodes de compression exotiques refusés, empreintes vérifiées, version de format inconnue refusée. Chaque fichier
est validé par les modèles pydantic existants puis réécrit à partir des objets validés : rien de l'archive n'est évalué, exécuté ni
servi tel quel. L'import crée toujours un NOUVEAU projet (jamais d'écrasement), qui appartient au compte qui importe.
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import re
import shutil
import unicodedata
import zipfile
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError, field_validator

from .. import fsutil
from ..core.onto_model import OntoModel
from ..core.project import GenerationRecord, Perimeter, Project, ProjectView
from ..core.shapes_model import ShapesModel
from . import store

FORMAT = "krk"
FORMAT_VERSION = 1
MEDIA_TYPE = "application/zip"
EXTENSION = ".krk"

# ---- disposition de l'archive -------------------------------------------------------------------------------------------------

MANIFEST = "manifest.json"
PROJECT = "project.json"
# chemin dans l'archive -> fichier annexe du dossier du projet
ANNEX: dict[str, str] = {
    "annex/editor-sources.json": "editor-sources.json",   # texte Turtle saisi dans l'éditeur de fichiers (commentaires, mise en forme)
    "annex/ops-history.json": "ops-history.json",         # journal annuler / rétablir (200 entrées au plus de chaque côté)
    "annex/generations.json": "generations.json",         # historique des générations (50 au plus)
    "annex/releases.json": "releases.json",               # versions publiées, avec leur instantané d'ontologie (30 au plus)
    "annex/releases-undone.json": "releases-undone.json",  # versions annulées, rétablissables
    "annex/queries.json": "queries.json",                 # requêtes sauvegardées
    "annex/data.ttl": "data.ttl",                         # données d'exemple copiées à la création depuis un exemple
    "annex/llm-custom.json": "llm-custom.json",           # L90 : fournisseurs LLM par code, SANS approbation ni activation (D-L90-06)
}
BOARD = "workshop/board.json"     # workshop-board.json : post-it, groupes, traits, gommettes (frise = post-it « événement »)
INBOX = "workshop/inbox.json"     # workshop-inbox.json : propositions, votes, réactions
TEMPLATE = "workshop/export-template.json"   # workshop-export-template.json : gabarit des exports Word / PDF (couleurs, pied, langue)
LOGO = "workshop/export-logo.png"            # workshop-export-logo.png : logo du gabarit (PNG produit par exports_template)
SNAPSHOTS = "workshop/snapshots.json"        # workshop-snapshots.json : instantanés de séance (L60, D-L58-05)
REQUESTS = "workshop/requests.json"          # workshop-requests.json : demandes des participants (L61, D-L61-06)
LS_META = "local-store/meta.json"
LS_DATA_RE = re.compile(r"^local-store/data/(\d{3})\.nt$")
READABLE = ("readable/onto.ttl", "readable/shapes.ttl")   # dérivés, pour un lecteur humain ; ignorés à l'import
FIXED_PATHS = frozenset({MANIFEST, PROJECT, *ANNEX, BOARD, INBOX, TEMPLATE, LOGO, SNAPSHOTS, REQUESTS, LS_META, *READABLE})

# ---- inventaire (garde-fou de complétude : tests/test_l59_krk.py) ---------------------------------------------------------------

# Chaque champ du modèle Project et son sort dans l'archive. Un champ ajouté au modèle sans entrée ici fait échouer les tests.
PROJECT_FIELDS: dict[str, str] = {
    "id": "exporté ; régénéré à l'import si un projet de même identifiant existe",
    "name": "exporté", "description": "exporté", "created_at": "exporté", "updated_at": "exporté",
    "target": "exporté (cible courante)", "onto": "exporté", "shapes": "exporté",
    "decisions": "exporté (arbitrages par cible)", "source_files": "exporté (noms des fichiers importés)", "notes": "exporté",
    "view": "exporté (icônes, positions, repliés)", "perimeters": "exporté", "active_perimeter": "exporté",
    "generations": "exporté (historique hérité d'avant L41)", "target_versions": "exporté (versions de normes et de cibles)",
    "business_maps": "exporté (cartes métier)", "decision_notes": "exporté (notes de décision par cible)",
    "workshop": "exporté sauf option « sans atelier »",
    "mapping_options": "exporté (L64 : noms ASCII, langue de référence des noms ; absent d'une archive ancienne = noms inchangés)",
}
# Fichiers et dossiers qu'OntoForge écrit dans le dossier d'un projet, et leur sort. Un fichier inconnu fait échouer les tests.
PROJECT_DIR_FILES: dict[str, str] = {
    "project.json": "exporté (project.json)",
    **{v: f"exporté ({k})" for k, v in ANNEX.items()},
    "workshop-board.json": f"exporté ({BOARD}) sauf option « sans atelier »",
    "workshop-inbox.json": f"exporté ({INBOX}) sauf option « sans atelier » ; omis pour un lecteur",
    "workshop-export-template.json": f"exporté ({TEMPLATE}) sauf option « sans atelier » ; revalidé par exports_template.update_settings",
    "workshop-export-logo.png": f"exporté ({LOGO}) sauf option « sans atelier » ; revalidé et ré-encodé par exports_template.sanitize_logo",
    "workshop-snapshots.json": f"exporté ({SNAPSHOTS}) sauf option « sans atelier », aussi pour un lecteur ; modèle validé et bornes rejouées (snapshots.problems)",
    "workshop-requests.json": f"exporté ({REQUESTS}) sauf option « sans atelier » ; lecteur : auteurs d'autrui pseudonymisés ; modèle validé et bornes rejouées (requests.problems)",
    "triplestore": "jeux de données exportés en N-Triples (local-store/) ; ontologie, individus et inféré recalculés",
    "decisions.json": "dérivé de project.json, réécrit à l'import",
    "onto.ttl": "dérivé, copie lisible dans readable/ ; réécrit à l'import",
    "shapes.ttl": "dérivé, copie lisible dans readable/ ; réécrit à l'import",
    "collab.json": "EXCLU : propriétaire, membres et droits de partage propres à l'instance ; le projet importé appartient à l'importeur",
    "activity.jsonl": "EXCLU : journal d'activité (audit) de l'instance d'origine",
    "workshop-seat.json": "EXCLU : bail du scribe (jeton de siège haché, compte) ; personne ne tient la main après import",
}
EXCLUDED: list[dict[str, str]] = [
    {"what": "collab.json", "reason": "sharing"}, {"what": "activity.jsonl", "reason": "audit"},
    {"what": "workshop-seat.json", "reason": "seat_token"}, {"what": "accounts", "reason": "accounts"},
    {"what": "settings.json", "reason": "instance_secrets"}, {"what": "generated", "reason": "derived"},
]

# ---- plafonds (variables d'environnement) ---------------------------------------------------------------------------------------


def _env(name: str, default: int) -> int:
    try:
        return max(1, int(os.environ.get(name, default)))
    except ValueError:
        return default


def limits() -> dict[str, int]:
    """``ONTOFORGE_KRK_*`` : voir CONTRACTS.md §23 et deploy/cloudrun/env.yaml."""
    return {
        "max_mb": _env("ONTOFORGE_KRK_MAX_MB", 32),                       # archive reçue (compressée)
        "max_uncompressed_mb": _env("ONTOFORGE_KRK_MAX_UNCOMPRESSED_MB", 256),  # somme des fichiers décompressés
        "max_entry_mb": _env("ONTOFORGE_KRK_MAX_ENTRY_MB", 64),           # un fichier décompressé
        "max_files": _env("ONTOFORGE_KRK_MAX_FILES", 300),                # entrées de l'archive
        "max_ratio": _env("ONTOFORGE_KRK_MAX_RATIO", 200),                # taille décompressée / compressée d'une entrée
        "per_minute": _env("ONTOFORGE_KRK_PER_MINUTE", 10),               # imports par compte et par minute
        # SEC-L59-09 : tableau et file de contributions plafonnés à part (leur JSON se déploie en ~20 fois plus d'objets Python)
        "max_workshop_mb": _env("ONTOFORGE_KRK_MAX_WORKSHOP_MB", 2),
        "max_snapshots_mb": _env("ONTOFORGE_KRK_MAX_SNAPSHOTS_MB", 10),   # L60 : instantanés de séance (8 Mo par projet en service)
    }


MB = 1024 * 1024
RATIO_FLOOR = 64 * 1024   # sous 64 Kio décompressés, le ratio n'est pas contrôlé (petits fichiers très répétitifs)


# ---- erreurs --------------------------------------------------------------------------------------------------------------------

class KrkError(Exception):
    """Refus lisible : code stable, message français et anglais, statut HTTP proposé."""

    def __init__(self, status: int, code: str, fr: str, en: str):
        super().__init__(fr)
        self.status, self.code, self.fr, self.en = status, code, fr, en


def _bad(code: str, fr: str, en: str, status: int = 422) -> KrkError:
    return KrkError(status, code, fr, en)


# ---- modèles des fichiers annexes (validation à l'import) -----------------------------------------------------------------------

_STRICT = ConfigDict(extra="forbid")


class SourceEntry(BaseModel):
    model_config = _STRICT
    text: str = Field(max_length=2_000_000)
    canon_etag: str = Field(pattern=r"^[0-9a-f]{16}$")


class OpsSnapshot(BaseModel):
    """Champs suivis par le journal d'opérations (``editing.ops.TRACKED``)."""
    model_config = ConfigDict(extra="forbid", populate_by_name=True)
    onto: Optional[OntoModel] = None
    view: Optional[ProjectView] = None
    perimeters: Optional[list[Perimeter]] = None
    shapes: Optional[ShapesModel] = None
    decisions: Optional[dict[str, dict[str, str]]] = None


class OpsEntry(BaseModel):
    model_config = _STRICT
    id: str = Field(max_length=40)
    ts: str = Field(max_length=40)
    label: str = Field(max_length=500)
    snapshot: OpsSnapshot


class OpsHistory(BaseModel):
    model_config = _STRICT
    undo: list[OpsEntry] = Field(default_factory=list, max_length=200)
    redo: list[OpsEntry] = Field(default_factory=list, max_length=200)


class ReleaseChange(BaseModel):
    model_config = _STRICT
    level: Literal["patch", "minor", "major"]
    change: str = Field(max_length=40)
    collection: str = Field(max_length=40)
    iri: Optional[str] = None
    field: Optional[str] = Field(default=None, max_length=80)
    replaced_by: Optional[list[str]] = None


class ReleaseRecord(BaseModel):
    """Entrée de ``releases.json`` (``api/releases.py`` : ``record`` + instantané de l'ontologie)."""
    model_config = _STRICT
    version: str = Field(pattern=r"^\d+\.\d+\.\d+$", max_length=40)
    at: str = Field(max_length=40)
    by: Optional[str] = Field(default=None, max_length=120)
    previous: Optional[str] = Field(default=None, max_length=40)
    proposed: Optional[str] = Field(default=None, max_length=40)
    level: Optional[Literal["patch", "minor", "major"]] = None
    counts: dict[str, int] = Field(default_factory=dict)
    version_iri: Optional[str] = None
    changes: list[ReleaseChange] = Field(default_factory=list, max_length=500)
    note: str = Field(default="", max_length=200_000)
    downgraded: Optional[bool] = None
    snapshot: OntoModel


class InboxTarget(BaseModel):
    model_config = _STRICT
    kind: Literal["term", "question"]
    id: str = Field(max_length=40)


class InboxItem(BaseModel):
    """Entrée de ``workshop-inbox.json`` (``workshop/inbox.py`` : ``contribute`` et ``decide``)."""
    model_config = _STRICT
    id: str = Field(max_length=40)
    kind: Literal["term", "question", "rule", "vote", "reaction"]
    session_id: Optional[str] = Field(default=None, max_length=40)
    author: str = Field(max_length=120)
    name: str = Field(default="", max_length=120)
    created_at: str = Field(max_length=40)
    status: Literal["pending", "accepted", "rejected", "counted"]
    text: Optional[str] = Field(default=None, max_length=4000)
    detail: Optional[str] = Field(default=None, max_length=4000)
    target: Optional[InboxTarget] = None
    reaction: Optional[Literal["agree", "disagree", "unclear", "important"]] = None
    decided_at: Optional[str] = Field(default=None, max_length=40)
    decided_by: Optional[str] = Field(default=None, max_length=120)
    reason: Optional[str] = Field(default=None, max_length=4000)
    result_id: Optional[str] = Field(default=None, max_length=40)


class LocalFile(BaseModel):
    model_config = _STRICT
    path: str
    name: str = Field(min_length=1, max_length=200)
    format: str = Field(default="", max_length=40)
    source: str = Field(default="upload", max_length=40)
    loaded_at: Optional[str] = Field(default=None, max_length=40)
    triples: int = Field(default=0, ge=0)

    @field_validator("path")
    @classmethod
    def _path(cls, v: str) -> str:
        if not LS_DATA_RE.match(v):
            raise ValueError("chemin de données invalide")
        return v


class LocalStoreMeta(BaseModel):
    model_config = _STRICT
    inference: Optional[Literal["rdfs", "owlrl", "both"]] = None
    files: list[LocalFile] = Field(default_factory=list, max_length=200)


class ContentEntry(BaseModel):
    model_config = _STRICT
    path: str = Field(max_length=200)
    kind: str = Field(max_length=40)
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    size: int = Field(ge=0)


class Manifest(BaseModel):
    """``manifest.json`` (version de format 1). Champs inconnus ignorés (un ajout compatible ne change pas la version)."""
    format: Literal["krk"]
    format_version: int
    ontoforge_version: str = Field(max_length=40)
    created_at: str = Field(max_length=40)
    exporter: dict[str, Any] = Field(default_factory=dict)
    project: dict[str, Any] = Field(default_factory=dict)
    options: dict[str, bool] = Field(default_factory=dict)
    contents: list[ContentEntry]
    excluded: list[dict[str, str]] = Field(default_factory=list)


_GENERATIONS = TypeAdapter(list[GenerationRecord])
_RELEASES = TypeAdapter(list[ReleaseRecord])
_SOURCES = TypeAdapter(dict[Literal["onto.ttl", "shapes.ttl"], SourceEntry])
_INBOX = TypeAdapter(list[InboxItem])


# ---- outils ---------------------------------------------------------------------------------------------------------------------

def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _sha(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def _json(obj: Any) -> bytes:
    return json.dumps(obj, ensure_ascii=False, indent=1).encode("utf-8")


def _version() -> str:
    from ..api.system import VERSION
    return VERSION


def _kind(path: str) -> str:
    if path == PROJECT:
        return "project"
    if path in ANNEX:
        return "annex"
    if path in (BOARD, INBOX, TEMPLATE, LOGO, SNAPSHOTS):
        return "workshop"
    if path == LS_META or LS_DATA_RE.match(path):
        return "local_store"
    if path in READABLE:
        return "readable"
    return "other"


def _annex_bytes(pid: str, name: str) -> Optional[bytes]:
    return fsutil.read_bytes(store.project_dir(pid) / name)   # L62 : écritures différées comprises


# ---- export ---------------------------------------------------------------------------------------------------------------------

def _reader_board(raw: bytes, me: Optional[str]) -> bytes:
    """Vue d'un lecteur : post-it du mur seulement (le bac de Krakie et les rejetés sont réservés au scribe), auteurs des gommettes
    d'autrui remplacés par un pseudonyme stable (la vue du tableau ne montre aux autres que des totaux)."""
    from ..workshop import board as bd
    b = bd.Board.model_validate_json(raw)
    b.notes = [n for n in b.notes if n.status == "wall"]
    alias: dict[str, str] = {}
    for d in b.dots:
        if d.author != me:
            d.author = alias.setdefault(d.author, f"participant-{len(alias) + 1}")
    return b.model_dump_json().encode("utf-8")


def export_archive(p: Project, *, role: str = "owner", user: Optional[str] = None, include_workshop: bool = True,
                   include_local_data: bool = True, requests_full: Optional[bool] = None) -> bytes:
    """Archive ``.krk`` du projet ``p`` vue par un compte de rôle ``role`` (owner, editor, reader).

    ``requests_full`` : demandes des participants en clair (auteurs compris). Par défaut : tout rôle sauf lecteur ; l'API
    le met à faux pour un éditeur qui ne tient pas la main (SEC-L60-03, même règle que ``GET …/requests``)."""
    if requests_full is None:
        requests_full = role != "reader"
    entries: dict[str, bytes] = {}
    proj = p if include_workshop else p.model_copy(update={"workshop": None})
    entries[PROJECT] = proj.model_dump_json(by_alias=True, indent=1).encode("utf-8")
    for path, name in ANNEX.items():
        if name == "llm-custom.json" and role != "owner":   # L90 (D-L90-08) : code exporté par le propriétaire ou un administrateur seulement
            continue
        raw = _annex_bytes(p.id, name)
        if raw is not None:
            if name == "llm-custom.json":   # L90 : code et réglages non secrets ; approbation, activation et comptes retirés
                from ..llmcustom import model as llm_custom
                raw = llm_custom.export_bytes(raw)
            entries[path] = raw
    if include_workshop:
        raw = _annex_bytes(p.id, "workshop-board.json")
        if raw:
            entries[BOARD] = _reader_board(raw, user) if role == "reader" else raw
        raw = _annex_bytes(p.id, "workshop-inbox.json")
        if raw and role != "reader":   # noms des votants et propositions d'autrui : réservés au scribe (SEC-L57-01)
            entries[INBOX] = raw
        from ..workshop import exports_template as tpl   # gabarit des exports : lisible de tout membre (GET …/exports/template)
        for path, name in ((TEMPLATE, tpl.SETTINGS_FILE), (LOGO, tpl.LOGO_FILE)):
            raw = _annex_bytes(p.id, name)
            if raw:
                entries[path] = raw
        from ..workshop import snapshots as sn   # L60 : lisibles de tout membre (GET …/snapshots), exportés pour tous
        raw = _annex_bytes(p.id, sn.FILE)
        if raw:
            entries[SNAPSHOTS] = raw
        from ..workshop import requests as rq   # L61 : demandes ; un lecteur ne voit en clair que les siennes
        raw = _annex_bytes(p.id, rq.FILE)
        if raw and raw.strip():   # SEC-L60-08 : fichier vide traité comme absent
            if requests_full:
                entries[REQUESTS] = raw
            else:
                try:
                    entries[REQUESTS] = rq.reader_bytes(raw, user)
                except ValueError:   # SEC-L60-08 : fichier illisible, refus clair au lieu d'une erreur 500
                    raise _bad("krk_requests_unreadable", "Les demandes des participants de ce projet sont illisibles : export impossible.",
                               "This project's participants' requests cannot be read: export impossible.", 409)
    if include_local_data:
        from ..localstore import store as ls
        data = ls.export_data(p.id)
        if data["files"]:
            rows = []
            for i, f in enumerate(data["files"]):
                path = f"local-store/data/{i:03d}.nt"
                entries[path] = f["nt"]
                rows.append({"path": path, **{k: f[k] for k in ("name", "format", "source", "loaded_at", "triples")}})
            entries[LS_META] = _json({"inference": data["inference"], "files": rows})
    for path, name in zip(READABLE, ("onto.ttl", "shapes.ttl")):
        raw = _annex_bytes(p.id, name)
        if raw is not None:
            entries[path] = raw
    manifest = {
        "format": FORMAT, "format_version": FORMAT_VERSION, "ontoforge_version": _version(), "created_at": _now(),
        "exporter": {"application": "OntoForge", "scope": "reader" if role == "reader" else "full"},   # aucune donnée personnelle
        "project": {"id": p.id, "name": p.name, "updated_at": p.updated_at},
        "options": {"workshop": include_workshop, "local_data": include_local_data},
        "contents": [{"path": k, "kind": _kind(k), "sha256": _sha(v), "size": len(v)} for k, v in entries.items()],
        "excluded": EXCLUDED,
    }
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        zf.writestr(MANIFEST, _json(manifest))
        for k, v in entries.items():
            zf.writestr(k, v)
    return buf.getvalue()


# ---- lecture sûre de l'archive --------------------------------------------------------------------------------------------------

_DRIVE = re.compile(r"^[A-Za-z]:")


def _check_name(name: str) -> None:
    if not name or len(name) > 200 or "\x00" in name or "\\" in name or name.startswith("/") or _DRIVE.match(name):
        raise _bad("krk_bad_path", f"Nom de fichier refusé dans l'archive : « {name[:80]} » (chemin absolu ou caractères interdits).",
                   f"File name refused in the archive: « {name[:80]} » (absolute path or forbidden characters).")
    if any(part in ("", ".", "..") for part in name.split("/")):
        raise _bad("krk_bad_path", f"Nom de fichier refusé dans l'archive : « {name[:80]} » (chemin relatif « .. » ou vide).",
                   f"File name refused in the archive: « {name[:80]} » (« .. » or empty path segment).")
    if name not in FIXED_PATHS and not LS_DATA_RE.match(name):
        raise _bad("krk_unknown_file", f"Fichier inattendu dans l'archive : « {name[:80]} ».", f"Unexpected file in the archive: « {name[:80]} ».")


def _read_entry(zf: zipfile.ZipFile, info: zipfile.ZipInfo, cap: int) -> bytes:
    """Lecture par blocs : la taille annoncée par l'en-tête n'est jamais crue (bombe de décompression)."""
    out = bytearray()
    with zf.open(info) as fh:
        while True:
            chunk = fh.read(65536)
            if not chunk:
                break
            out += chunk
            if len(out) > cap or len(out) > info.file_size:
                raise _bad("krk_too_big", "Archive refusée : un fichier dépasse la taille autorisée une fois décompressé.",
                           "Archive refused: a file exceeds the allowed size once decompressed.", 413)
    return bytes(out)


def read_archive(raw: bytes) -> tuple[dict[str, Any], dict[str, bytes]]:
    """Contrôles de sécurité et lecture en mémoire. Rend (manifeste brut, {chemin: octets}) ; ``KrkError`` sinon."""
    lim = limits()
    if len(raw) > lim["max_mb"] * MB:
        raise _bad("krk_too_big", f"Archive trop volumineuse (plafond {lim['max_mb']} Mo).", f"Archive too large (limit {lim['max_mb']} MB).", 413)
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw))
    except (zipfile.BadZipFile, OSError, ValueError):
        raise _bad("krk_not_zip", "Ce fichier n'est pas une archive .krk lisible (zip attendu).",
                   "This file is not a readable .krk archive (zip expected).") from None
    with zf:
        infos = zf.infolist()
        if len(infos) > lim["max_files"]:
            raise _bad("krk_too_many_files", f"Archive refusée : {len(infos)} fichiers (plafond {lim['max_files']}).",
                       f"Archive refused: {len(infos)} files (limit {lim['max_files']}).", 413)
        seen: set[str] = set()
        declared = 0
        for info in infos:
            _check_name(info.filename)
            if info.filename in seen:
                raise _bad("krk_duplicate", f"Fichier en double dans l'archive : « {info.filename} ».",
                           f"Duplicate file in the archive: « {info.filename} ».")
            seen.add(info.filename)
            if info.is_dir() or (info.external_attr >> 16) & 0o170000 in (0o120000, 0o040000):
                raise _bad("krk_symlink", f"Lien symbolique ou dossier refusé dans l'archive : « {info.filename} ».",
                           f"Symbolic link or directory refused in the archive: « {info.filename} ».")
            if info.flag_bits & 0x1:
                raise _bad("krk_encrypted", "Archive chiffrée refusée.", "Encrypted archive refused.")
            if info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                raise _bad("krk_compression", "Méthode de compression non prise en charge (stockée ou deflate attendue).",
                           "Unsupported compression method (stored or deflate expected).")
            if info.filename in (BOARD, INBOX) and info.file_size > lim["max_workshop_mb"] * MB:
                raise _bad("krk_too_big", f"Archive refusée : « {info.filename} » dépasse {lim['max_workshop_mb']} Mo décompressé.",
                           f"Archive refused: « {info.filename} » exceeds {lim['max_workshop_mb']} MB decompressed.", 413)
            if info.filename == SNAPSHOTS and info.file_size > lim["max_snapshots_mb"] * MB:
                raise _bad("krk_too_big", f"Archive refusée : « {info.filename} » dépasse {lim['max_snapshots_mb']} Mo décompressé.",
                           f"Archive refused: « {info.filename} » exceeds {lim['max_snapshots_mb']} MB decompressed.", 413)
            if info.file_size > lim["max_entry_mb"] * MB:
                raise _bad("krk_too_big", f"Archive refusée : « {info.filename} » dépasse {lim['max_entry_mb']} Mo décompressé.",
                           f"Archive refused: « {info.filename} » exceeds {lim['max_entry_mb']} MB decompressed.", 413)
            if info.file_size > RATIO_FLOOR and info.file_size > lim["max_ratio"] * max(1, info.compress_size):
                raise _bad("krk_ratio", "Archive refusée : taux de compression anormal (bombe de décompression ?).",
                           "Archive refused: abnormal compression ratio (decompression bomb?).", 413)
            declared += info.file_size
            if declared > lim["max_uncompressed_mb"] * MB:
                raise _bad("krk_too_big", f"Archive refusée : plus de {lim['max_uncompressed_mb']} Mo une fois décompressée.",
                           f"Archive refused: more than {lim['max_uncompressed_mb']} MB once decompressed.", 413)
        if MANIFEST not in seen:
            raise _bad("krk_no_manifest", "Archive .krk sans manifest.json : ce n'est pas un export OntoForge.",
                       "A .krk archive without manifest.json: this is not an OntoForge export.")
        files: dict[str, bytes] = {}
        total = 0
        try:
            for info in infos:
                cap = (lim["max_workshop_mb"] if info.filename in (BOARD, INBOX)
                       else lim["max_snapshots_mb"] if info.filename == SNAPSHOTS else lim["max_entry_mb"]) * MB
                b = _read_entry(zf, info, cap)
                total += len(b)
                if total > lim["max_uncompressed_mb"] * MB:
                    raise _bad("krk_too_big", f"Archive refusée : plus de {lim['max_uncompressed_mb']} Mo une fois décompressée.",
                               f"Archive refused: more than {lim['max_uncompressed_mb']} MB once decompressed.", 413)
                files[info.filename] = b
        except (zipfile.BadZipFile, EOFError, OSError, ValueError, NotImplementedError, RuntimeError) as exc:
            if isinstance(exc, KrkError):
                raise
            raise _bad("krk_corrupt", "Archive endommagée (contrôle d'intégrité du zip en échec).",
                       "Damaged archive (zip integrity check failed).") from None
    try:
        manifest = json.loads(files.pop(MANIFEST))
    except (ValueError, RecursionError, UnicodeDecodeError):
        raise _bad("krk_bad_manifest", "manifest.json illisible.", "Unreadable manifest.json.") from None
    if not isinstance(manifest, dict) or manifest.get("format") != FORMAT:
        raise _bad("krk_bad_manifest", "manifest.json : format « krk » attendu.", "manifest.json: format « krk » expected.")
    return manifest, files


# ---- migrations de format -------------------------------------------------------------------------------------------------------
# Version n -> n+1 : fonction (manifeste, fichiers) -> (manifeste, fichiers), appliquée AVANT la vérification des empreintes, qui
# porte alors sur les fichiers tels que la migration les rend (elle recalcule les empreintes de ce qu'elle réécrit). Aucune version
# antérieure à 1 n'a été publiée : la table est vide. Les anciens schémas du PROJET (phases L56/L57 de l'atelier...) sont migrés
# par les validateurs pydantic des modèles eux-mêmes, quelle que soit la version de format.
MIGRATIONS: dict[int, Callable[[dict[str, Any], dict[str, bytes]], tuple[dict[str, Any], dict[str, bytes]]]] = {}


def migrate(manifest: dict[str, Any], files: dict[str, bytes]) -> tuple[dict[str, Any], dict[str, bytes]]:
    v = manifest.get("format_version")
    if not isinstance(v, int) or isinstance(v, bool) or v < 1 and v not in MIGRATIONS:
        raise _bad("krk_bad_version", f"Version de format .krk inconnue : « {str(v)[:20]} ».", f"Unknown .krk format version: « {str(v)[:20]} ».")
    if v > FORMAT_VERSION:
        raise _bad("krk_future_version",
                   f"Cette archive utilise la version de format {v}, plus récente que celle que cette instance sait lire ({FORMAT_VERSION}). "
                   f"Mettez OntoForge à jour (archive produite par OntoForge {str(manifest.get('ontoforge_version'))[:20]}).",
                   f"This archive uses format version {v}, newer than this instance can read ({FORMAT_VERSION}). "
                   f"Update OntoForge (archive produced by OntoForge {str(manifest.get('ontoforge_version'))[:20]}).")
    while v < FORMAT_VERSION:
        step = MIGRATIONS.get(v)
        if step is None:
            raise _bad("krk_bad_version", f"Version de format .krk {v} : aucune migration connue.", f"Format version {v}: no known migration.")
        manifest, files = step(manifest, files)
        v += 1
        manifest["format_version"] = v
    return manifest, files


# ---- validation -----------------------------------------------------------------------------------------------------------------

_BIDI = set("‪‫‬‭‮⁦⁧⁨⁩‎‏؜")


def _bad_char(s: str) -> bool:
    for ch in s:
        if ch in "\t\n\r":
            continue
        if ch in _BIDI or unicodedata.category(ch) in ("Cc", "Cs") or ch in ("￾", "￿"):
            return True
    return False


def _check_texts(obj: Any, where: str, depth: int = 0) -> None:
    """Atelier : mêmes interdits que la saisie (``workshop.service.clean``) : caractères de contrôle et de bidirectionnalité."""
    if depth > 40:
        raise _bad("krk_invalid", f"{where} : structure trop profonde.", f"{where}: structure too deep.")
    if isinstance(obj, str):
        if _bad_char(obj):
            raise _bad("krk_invalid", f"{where} : caractère de contrôle ou de bidirectionnalité refusé.",
                       f"{where}: control or bidirectional character refused.")
    elif isinstance(obj, dict):
        for k, v in obj.items():
            _check_texts(k, where, depth + 1)
            _check_texts(v, where, depth + 1)
    elif isinstance(obj, list):
        for v in obj:
            _check_texts(v, where, depth + 1)


def _invalid(path: str, exc: Exception) -> KrkError:
    if isinstance(exc, ValidationError):
        e = exc.errors()[0] if exc.errors() else {}
        loc = ".".join(str(x) for x in e.get("loc", ()))[:120]
        why = str(e.get("msg", ""))[:160]
    else:
        loc, why = "", (str(exc).splitlines() or [exc.__class__.__name__])[0][:160]
    return _bad("krk_invalid", f"« {path} » ne respecte pas le modèle attendu ({loc} : {why}).",
                f"« {path} » does not match the expected model ({loc}: {why}).")


@dataclass
class Bundle:
    """Contenu validé d'une archive : seuls ces objets sont écrits (jamais les octets de l'archive)."""
    manifest: Manifest
    project: Project
    annex: dict[str, bytes] = field(default_factory=dict)          # nom du fichier annexe -> contenu réécrit
    board: Any = None                                              # workshop.board.Board
    inbox: Optional[list[dict[str, Any]]] = None
    template: Optional[dict[str, Any]] = None                      # réglages du gabarit des exports (validés à l'écriture)
    snapshots: Any = None                                          # workshop.snapshots.Store (L60)
    requests: Any = None                                           # workshop.requests.RequestStore (L61)
    logo: Optional[bytes] = None                                   # logo RÉ-ENCODÉ par exports_template.sanitize_logo
    local_files: list[dict[str, Any]] = field(default_factory=list)
    local_inference: Optional[str] = None


def _ws_limits(p: Project) -> None:
    from ..workshop import service as ws
    w = p.workshop
    if w is None:
        return
    from ..workshop import disagreements as dz
    if len(w.disagreements) > dz.MAX:
        raise _bad("krk_invalid", f"Atelier : trop de désaccords (plafond {dz.MAX}).", f"Workshop: too many disagreements (limit {dz.MAX}).")
    for key in ("sessions", "glossary", "questions", "open_points", "rules", "data_sources"):
        if len(getattr(w, key)) > ws.LIMITS[key]:
            raise _bad("krk_invalid", f"Atelier : trop d'éléments « {key} » (plafond {ws.LIMITS[key]}).",
                       f"Workshop: too many « {key} » items (limit {ws.LIMITS[key]}).")
    if len(w.settings.classification_levels) > ws.LIMITS["classification_levels"]:
        raise _bad("krk_invalid", "Atelier : trop de niveaux de classification.", "Workshop: too many classification levels.")
    bad = ws.agenda_problems(w) or ws.lifecycle_problems(w)   # L60 : déroulé et cycles de vie, bornes de saisie rejouées
    if bad:
        raise _bad("krk_invalid", f"Atelier : « {bad} » hors des bornes de saisie.", f"Workshop: « {bad} » outside the input bounds.")


def validate(manifest_raw: dict[str, Any], files: dict[str, bytes]) -> Bundle:
    try:
        manifest = Manifest.model_validate(manifest_raw)
    except ValidationError as exc:
        raise _invalid(MANIFEST, exc) from None
    listed = {c.path: c for c in manifest.contents}
    if len(listed) != len(manifest.contents):
        raise _bad("krk_bad_manifest", "manifest.json : fichier listé deux fois.", "manifest.json: file listed twice.")
    if set(listed) != set(files):
        missing, extra = sorted(set(listed) - set(files)), sorted(set(files) - set(listed))
        raise _bad("krk_contents", f"Contenu différent du manifeste (manquants : {missing[:5]}, non déclarés : {extra[:5]}).",
                   f"Contents differ from the manifest (missing: {missing[:5]}, undeclared: {extra[:5]}).")
    for path, b in files.items():
        if len(b) != listed[path].size or _sha(b) != listed[path].sha256:
            raise _bad("krk_checksum", f"Empreinte SHA-256 incorrecte pour « {path} » : archive altérée ou endommagée.",
                       f"Wrong SHA-256 checksum for « {path} »: the archive was altered or damaged.")
    if PROJECT not in files:
        raise _bad("krk_contents", "Archive sans project.json.", "Archive without project.json.")
    try:
        project = Project.model_validate_json(files[PROJECT])
    except (ValidationError, ValueError) as exc:
        raise _invalid(PROJECT, exc) from None
    if project.workshop is not None:
        _check_texts(project.workshop.model_dump(mode="json"), PROJECT)
        _ws_limits(project)
    b = Bundle(manifest=manifest, project=project)
    for path, name in ANNEX.items():
        if path not in files:
            continue
        raw = files[path]
        try:
            b.annex[name] = _annex(path, raw)
        except KrkError:
            raise
        except Exception as exc:  # noqa: BLE001 — tout échec d'analyse (pydantic, rdflib BadSyntax, UTF-8...) : fichier refusé
            raise _invalid(path, exc) from None
    if BOARD in files:
        from ..workshop import board as bd
        try:
            board = bd.Board.model_validate_json(files[BOARD])
        except (ValidationError, ValueError) as exc:
            raise _invalid(BOARD, exc) from None
        for key in ("notes", "groups", "links", "dots"):
            if len(getattr(board, key)) > bd.LIMITS[key]:
                raise _bad("krk_invalid", f"Tableau blanc : trop d'éléments « {key} ».", f"Whiteboard: too many « {key} » items.")
        _check_texts(board.model_dump(mode="json"), BOARD)
        bad = bd.input_problems(board)   # SEC-L59-10 : bornes de saisie du mur rejouées
        if bad:
            raise _bad("krk_invalid", f"Tableau blanc : « {bad} » hors des bornes de saisie.", f"Whiteboard: « {bad} » outside the input bounds.")
        b.board = board
    if INBOX in files:
        from ..workshop import inbox as ib
        try:
            d = json.loads(files[INBOX])
            if not isinstance(d, dict) or set(d) != {"items"}:
                raise ValueError("objet {items: [...]} attendu")
            items = _INBOX.validate_python(d["items"])
        except (ValidationError, ValueError, RecursionError) as exc:
            raise _invalid(INBOX, exc) from None
        if len(items) > ib.LIMITS["total"]:
            raise _bad("krk_invalid", "File de contributions : trop d'éléments.", "Contribution queue: too many items.")
        b.inbox = [x.model_dump(mode="json", exclude_unset=True) for x in items]
        _check_texts(b.inbox, INBOX)
        bad = ib.input_problems(b.inbox)   # SEC-L59-10
        if bad:
            raise _bad("krk_invalid", f"File de contributions : « {bad} » hors des bornes de saisie.",
                       f"Contribution queue: « {bad} » outside the input bounds.")
    if SNAPSHOTS in files:   # L60 : instantanés de séance, modèle validé et bornes rejouées
        from ..workshop import snapshots as sn
        try:
            st = sn.Store.model_validate_json(files[SNAPSHOTS])
        except (ValidationError, ValueError) as exc:
            raise _invalid(SNAPSHOTS, exc) from None
        _check_texts(st.model_dump(mode="json"), SNAPSHOTS)
        bad = sn.problems(st, project.workshop)
        if bad:
            raise _bad("krk_invalid", f"Instantanés : « {bad} » hors des bornes.", f"Snapshots: « {bad} » outside the bounds.")
        b.snapshots = st
    if REQUESTS in files:   # L61 : demandes des participants, modèle validé et bornes rejouées
        from ..workshop import requests as rq
        try:
            rs = rq.RequestStore.model_validate_json(files[REQUESTS])
        except (ValidationError, ValueError) as exc:
            raise _invalid(REQUESTS, exc) from None
        _check_texts(rs.model_dump(mode="json"), REQUESTS)
        bad = rq.problems(rs, project.workshop)
        if bad:
            raise _bad("krk_invalid", f"Demandes des participants : « {bad} » hors des bornes.",
                       f"Participants' requests: « {bad} » outside the bounds.")
        b.requests = rs
    if TEMPLATE in files or LOGO in files:
        from ..workshop import exports_template as tpl
        if TEMPLATE in files:
            try:
                t = json.loads(files[TEMPLATE])
            except (ValueError, RecursionError, UnicodeDecodeError) as exc:
                raise _invalid(TEMPLATE, exc) from None
            if not isinstance(t, dict) or set(t) - set(tpl.DEFAULTS):
                raise _bad("krk_invalid", f"« {TEMPLATE} » : réglages du gabarit inattendus.", f"« {TEMPLATE} »: unexpected template settings.")
            b.template = t
        if LOGO in files:
            try:
                b.logo, _ = tpl.sanitize_logo(files[LOGO])   # décodé, borné, ré-encodé : jamais gardé tel quel
            except tpl.TemplateError as exc:
                raise _bad("krk_invalid", f"« {LOGO} » : logo refusé ({exc.code}).", f"« {LOGO} »: logo refused ({exc.code}).") from None
    if LS_META in files:
        try:
            meta = LocalStoreMeta.model_validate_json(files[LS_META])
        except (ValidationError, ValueError) as exc:
            raise _invalid(LS_META, exc) from None
        paths = [f.path for f in meta.files]
        data_paths = sorted(p for p in files if LS_DATA_RE.match(p))
        if len(set(paths)) != len(paths) or sorted(paths) != data_paths:
            raise _bad("krk_contents", "local-store/meta.json ne correspond pas aux fichiers de données.",
                       "local-store/meta.json does not match the data files.")
        b.local_files = [{**f.model_dump(exclude={"path"}), "nt": files[f.path]} for f in meta.files]
        b.local_inference = meta.inference
    elif any(LS_DATA_RE.match(p) for p in files):
        raise _bad("krk_contents", "Données du triplestore sans local-store/meta.json.", "Triplestore data without local-store/meta.json.")
    return b


def _annex(path: str, raw: bytes) -> bytes:
    """Valide un fichier annexe et rend son contenu RÉÉCRIT depuis les objets validés."""
    name = ANNEX[path]
    if name == "data.ttl":
        text = raw.decode("utf-8")
        from ..io import safe_parse
        import rdflib
        safe_parse.parse_into(rdflib.Graph(), text, "turtle")   # refus d'un Turtle illisible ; aucun accès réseau
        return text.encode("utf-8")
    if name == "editor-sources.json":
        from ..editing import files as fm
        entries = _SOURCES.validate_json(raw)
        for k, e in entries.items():
            g, diags = fm.syntax_diagnostics(e.text)
            if g is None:
                raise _bad("krk_invalid", f"« {path} » : le texte source de {k} n'est pas du Turtle valide.",
                           f"« {path} »: the source text of {k} is not valid Turtle.")
        return json.dumps({k: e.model_dump() for k, e in entries.items()}, ensure_ascii=False).encode("utf-8")
    if name == "ops-history.json":
        h = OpsHistory.model_validate_json(raw)
        out = {"undo": [_ops_entry(e) for e in h.undo], "redo": [_ops_entry(e) for e in h.redo]}
        return json.dumps(out, ensure_ascii=False).encode("utf-8")
    if name == "generations.json":
        rows = _GENERATIONS.validate_json(raw)
        if len(rows) > 50:
            raise ValueError("plus de 50 générations")
        return json.dumps([r.model_dump(mode="json") for r in rows], ensure_ascii=False, indent=2).encode("utf-8")
    if name in ("releases.json", "releases-undone.json"):
        rows = _RELEASES.validate_json(raw)
        if len(rows) > 30:
            raise ValueError("plus de 30 versions")
        return json.dumps([r.model_dump(mode="json", exclude_unset=True) for r in rows], ensure_ascii=False, indent=1).encode("utf-8")
    if name == "llm-custom.json":   # L90 : modèle complet, plafonds ; réécrit sans approbation et éteint (D-L90-06)
        from ..llmcustom import model as llm_custom
        return llm_custom.import_bytes(raw)
    if name == "queries.json":
        from ..queries.saved import SavedQuery
        rows = TypeAdapter(list[SavedQuery]).validate_json(raw)
        if len(rows) > 1000:
            raise ValueError("plus de 1000 requêtes")
        return json.dumps([r.model_dump(mode="json") for r in rows], ensure_ascii=False, indent=2).encode("utf-8")
    raise ValueError(f"fichier annexe inconnu : {name}")


def _ops_entry(e: OpsEntry) -> dict[str, Any]:
    snap: dict[str, Any] = {}
    s = e.snapshot
    for k in s.model_fields_set:
        v = getattr(s, k)
        if v is None:
            continue
        if k == "perimeters":
            snap[k] = [x.model_dump(mode="json") for x in v]
        elif k == "decisions":
            snap[k] = v
        else:
            snap[k] = v.model_dump(mode="json", by_alias=True)
    return {"id": e.id, "ts": e.ts, "label": e.label, "snapshot": snap}


# ---- écriture du nouveau projet -------------------------------------------------------------------------------------------------

def _claim(pid: str, name: str) -> str:
    """Réserve un identifiant de projet libre (création atomique du dossier) : l'identifiant d'origine s'il est libre, sinon un neuf."""
    root = store.projects_dir()
    root.mkdir(parents=True, exist_ok=True)
    cand = pid if store.ID_RE.match(pid or "") else store.new_id(name)
    for _ in range(50):
        try:
            (root / cand).mkdir(exist_ok=False)
            return cand
        except FileExistsError:
            cand = store.new_id(name)
    raise _bad("krk_id", "Impossible de réserver un identifiant de projet.", "Could not reserve a project id.", 500)


def import_archive(raw: bytes, *, owner: Optional[str] = None, include_workshop: bool = True,
                   include_local_data: bool = True) -> dict[str, Any]:
    """Crée un nouveau projet depuis une archive ``.krk``. Rend ``{project, warnings, source}``. Tout ou rien : en cas d'échec,
    le dossier du nouveau projet est supprimé."""
    manifest_raw, files = read_archive(raw)
    manifest_raw, files = migrate(manifest_raw, files)
    b = validate(manifest_raw, files)
    p = b.project
    original = p.id
    if not include_workshop:
        p.workshop = None
    warnings: list[dict[str, str]] = []
    if p.workshop is not None and p.workshop.settings.ai_enabled:   # SEC-L59-05 : activer l'IA reste un geste humain sur le projet importé
        p.workshop.settings.ai_enabled = False
        warnings.append({"code": "krk_ai_reset", "message": "Rôles de Krakie avec IA éteints dans le projet importé : à réactiver par le BA si besoin."})
    pid = _claim(original, p.name)
    p.id = pid
    try:
        store.save(p, touch=False)
        for name, content in b.annex.items():
            store.write_file(pid, name, content)
        if include_workshop and p.workshop is not None:
            if b.board is not None:
                from ..workshop import board as bd
                bd.save(pid, b.board)
            if b.inbox is not None:
                from ..workshop import inbox as ib
                store.write_file(pid, ib.FILE, json.dumps({"items": b.inbox}, ensure_ascii=False))
            if b.snapshots is not None:
                from ..workshop import snapshots as sn
                sn.save(pid, b.snapshots)
            if b.requests is not None:
                from ..workshop import requests as rq
                rq.save(pid, b.requests)
        if include_workshop and (b.template is not None or b.logo is not None):
            from ..workshop import exports_template as tpl
            if b.template is not None:
                try:
                    tpl.update_settings(pid, b.template)   # mêmes contrôles que PUT …/exports/template
                except tpl.TemplateError as exc:
                    raise _bad("krk_invalid", f"« {TEMPLATE} » : réglage refusé ({exc.code}).", f"« {TEMPLATE} »: setting refused ({exc.code}).") from None
            if b.logo is not None:
                store.write_file(pid, tpl.LOGO_FILE, b.logo)
        if owner:
            from ..collab import access
            access.init_project(pid, owner)
        if include_local_data and b.local_files:
            from ..localstore import store as ls
            try:
                ls.restore_data(pid, p, b.local_files)
            except ls.StoreError as exc:
                raise KrkError(exc.status if exc.status >= 400 else 422, "krk_local_data",
                               f"Jeux de données du triplestore local non rechargés : {exc}. Réimportez sans les jeux locaux, ou relevez "
                               "les plafonds ONTOFORGE_LOCAL_STORE_* de cette instance.",
                               f"Local triplestore data sets not reloaded: {exc}. Import again without local data sets, or raise this "
                               "instance's ONTOFORGE_LOCAL_STORE_* limits.") from None
            if b.local_inference:
                try:
                    ls.refresh(pid, p, b.local_inference)
                except ls.StoreError as exc:
                    warnings.append({"code": "krk_inference", "message": str(exc)[:300]})
    except BaseException:
        _rollback(pid)
        raise
    if b.local_files and not include_local_data:
        warnings.append({"code": "krk_local_data_skipped", "message": f"{len(b.local_files)} jeu(x) de données non rechargé(s) (option)."})
    if "llm-custom.json" in b.annex:   # L90 (D-L90-06) : le code arrivé avec le projet reste inactif jusqu'à l'approbation d'un administrateur
        warnings.append({"code": "krk_llm_custom_pending",
                         "message": "Fournisseurs LLM par code importés INACTIFS : un administrateur de cette instance doit relire le code, "
                                    "l'approuver puis l'activer (Paramètres > LLM)."})
    if pid != original:
        warnings.append({"code": "krk_id_changed", "message": f"Identifiant « {original[:80]} » déjà pris : nouveau projet « {pid} »."})
    return {"project": p, "warnings": warnings,
            "source": {"format_version": b.manifest.format_version, "ontoforge_version": b.manifest.ontoforge_version,
                       "created_at": b.manifest.created_at, "original_id": original, "scope": str(b.manifest.exporter.get("scope", ""))[:20]}}


def _rollback(pid: str) -> None:
    try:
        from ..localstore import store as ls
        ls.clear(pid)
    except Exception:  # noqa: BLE001
        pass
    store.remove_dir(store.project_dir(pid), ignore_errors=True)   # L62 : écritures différées abandonnées
