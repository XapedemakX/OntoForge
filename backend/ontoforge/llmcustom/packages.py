"""Packages Python des fournisseurs par code (L90, D-L90-05).

Dossier de l'instance : ``$ONTOFORGE_CUSTOM_LLM_PACKAGES`` ou ``$ONTOFORGE_DATA/llm-packages`` :

- ``site/`` : cible de ``pip install --target`` ; AJOUTÉ EN FIN de ``sys.path`` (``activate``) : un package de l'application
  (fastapi, pydantic...) l'emporte toujours sur un homonyme installé ici ;
- ``uploads/`` : roues ``.whl`` téléversées par un administrateur (SHA-256 gardé et affiché) ;
- ``packages.json`` : liste demandée, fichiers téléversés, dernière installation (qui, quand, résultat).

Deux voies, réservées aux administrateurs (routes ``/api/admin``) et en roues SEULEMENT (décision de Jerem, D-L90-05 révisé) :
liste (``install_list`` : noms PyPI avec version facultative, sans URL, option ni chemin ; ``--only-binary=:all:``, donc aucun
``setup.py`` exécuté à l'installation ; pip vérifie l'empreinte de chaque fichier quand l'index la donne dans le lien, et le
rapport d'installation ``--report`` garde ces empreintes, affichées dans ``last.files``) et téléversement (``save_upload`` puis
``install_uploads`` : ``.whl`` seulement, ``--no-index --only-binary=:all: --find-links uploads/``, hors réseau ; une archive
source ``.tar.gz`` est refusée au téléversement). pip tourne dans un processus fils, environnement minimal (aucune clé d'OntoForge).
Un package déjà importé n'est rechargé qu'au redémarrage du serveur.
"""
from __future__ import annotations

import hashlib
import importlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import zipfile
from email.parser import HeaderParser
from pathlib import Path
from typing import Any

REQ_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98}[A-Za-z0-9])?(?:\[[A-Za-z0-9._,-]{1,80}\])?"
                    r"(?:\s*(?:==|>=|<=|~=|!=|<|>)\s*[A-Za-z0-9.*+!_-]{1,40}(?:\s*,\s*(?:==|>=|<=|~=|!=|<|>)\s*[A-Za-z0-9.*+!_-]{1,40}){0,3})?$")
UPLOAD_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._+-]{0,150}\.whl$")   # roues seulement : une archive source exécute son code à l'installation
MAX_REQS = 30
_lock = threading.Lock()


class PackageError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


def _env_int(name: str, default: int, lo: int, hi: int) -> int:
    from .model import _env_int as f
    return f(name, default, lo, hi)


def upload_max() -> int:
    """Taille maximale d'un fichier téléversé (``ONTOFORGE_CUSTOM_LLM_UPLOAD_MAX``, 50 Mo par défaut, bornée [1 Mo, 500 Mo])."""
    return _env_int("ONTOFORGE_CUSTOM_LLM_UPLOAD_MAX", 50 << 20, 1 << 20, 500 << 20)


def install_timeout() -> int:
    return _env_int("ONTOFORGE_CUSTOM_LLM_PIP_TIMEOUT", 300, 30, 1800)


def root() -> Path:
    v = os.environ.get("ONTOFORGE_CUSTOM_LLM_PACKAGES", "").strip()
    if v:
        return Path(v)
    from ..settings import crypto
    return crypto.data_dir() / "llm-packages"


def site_dir() -> Path:
    return root() / "site"


def uploads_dir() -> Path:
    return root() / "uploads"


def _state_path() -> Path:
    return root() / "packages.json"


def activate() -> None:
    """Rend les packages installés importables par le code des fournisseurs (fin de ``sys.path``)."""
    s = str(site_dir())
    if site_dir().is_dir() and s not in sys.path:
        sys.path.append(s)
        importlib.invalidate_caches()


def _state() -> dict[str, Any]:
    try:
        d = json.loads(_state_path().read_text(encoding="utf-8"))
        return d if isinstance(d, dict) else {}
    except (OSError, ValueError):
        return {}


def _save_state(d: dict[str, Any]) -> None:
    from .. import fsutil
    root().mkdir(parents=True, exist_ok=True)
    fsutil.atomic_write(_state_path(), json.dumps(d, ensure_ascii=False, indent=1), mode=0o600, prefix=".packages-")


def installed() -> list[dict[str, str]]:
    """Liste figée : nom et version de chaque distribution présente dans ``site/`` (lue dans ``*.dist-info/METADATA``)."""
    out = []
    d = site_dir()
    if not d.is_dir():
        return out
    for info in sorted(d.glob("*.dist-info")):
        try:
            meta = HeaderParser().parsestr((info / "METADATA").read_text(encoding="utf-8", errors="replace"))
            out.append({"name": str(meta.get("Name") or info.name.split("-")[0]), "version": str(meta.get("Version") or "")})
        except OSError:
            continue
    return out


def view() -> dict[str, Any]:
    st = _state()
    return {"requirements": st.get("requirements", []), "uploads": st.get("uploads", []), "installed": installed(),
            "last": st.get("last"), "busy": _lock.locked(), "dir": "llm-packages", "upload_max": upload_max()}


def check_requirements(lines: list[str]) -> list[str]:
    out: list[str] = []
    for raw in lines:
        x = str(raw).strip()
        if not x or x.startswith("#"):
            continue
        if not REQ_RE.match(x):
            raise PackageError(422, f"Ligne refusée « {x[:60]} » : nom de package PyPI avec version facultative seulement "
                                    "(ni URL, ni option « - », ni chemin).")
        out.append(re.sub(r"\s+", "", x))
    if not out:
        raise PackageError(422, "Liste vide : un package par ligne, par exemple « boto3==1.35.0 ».")
    if len(out) > MAX_REQS:
        raise PackageError(422, f"{MAX_REQS} packages au plus par installation.")
    return out


def _base(req: str) -> str:
    """Nom normalisé d'une ligne de liste (PEP 503) : « Boto3[crt]==1.0 » -> « boto3 »."""
    return re.sub(r"[-_.]+", "-", re.split(r"[\[<>=!~]", req, maxsplit=1)[0]).lower()


def _pip_env() -> dict[str, str]:
    from ..childproc import minimal_env
    env = minimal_env()
    for k, v in os.environ.items():   # proxy et index pip de l'instance ; aucune autre variable (ni clé maître, ni clé d'API)
        if k.upper() in ("HTTP_PROXY", "HTTPS_PROXY", "NO_PROXY", "PIP_INDEX_URL", "PIP_EXTRA_INDEX_URL", "PIP_CERT",
                         "PIP_TRUSTED_HOST", "SSL_CERT_FILE", "REQUESTS_CA_BUNDLE", "HOME"):
            env[k] = v
    return env


def _report_files(path: Path) -> list[dict[str, Any]]:
    """Fichiers installés d'après le rapport JSON de pip (``--report``) : nom, version, empreinte SHA-256 vérifiée par pip quand
    l'index la donne (``hash_from_index`` vrai), sinon empreinte absente (pip n'a rien pu comparer)."""
    try:
        rep = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    out: list[dict[str, Any]] = []
    for it in rep.get("install", []) if isinstance(rep, dict) else []:
        if not isinstance(it, dict):
            continue
        meta = it.get("metadata") if isinstance(it.get("metadata"), dict) else {}
        info = it.get("download_info") if isinstance(it.get("download_info"), dict) else {}
        arch = info.get("archive_info") if isinstance(info.get("archive_info"), dict) else {}
        hashes = arch.get("hashes") if isinstance(arch.get("hashes"), dict) else {}
        sha = hashes.get("sha256") or (str(arch.get("hash", ""))[7:] if str(arch.get("hash", "")).startswith("sha256=") else "")
        url = str(info.get("url") or "")
        out.append({"name": str(meta.get("name") or "")[:100], "version": str(meta.get("version") or "")[:40],
                    "file": os.path.basename(url.split("#", 1)[0])[:160], "sha256": str(sha)[:64] or None,
                    "hash_from_index": bool(sha) and not url.startswith("file:")})
        if len(out) >= 200:
            break
    return out


def _pip(args: list[str]) -> tuple[bool, str, list[dict[str, Any]]]:
    site_dir().mkdir(parents=True, exist_ok=True)
    report = root() / ".pip-report.json"
    report.unlink(missing_ok=True)
    cmd = [sys.executable, "-m", "pip", "install", "--target", str(site_dir()), "--upgrade", "--no-input",
           "--disable-pip-version-check", "--no-warn-script-location", "--no-cache-dir", "--report", str(report), *args]
    try:
        r = subprocess.run(cmd, capture_output=True, timeout=install_timeout(), cwd=str(root()), env=_pip_env(), start_new_session=True)
    except subprocess.TimeoutExpired:
        return False, f"délai dépassé ({install_timeout()} s)", []
    except OSError as exc:
        return False, f"pip introuvable ({type(exc).__name__})", []
    files = _report_files(report)
    report.unlink(missing_ok=True)
    tail = (r.stdout.decode("utf-8", "replace") + "\n" + r.stderr.decode("utf-8", "replace")).strip().splitlines()[-12:]
    return r.returncode == 0, "\n".join(x[:300] for x in tail), files


def _after(actor: str, how: str, items: list[str], ok: bool, out: str, files: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    from . import runtime
    runtime.clear_cache()   # comme Curiosity : installer vide le cache des fournisseurs (le code est réexécuté au prochain appel)
    activate()
    importlib.invalidate_caches()
    st = _state()
    st["last"] = {"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "by": actor, "how": how, "items": items, "ok": ok,
                  "output": out[-3000:], "files": files or []}
    _save_state(st)
    return {**view(), "ok": ok, "output": out[-3000:]}


def install_list(lines: list[str], actor: str) -> dict[str, Any]:
    reqs = check_requirements(lines)
    if not _lock.acquire(blocking=False):
        raise PackageError(409, "Une installation est déjà en cours.")
    try:
        ok, out, files = _pip(["--only-binary=:all:", *reqs])
        st = _state()
        if ok:
            new = {_base(x) for x in reqs}
            prev = [r for r in st.get("requirements", []) if _base(r) not in new]
            st["requirements"] = prev + reqs
            _save_state(st)
        return _after(actor, "list", reqs, ok, out, files)
    finally:
        _lock.release()


def _check_archive(path: Path, name: str) -> None:
    """Roue seulement : archive zip valide, chemins relatifs sans « .. », métadonnées présentes."""
    if not name.endswith(".whl"):
        raise PackageError(422, f"« {name} » : seules les roues .whl sont acceptées (une archive source exécute son code à l'installation).")
    try:
        with zipfile.ZipFile(path) as zf:
            for n in zf.namelist():
                if n.startswith("/") or "\\" in n or ".." in n.split("/"):
                    raise PackageError(422, f"« {name} » : chemin refusé dans l'archive.")
            if not any(n.endswith(".dist-info/METADATA") for n in zf.namelist()):
                raise PackageError(422, f"« {name} » : roue sans métadonnées (.dist-info/METADATA).")
    except zipfile.BadZipFile:
        raise PackageError(422, f"« {name} » : ce n'est pas une roue Python valide.") from None


def save_upload(name: str, data: bytes, actor: str) -> dict[str, Any]:
    """Enregistre un fichier téléversé (nom contrôlé, taille bornée, structure contrôlée) ; rend son SHA-256."""
    name = os.path.basename(name or "")
    if not UPLOAD_RE.match(name):
        raise PackageError(422, "Nom de fichier refusé : une roue .whl seulement (archive source refusée), sans chemin ni caractère spécial.")
    if not data:
        raise PackageError(422, "Fichier vide.")
    if len(data) > upload_max():
        raise PackageError(413, f"Fichier trop volumineux ({upload_max() // (1 << 20)} Mo au plus).")
    uploads_dir().mkdir(parents=True, exist_ok=True)
    tmp = uploads_dir() / (".tmp-" + name)
    tmp.write_bytes(data)
    try:
        _check_archive(tmp, name)
    except PackageError:
        tmp.unlink(missing_ok=True)
        raise
    os.replace(tmp, uploads_dir() / name)
    sha = hashlib.sha256(data).hexdigest()
    st = _state()
    st["uploads"] = [u for u in st.get("uploads", []) if u.get("name") != name] + [
        {"name": name, "sha256": sha, "size": len(data), "by": actor, "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}]
    _save_state(st)
    return {"name": name, "sha256": sha, "size": len(data)}


def install_uploads(names: list[str], actor: str) -> dict[str, Any]:
    """Installe des fichiers téléversés, hors réseau (``--no-index``) ; les dépendances doivent aussi être téléversées."""
    known = {u["name"]: u for u in _state().get("uploads", [])}
    if not names:
        raise PackageError(422, "Aucun fichier choisi.")
    for n in names:
        if not str(n).endswith(".whl"):
            raise PackageError(422, f"« {str(n)[:80]} » : seules les roues .whl s'installent.")
        if n not in known or not (uploads_dir() / n).is_file():
            raise PackageError(404, f"Fichier téléversé inconnu « {str(n)[:80]} ».")
        if hashlib.sha256((uploads_dir() / n).read_bytes()).hexdigest() != known[n]["sha256"]:
            raise PackageError(409, f"« {n} » a changé sur le disque depuis son téléversement (empreinte différente) : installation refusée.")
    if not _lock.acquire(blocking=False):
        raise PackageError(409, "Une installation est déjà en cours.")
    try:
        ok, out, files = _pip(["--no-index", "--only-binary=:all:", "--find-links", str(uploads_dir()),
                               *[str(uploads_dir() / n) for n in names]])
        return _after(actor, "upload", [f"{n} ({known[n]['sha256'][:12]}…)" for n in names], ok, out, files)
    finally:
        _lock.release()


def reset(actor: str) -> dict[str, Any]:
    """Vide ``site/`` (les fichiers téléversés restent). Les modules déjà importés restent en mémoire jusqu'au redémarrage."""
    if not _lock.acquire(blocking=False):
        raise PackageError(409, "Une installation est déjà en cours.")
    try:
        shutil.rmtree(site_dir(), ignore_errors=True)
        st = _state()
        st["requirements"] = []
        _save_state(st)
        return _after(actor, "reset", [], True, "")
    finally:
        _lock.release()


def remove_upload(name: str) -> dict[str, Any]:
    st = _state()
    if name not in {u.get("name") for u in st.get("uploads", [])}:
        raise PackageError(404, f"Fichier téléversé inconnu « {str(name)[:80]} ».")
    (uploads_dir() / os.path.basename(name)).unlink(missing_ok=True)
    st["uploads"] = [u for u in st.get("uploads", []) if u.get("name") != name]
    _save_state(st)
    return view()
