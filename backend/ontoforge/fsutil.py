"""Écriture de fichiers compatible avec un montage Cloud Storage FUSE (gcsfuse) comme avec un disque local (L27).

Ce que gcsfuse permet et ne permet pas (À VÉRIFIER dans la doc Google avant de changer quoi que ce soit) :
- créer, lire, écraser, renommer un fichier : oui. Le renommage est une copie suivie d'une suppression, il n'est pas atomique
  côté bucket ; en revanche un objet n'apparaît qu'à la fermeture du fichier, donc une écriture directe ne laisse jamais de
  fichier à moitié écrit visible ;
- chmod : accepté sans effet, ou refusé selon la version ; fsync : peut échouer ; verrous (flock, fcntl) : non pris en charge ;
  liens symboliques et liens durs : non.
OntoForge n'utilise donc ni verrou fichier ni lien : la sérialisation des écritures repose sur des verrous de threads, ce qui
suffit avec une seule instance (max-instances=1). Ce module sert d'unique point d'écriture : fichier temporaire voisin puis
``os.replace`` ; si le renommage échoue (système de fichiers qui le refuse), repli sur une écriture directe.

L62 (latence de l'atelier sur le bucket monté, où chaque ouverture, fsync ou renommage coûte un aller-retour réseau) :

- Cache de lecture (``read_text``) : le texte des petits fichiers est gardé avec leur signature (mtime en nanosecondes, taille) ;
  une lecture coûte un ``stat`` et ne rouvre le fichier que s'il a changé. ``atomic_write`` le met à jour (écriture traversante).
- Écriture regroupée (``deferred_write``), seulement pendant une requête (``request_scope``, posé par le garde
  ``collab.middleware``) : le contenu devient aussitôt celui que ce processus lit (``read_text``, ``read_bytes``, ``exists``,
  ``signature``) et l'écriture sur le disque attend la fin du traitement. Le garde appelle ``flush_parallel`` AVANT d'envoyer la
  réponse : toutes les écritures en attente (project.json, collab.json, activity.jsonl, fichier annexe…) partent ensemble, en
  parallèle, chacune atomique (fichier temporaire, fsync, renommage). Aucune réponse réussie n'est donc envoyée avant que ses
  données soient sur le disque ; deux écritures d'un même fichier dans la requête n'en font qu'une. Hors requête (scripts,
  tests, démarrage) ``deferred_write`` écrit tout de suite. Coupure : ``ONTOFORGE_WRITE_BEHIND=0`` (tout redevient synchrone).
- ``signature`` : jeton qui change à chaque écriture faite par ce processus (différée ou non) et reste stable quand l'écriture
  différée atteint le disque ; pour un fichier écrit hors du serveur, la signature du disque (mtime, taille).

Limites connues : un fichier remplacé hors du serveur par un contenu de même taille à la même date à la
nanoseconde près ne serait pas relu (sans objet avec une seule instance qui écrit seule dans le bucket).
"""
from __future__ import annotations

import atexit
import contextvars
import logging
import os
import stat as _statmod
import tempfile
import threading
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Optional

log = logging.getLogger(__name__)

CACHE_ENTRIES = 512                 # fichiers gardés au plus (les plus anciens sortent d'abord)
CACHE_FILE_MAX = 8 * 1024 * 1024    # au-delà, un fichier n'est pas gardé (lu à chaque fois)
FLUSH_WORKERS = 8                   # écritures parallèles au plus en fin de requête

_cache: "OrderedDict[str, tuple[tuple, str]]" = OrderedDict()   # chemin -> (signature du disque, texte)
_lock = threading.Lock()            # protège _cache, _pending, _gen, _flushed
_path_locks = [threading.Lock() for _ in range(64)]   # écritures d'un même chemin : jamais entrelacées
_pending: "OrderedDict[str, tuple[int, Path, str, Optional[int], Optional[str]]]" = OrderedDict()   # chemin -> (génération, ...)
_gen: dict[str, int] = {}           # chemin -> génération de la dernière écriture de ce processus
_flushed: dict[str, tuple] = {}     # chemin -> signature du disque juste après cette écriture
_counter = 0
_scope: contextvars.ContextVar[bool] = contextvars.ContextVar("ontoforge_write_scope", default=False)
# Signatures déjà relevées pendant la requête : chemin -> (compteur d'écritures au relevé, signature ou None). Valables tant que
# ce processus n'a rien écrit depuis (``_counter``) : une requête ne refait pas dix fois ``stat`` sur le même fichier.
_stats: contextvars.ContextVar[Optional[dict]] = contextvars.ContextVar("ontoforge_request_stats", default=None)
_pool: Optional[ThreadPoolExecutor] = None


def write_behind() -> bool:
    return os.environ.get("ONTOFORGE_WRITE_BEHIND", "1").strip() != "0"


def _key(path: Path | str) -> str:
    return os.path.abspath(path)


def _plock(k: str) -> threading.Lock:
    return _path_locks[hash(k) % len(_path_locks)]


def _sig(st: os.stat_result) -> tuple:
    return (st.st_mtime_ns, st.st_size)


def _norm(text: str) -> str:
    """Même résultat que ``Path.read_text`` (fins de ligne universelles)."""
    return text.replace("\r\n", "\n").replace("\r", "\n") if "\r" in text else text


# L63 : compteur de la dernière écriture de chaque fichier par ce processus : un ``stat`` mémorisé ne tombe que si CE fichier a
# été écrit depuis (avant : toute écriture invalidait tous les ``stat`` de la requête, d'où une vingtaine de ``stat`` par écriture)
_wrote_at: dict[str, int] = {}


def _next_gen(k: str) -> int:
    global _counter
    _counter += 1
    _gen[k] = _counter
    _wrote_at[k] = _counter
    return _counter


def _stat(path: Path) -> Optional[os.stat_result]:
    """``os.stat`` (None si absent), mémorisé pendant la requête tant que ce processus n'écrit rien."""
    memo = _stats.get()
    k = _key(path)
    if memo is not None:
        hit = memo.get(k)
        if hit is not None and hit[0] >= _wrote_at.get(k, 0):
            return hit[1]
    c = _counter
    try:
        st: Optional[os.stat_result] = os.stat(path)
    except (FileNotFoundError, NotADirectoryError):
        st = None
    if memo is not None:
        memo[k] = (c, st)
    return st


def _remember(k: str, sig: tuple, text: str) -> None:
    if len(text) > CACHE_FILE_MAX:
        _cache.pop(k, None)
        return
    _cache[k] = (sig, text)
    _cache.move_to_end(k)
    while len(_cache) > CACHE_ENTRIES:
        _cache.popitem(last=False)


def forget(path: Path | str) -> None:
    """Oublie un fichier (et tout ce qui est en dessous si c'est un dossier) : cache, génération, écritures en attente."""
    k = _key(path)
    with _lock:
        for d in (_cache, _pending, _gen, _flushed):
            for x in [x for x in d if x == k or x.startswith(k + os.sep)]:
                del d[x]
    memo = _stats.get()   # L63 : les ``stat`` mémorisés de la requête sous ce chemin ne valent plus
    if memo:
        for x in [x for x in memo if x == k or x.startswith(k + os.sep)]:
            del memo[x]


def clear_cache() -> None:
    """Vide le cache de lecture (les écritures en attente restent)."""
    with _lock:
        _cache.clear()


# ---- lecture ----------------------------------------------------------------------------------------------------------------

def read_text(path: Path | str) -> Optional[str]:
    """Contenu UTF-8 d'un fichier, ``None`` s'il n'existe pas. Écriture en attente d'abord ; sinon relu sur le disque seulement
    si sa signature a changé."""
    path = Path(path)
    k = _key(path)
    with _lock:
        p = _pending.get(k)
        if p is not None:
            return p[2]
    st = _stat(path)
    if st is None:
        with _lock:
            _cache.pop(k, None)
        return None
    if not _statmod.S_ISREG(st.st_mode):
        return None
    sig = _sig(st)
    with _lock:
        hit = _cache.get(k)
        if hit is not None and hit[0] == sig:
            _cache.move_to_end(k)
            return hit[1]
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return None
    with _lock:
        # signature prise AVANT la lecture : si le fichier a changé entre les deux, la prochaine lecture verra une autre signature
        if k not in _pending:
            _remember(k, sig, text)
    return text


def read_bytes(path: Path | str) -> Optional[bytes]:
    """Octets d'un fichier (écriture en attente comprise), ``None`` s'il n'existe pas."""
    path = Path(path)
    with _lock:
        p = _pending.get(_key(path))
        if p is not None:
            return p[2].encode("utf-8")
    try:
        return path.read_bytes() if path.is_file() else None
    except FileNotFoundError:
        return None


def exists(path: Path | str) -> bool:
    with _lock:
        if _key(path) in _pending:
            return True
    st = _stat(Path(path))
    return st is not None and _statmod.S_ISREG(st.st_mode)


def signature(path: Path | str) -> Optional[tuple]:
    """Jeton qui change à chaque écriture du fichier (voir l'en-tête du module) ; ``None`` si le fichier n'existe pas."""
    k = _key(path)
    with _lock:
        if k in _pending:
            return ("w", _gen[k])
        g, fl = _gen.get(k), _flushed.get(k)
    st = _stat(Path(path))
    if st is None:
        return None
    sig = _sig(st)
    if g is not None and fl == sig:
        return ("w", g)
    return sig


# ---- écriture ---------------------------------------------------------------------------------------------------------------

def try_chmod(path: str | os.PathLike, mode: int) -> None:
    """chmod best effort : un système de fichiers qui n'en veut pas (FUSE) ne doit pas faire échouer l'écriture."""
    try:
        os.chmod(path, mode)
    except OSError:
        pass


def direct_mode() -> bool:
    """L62 : ``ONTOFORGE_FS_WRITE_MODE=direct`` écrit le fichier en place (ouverture, écriture, fsync, fermeture), sans fichier
    temporaire ni renommage. RÉSERVÉ à un montage Cloud Storage FUSE : gcsfuse prépare l'objet en local et ne le publie qu'au
    fsync ou à la fermeture, une lecture voit l'ancien objet jusque-là. L63 : étude dans journal/L63/perf.md (sûr seulement si
    le bucket est monté sans écritures en flux, ``--enable-streaming-writes=false`` : À VÉRIFIER sur Cloud Run) ; non activé.
    Sur un disque local, une écriture en place n'est PAS atomique : garder le mode par défaut (``rename``)."""
    return os.environ.get("ONTOFORGE_FS_WRITE_MODE", "rename").strip().lower() == "direct"


def _write_file(path: Path, data: bytes, mode: Optional[int], prefix: Optional[str], mkdir: bool = True) -> None:
    """Fichier temporaire voisin, flush, fsync (best effort), ``os.replace`` ; repli sur une écriture directe."""
    if mkdir:
        path.parent.mkdir(parents=True, exist_ok=True)
    if direct_mode():
        if not path.parent.is_dir():
            raise FileNotFoundError(str(path.parent))
        _write_direct(path, data, mode)
        return
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=prefix or f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
            fh.flush()
            try:
                os.fsync(fh.fileno())
            except OSError:
                pass  # fsync refusé par certains montages FUSE : la fermeture du fichier suffit à publier l'objet
        if mode is not None:
            try_chmod(tmp, mode)
        try:
            os.replace(tmp, path)
        except FileNotFoundError:
            raise   # dossier supprimé entre-temps : ne rien recréer
        except OSError as exc:
            log.warning("renommage refusé (%s) : écriture directe de %s", exc.__class__.__name__, path.name)
            _write_direct(path, data, mode)
            _unlink_quiet(tmp)
    except BaseException:
        _unlink_quiet(tmp)
        raise


def _after_write(k: str, path: Path, text: Optional[str], gen: int) -> None:
    """Sous ``_lock`` : cache et signature du fichier tel qu'il est maintenant sur le disque."""
    global _counter
    _counter += 1   # les signatures relevées avant cette écriture ne valent plus
    _wrote_at[k] = _counter
    try:
        sig = _sig(os.stat(path))
    except OSError:
        _cache.pop(k, None)
        return
    if _gen.get(k) == gen:
        _flushed[k] = sig
    if text is not None:
        _remember(k, sig, text)
    else:
        _cache.pop(k, None)


def atomic_write(path: Path | str, content: str | bytes, *, mode: int | None = None, prefix: str | None = None) -> None:
    """Écrit ``content`` dans ``path`` tout de suite (synchrone) : fichier temporaire, flush, fsync (best effort), ``os.replace``.
    Une écriture différée du même fichier encore en attente est abandonnée (celle-ci est plus récente)."""
    path = Path(path)
    k = _key(path)
    data = content.encode("utf-8") if isinstance(content, str) else content
    try:
        text: Optional[str] = _norm(content if isinstance(content, str) else content.decode("utf-8"))
    except UnicodeDecodeError:
        text = None
    with _plock(k):
        with _lock:
            _pending.pop(k, None)
            gen = _next_gen(k)
            _cache.pop(k, None)
        _write_file(path, data, mode, prefix)
        with _lock:
            _after_write(k, path, text, gen)


def request_scope() -> tuple:
    """Pose le drapeau « dans une requête » et la mémoire des ``stat`` (le garde les enlève par ``end_scope``)."""
    return (_scope.set(True), _stats.set({}))


def end_scope(token: tuple) -> None:
    _scope.reset(token[0])
    _stats.reset(token[1])


def _is_dir(path: Path) -> bool:
    """L63 : ``is_dir`` mémorisé pendant la requête (un ``stat`` par dossier et par requête)."""
    st = _stat(path)
    return st is not None and _statmod.S_ISDIR(st.st_mode)


def deferred_write(path: Path | str, content: str, *, mode: int | None = None, prefix: str | None = None) -> None:
    """Écriture regroupée d'un fichier texte (voir l'en-tête du module) ; synchrone hors requête, si ``ONTOFORGE_WRITE_BEHIND=0``
    ou si le dossier n'existe pas encore."""
    path = Path(path)
    if not _scope.get() or not write_behind() or not _is_dir(path.parent):
        return atomic_write(path, content, mode=mode, prefix=prefix)
    k = _key(path)
    with _lock:
        gen = _next_gen(k)
        _pending[k] = (gen, path, _norm(content), mode, prefix)
        _pending.move_to_end(k)


def pending() -> int:
    with _lock:
        return len(_pending)


def flush(path: Path | str | None = None) -> None:
    """Écrit tout de suite les écritures en attente (toutes, ou celles du fichier ou du dossier ``path``)."""
    with _lock:
        if path is None:
            keys = list(_pending)
        else:
            k0 = _key(path)
            keys = [x for x in _pending if x == k0 or x.startswith(k0 + os.sep)]
    for k in keys:
        _flush_one(k, raise_errors=True)


def flush_parallel() -> None:
    """Toutes les écritures en attente, en parallèle (fin de requête). Lève la première erreur d'écriture : la requête échoue
    alors (500) au lieu de répondre un succès sans données sur le disque ; l'écriture en échec reste en attente."""
    with _lock:
        keys = list(_pending)
    if not keys:
        return
    if len(keys) == 1:
        _flush_one(keys[0], raise_errors=True)
        return
    global _pool
    with _lock:
        if _pool is None:
            _pool = ThreadPoolExecutor(max_workers=FLUSH_WORKERS, thread_name_prefix="ontoforge-flush")
        pool = _pool
    errors = [f.exception() for f in [pool.submit(_flush_one, k, True) for k in keys]]
    for e in errors:
        if e is not None:
            raise e


def _flush_one(k: str, raise_errors: bool = False) -> bool:
    """Écrit la dernière version en attente de ``k`` ; False si l'écriture a échoué (gardée en attente)."""
    with _plock(k):
        with _lock:
            item = _pending.get(k)
        if item is None:
            return True
        gen, path, text, mode, prefix = item
        try:   # L63 : dossier supprimé entre-temps (projet effacé) : FileNotFoundError ci-dessous, sans ``stat`` préalable
            _write_file(path, text.encode("utf-8"), mode, prefix, mkdir=False)
        except FileNotFoundError:
            with _lock:
                if _pending.get(k, (None,))[0] == gen:
                    del _pending[k]
            return True
        except OSError as exc:
            log.error("écriture de %s échouée (%s) : gardée en attente", path.name, exc.__class__.__name__)
            if raise_errors:
                raise
            return False
        with _lock:
            if _pending.get(k, (None,))[0] == gen:
                del _pending[k]
                _after_write(k, path, text, gen)
            # sinon une version plus récente attend : elle sera écrite au tour suivant
        return True


def _flush_at_exit() -> None:
    try:
        flush()
    except OSError:
        pass


atexit.register(_flush_at_exit)   # filet : rien ne devrait rester en attente hors requête


def _write_direct(path: Path, data: bytes, mode: int | None) -> None:
    with open(path, "wb") as fh:
        fh.write(data)
        fh.flush()
        try:
            os.fsync(fh.fileno())
        except OSError:
            pass
    if mode is not None:
        try_chmod(path, mode)


def _unlink_quiet(p: str | os.PathLike) -> None:
    try:
        os.unlink(p)
    except OSError:
        pass
