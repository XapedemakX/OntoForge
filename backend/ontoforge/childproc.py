"""Lancement des processus fils isolés (L41 : L39-02, L39-03) : validation SHACL, requêtes et inférence du triplestore local, raisonnement OWL RL du contrôle de conformité (L52).

- Plafonds (mémoire, CPU, taille de fichier) posés par le fils LUI-MÊME avant d'exécuter son script : un lanceur ``python -I -c``
  appelle ``resource.setrlimit`` puis ``runpy.run_path``. Pas de ``preexec_fn`` (dangereux dans un processus à plusieurs fils :
  blocage possible entre ``fork`` et ``exec``). ``start_new_session`` isole le fils dans sa propre session.
- Environnement minimal : ``PATH``, ``LANG`` (et ``LC_ALL``) et ``PYTHONPATH`` s'ils existent, rien d'autre. Ni clé maître, ni clé d'API,
  ni mot de passe de compte n'arrive au fils.
"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path
from typing import Optional

_LAUNCHER = (
    "import resource, runpy, sys\n"
    "mem, cpu, fsize, script = int(sys.argv[1]), int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]\n"
    "resource.setrlimit(resource.RLIMIT_AS, (mem << 20, mem << 20))\n"
    "resource.setrlimit(resource.RLIMIT_CPU, (cpu, cpu + 1))\n"
    "resource.setrlimit(resource.RLIMIT_FSIZE, (fsize, fsize))\n"
    "sys.argv = [script] + sys.argv[5:]\n"
    "runpy.run_path(script, run_name='__main__')\n"
)
_ENV_KEEP = ("PATH", "LANG", "LC_ALL", "PYTHONPATH")
# L91 (poste Windows, exécutable gelé) : variables techniques sans secret. SYSTEMROOT / TEMP / TMP sont indispensables à Python sous Windows ;
# les variables ``_PYI_*`` / ``_MEIPASS2`` permettent à un fils de PyInstaller (mode « un seul fichier ») de réutiliser le dossier déjà extrait.
_ENV_KEEP_WINDOWS = ("SYSTEMROOT", "SystemRoot", "TEMP", "TMP", "PATHEXT")
WORKER_FLAG = "--ontoforge-worker"   # L91 : l'exécutable gelé se relance lui-même avec cet indicateur pour jouer le rôle de ``python -I -c``
_WINDOWS = os.name == "nt"
_FROZEN = bool(getattr(sys, "frozen", False))
TimeoutExpired = subprocess.TimeoutExpired  # levée par run_limited au délai (le fils est alors tué)


def minimal_env() -> dict[str, str]:
    env = {k: os.environ[k] for k in _ENV_KEEP if k in os.environ}
    if _WINDOWS:
        env.update({k: os.environ[k] for k in _ENV_KEEP_WINDOWS if k in os.environ})
    if _FROZEN:
        env.update({k: v for k, v in os.environ.items() if k.startswith("_PYI") or k == "_MEIPASS2"})
    env.setdefault("PATH", os.defpath)
    return env


def worker_main(argv: list[str]) -> None:
    """Côté fils d'un exécutable gelé (L91) : même rôle que ``_LAUNCHER`` (``argv`` = mémoire, CPU, taille de fichier, script, arguments).
    Les plafonds ne sont posés que là où le module ``resource`` existe (Linux, macOS) ; sous Windows le délai du parent reste le garde-fou."""
    import runpy
    mem, cpu, fsize, script = int(argv[0]), int(argv[1]), int(argv[2]), argv[3]
    try:
        import resource
    except ImportError:   # Windows
        resource = None
    if resource is not None:
        resource.setrlimit(resource.RLIMIT_AS, (mem << 20, mem << 20))
        resource.setrlimit(resource.RLIMIT_CPU, (cpu, cpu + 1))
        resource.setrlimit(resource.RLIMIT_FSIZE, (fsize, fsize))
    sys.argv = [script] + list(argv[4:])
    runpy.run_path(script, run_name="__main__")


def run_limited(worker: Path | str, payload: bytes, *, timeout: float, mem_mb: int, cpu_s: int, fsize: int = 0,
                args: Optional[list[str]] = None) -> subprocess.CompletedProcess:
    """Exécute ``worker`` (script Python) dans un fils plafonné ; lève ``subprocess.TimeoutExpired`` au-delà de ``timeout``."""
    nums = [str(int(mem_mb)), str(int(cpu_s)), str(int(fsize)), str(worker), *(args or [])]
    if _FROZEN:   # L91 : exécutable PyInstaller, pas d'interpréteur ``python`` : il se relance lui-même (voir deploy/pc/ontoforge_pc.py)
        cmd = [sys.executable, WORKER_FLAG, *nums]
    else:
        cmd = [sys.executable, "-I", "-c", _LAUNCHER, *nums]
    if _WINDOWS:   # pas de ``resource`` ni de sessions POSIX : fils sans fenêtre, dossier courant neutre ; le délai tue le fils (subprocess.run)
        import tempfile
        return subprocess.run(cmd, input=payload, capture_output=True, timeout=timeout, cwd=tempfile.gettempdir(), env=minimal_env(),
                              creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return subprocess.run(cmd, input=payload, capture_output=True, timeout=timeout, cwd="/", env=minimal_env(), start_new_session=True)
