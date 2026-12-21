"""Stockage fichier des projets OntoForge.

Disposition : ``$ONTOFORGE_DATA/projects/<id>/`` (défaut ``./data``) contenant
``project.json`` (Project pydantic, source de vérité), ``decisions.json`` (copie lisible des arbitrages)
et, quand les modules d'export existent, ``onto.ttl`` / ``shapes.ttl`` réécrits à chaque sauvegarde.
Écritures atomiques (fichier temporaire + ``os.replace``).
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import shutil
import tempfile
import threading
import unicodedata
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from .. import fsutil
from ..core.project import Project

log = logging.getLogger(__name__)

ID_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,80}\Z")   # \Z (L94, SEC-L93-05) : « $ » accepte un saut de ligne final
DEFERRED_RE = re.compile(r"^(workshop-[a-z-]+|ops-history)\.json$")   # L62 : annexes de l'atelier en écriture différée (fsutil.deferred_write)


class ProjectNotFound(KeyError):
    """Projet inconnu (ou identifiant invalide)."""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def data_dir() -> Path:
    return Path(os.environ.get("ONTOFORGE_DATA", "./data"))


def projects_dir() -> Path:
    return data_dir() / "projects"


def slugify(text: str, max_len: int = 40) -> str:
    norm = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii").lower()
    slug = re.sub(r"[^a-z0-9]+", "-", norm).strip("-")[:max_len].strip("-")
    return slug or "projet"


def new_id(name: str) -> str:
    return f"{slugify(name)}-{uuid.uuid4().hex[:6]}"


def project_dir(project_id: str) -> Path:
    if not ID_RE.match(project_id or ""):
        raise ProjectNotFound(project_id)
    return projects_dir() / project_id


def _atomic_write(path: Path, content: str | bytes) -> None:
    """Écriture atomique (fichier temporaire + renommage), compatible avec un montage Cloud Storage FUSE : voir ``fsutil``."""
    fsutil.atomic_write(path, content)


# ---- API du module (CONTRACTS.md §1) -------------------------------------------------------

def list_projects() -> list[Project]:
    root = projects_dir()
    if not root.is_dir():
        return []
    out: list[Project] = []
    for d in sorted(root.iterdir()):
        pj = d / "project.json"
        if d.is_dir() and pj.is_file():
            try:
                out.append(_parse(pj))
            except Exception as exc:  # projet corrompu : on le signale sans casser la liste
                log.warning("project.json illisible dans %s : %s", d, exc)
    out.sort(key=lambda p: p.updated_at, reverse=True)
    return out


def get(project_id: str) -> Project:
    pj = project_dir(project_id) / "project.json"
    raw = fsutil.read_text(pj)   # L62 : relu sur le disque seulement s'il a changé (cache par signature, écriture traversante)
    if raw is None:
        raise ProjectNotFound(project_id)
    return Project.model_validate_json(raw)


# L62 : projet partagé en LECTURE SEULE par signature de project.json (écritures différées comprises). Une requête de lecture de
# l'atelier analysait tout project.json (ontologie comprise) à chaque appel ; le front en enchaîne trois par geste.
_shared: dict[str, tuple[tuple, Project]] = {}
_shared_lock = threading.Lock()
SHARED_MAX = 16


def get_shared(project_id: str) -> Project:
    """Le projet, instance PARTAGÉE entre requêtes : à ne jamais modifier ni sauvegarder (``get`` pour écrire)."""
    pj = project_dir(project_id) / "project.json"
    sig = fsutil.signature(pj)
    if sig is None:
        raise ProjectNotFound(project_id)
    with _shared_lock:
        hit = _shared.get(project_id)
        if hit is not None and hit[0] == sig:
            return hit[1]
    p = get(project_id)
    with _shared_lock:
        _shared[project_id] = (sig, p)
        while len(_shared) > SHARED_MAX:
            _shared.pop(next(iter(_shared)))
    return p


def _parse(pj: Path) -> Project:
    raw = fsutil.read_text(pj)
    if raw is None:
        raise FileNotFoundError(str(pj))
    return Project.model_validate_json(raw)


def exists(project_id: str) -> bool:
    try:
        return fsutil.exists(project_dir(project_id) / "project.json")
    except ProjectNotFound:
        return False


def create(name: str, description: str = "", **fields) -> Project:
    """Construit un nouveau projet (non sauvegardé) avec id et horodatages."""
    ts = now_iso()
    pid = new_id(name)
    while exists(pid):
        pid = new_id(name)
    if "mapping_options" not in fields:  # L64 (D-L64-01) : un nouveau projet a des noms ASCII translittérés
        from ..core.project import MappingOptions
        fields["mapping_options"] = MappingOptions(ascii_names=True)
    return Project(id=pid, name=name, description=description, created_at=ts, updated_at=ts, **fields)


# L62 : empreinte des fichiers dérivés (decisions.json, onto.ttl, shapes.ttl) déjà écrits par ce processus, par projet. Une
# sauvegarde qui ne change ni l'ontologie, ni les formes, ni les arbitrages (atelier, réglages) ne les réécrit plus : avant,
# chaque clic de l'atelier sérialisait l'ontologie en Turtle et écrivait quatre fichiers.
_side_sig: dict[str, dict[str, str]] = {}
_side_lock = threading.Lock()


def _digest(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _side_changed(pid: str, d: Path, name: str, sig: str) -> bool:
    with _side_lock:
        known = _side_sig.get(pid, {}).get(name)
    # L63 : signature connue et identique = fichier écrit par ce processus depuis son démarrage : pas de ``stat`` à chaque écriture
    # (un fichier dérivé effacé à la main est réécrit au prochain changement, ou au redémarrage)
    return known != sig


def _side_written(pid: str, name: str, sig: str) -> None:
    with _side_lock:
        _side_sig.setdefault(pid, {})[name] = sig


def _side_write(path: Path, content: str) -> None:
    """L63 (D-L63-03) : fichiers dérivés (decisions.json, onto.ttl, shapes.ttl) en écriture regroupée quand le projet existe
    déjà : écrits en parallèle avec project.json, toujours sur le disque avant la réponse (avant : l'un après l'autre)."""
    if fsutil.exists(path.parent / "project.json"):
        fsutil.deferred_write(path, content)
    else:
        _atomic_write(path, content)


def save(project: Project, touch: bool = True) -> Project:
    d = project_dir(project.id)
    if touch:
        project.updated_at = now_iso()
    pj = d / "project.json"
    body = project.model_dump_json(by_alias=True, indent=2)
    if fsutil.exists(pj):
        fsutil.deferred_write(pj, body)   # L62 : écriture différée (lue aussitôt par ce processus, sur le disque juste après)
    else:
        _atomic_write(pj, body)           # création : sur le disque avant de répondre (le projet existe pour tout le monde)
    dec = json.dumps(project.decisions, indent=2, ensure_ascii=False)
    sig = _digest(dec)
    if _side_changed(project.id, d, "decisions.json", sig):
        _side_write(d / "decisions.json", dec)
        _side_written(project.id, "decisions.json", sig)
    _export_side_files(project, d)
    return project


def delete(project_id: str) -> Project:
    p = get(project_id)
    with _shared_lock:
        _shared.pop(project_id, None)
    remove_dir(project_dir(project_id))
    with _side_lock:
        _side_sig.pop(project_id, None)
    try:  # triplestore hors du dossier du projet (ONTOFORGE_LOCAL_STORE_DIR) : nettoyage au mieux
        from ..localstore import store as _ls
        _ls.purge(project_id)
    except Exception:  # noqa: BLE001
        pass
    return p


def remove_dir(d: Path, ignore_errors: bool = False) -> None:
    """Supprime le dossier d'un projet. L62 : ses écritures différées en attente sont abandonnées ; une écriture déjà en cours
    peut poser un fichier temporaire pendant la suppression, d'où un second essai."""
    import time
    fsutil.forget(d)
    try:
        shutil.rmtree(d)
    except FileNotFoundError:
        pass
    except OSError:
        time.sleep(0.2)
        fsutil.forget(d)
        shutil.rmtree(d, ignore_errors=ignore_errors)
    fsutil.forget(d)


def write_file(project_id: str, name: str, content: str | bytes) -> Path:
    """Fichier annexe du projet (ex. ``data.ttl`` d'un exemple)."""
    if "/" in name or "\\" in name or name.startswith("."):
        raise ValueError(f"nom de fichier invalide : {name}")
    path = project_dir(project_id) / name
    if isinstance(content, str) and DEFERRED_RE.match(name):
        fsutil.deferred_write(path, content)   # L62 : fichiers annexes de l'atelier, écrits à chaque clic
    else:
        _atomic_write(path, content)
    return path


def read_file(project_id: str, name: str) -> Optional[str]:
    return fsutil.read_text(project_dir(project_id) / name)   # L62 : cache par signature


def _export_side_files(project: Project, d: Path) -> None:
    """onto.ttl / shapes.ttl : import paresseux, ignoré si le module d'export n'existe pas encore."""
    try:
        from ..io.rdf_export import serialize
    except ImportError:
        serialize = None
    if serialize is not None:
        sig = _digest(project.onto.model_dump_json(by_alias=True))
        if _side_changed(project.id, d, "onto.ttl", sig):
            try:
                _side_write(d / "onto.ttl", serialize(project.onto, "turtle"))
                _side_written(project.id, "onto.ttl", sig)
            except Exception as exc:
                log.warning("export onto.ttl échoué pour %s : %s", project.id, exc)
    try:
        from ..shacl.export_shapes import serialize_shapes
    except ImportError:
        serialize_shapes = None
    if serialize_shapes is not None:
        sig = _digest(project.shapes.model_dump_json(by_alias=True))
        if _side_changed(project.id, d, "shapes.ttl", sig):
            try:
                _side_write(d / "shapes.ttl", serialize_shapes(project.shapes, "turtle"))
                _side_written(project.id, "shapes.ttl", sig)
            except Exception as exc:
                log.warning("export shapes.ttl échoué pour %s : %s", project.id, exc)
