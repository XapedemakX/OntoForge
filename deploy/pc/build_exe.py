#!/usr/bin/env python3
"""Construit « OntoForge sur ton PC » avec PyInstaller (L91). À lancer depuis n'importe où ; produit ``dist-pc/``.

  Windows (le seul endroit où l'on obtient un vrai .exe : PyInstaller ne fait pas de compilation croisée) :
      py -3.12 -m venv .venv-pc && .venv-pc\\Scripts\\activate
      pip install -c backend\\constraints.txt "backend[reasoner]" -r deploy\\pc\\requirements-build.txt
      python deploy\\pc\\make_jre.py --out jre-pc   # JRE minimal pour HermiT (Temurin 21, empreinte SHA-256 vérifiée)
      python deploy\\pc\\build_exe.py --jre jre-pc  # dossier dist-pc\\OntoForge\\ (OntoForge.exe + _internal), démarrage rapide
      python deploy\\pc\\build_exe.py --onefile  # un seul fichier dist-pc\\OntoForge.exe (démarrage plus lent : extraction à chaque lancement)
  Linux / macOS : même commande, produit l'équivalent natif (sert de test du même emballage).

Ce script construit le front (npm ci + npm run build, Node 22 requis) s'il manque, puis lance PyInstaller. Aucun secret n'entre dans
l'exécutable : il ne contient que le code, le front compilé et les exemples (samples/).
"""
from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SEP = os.pathsep   # séparateur « source:destination » de --add-data (« ; » sous Windows)

# Scripts exécutés par les processus fils (childproc) : ce sont des fichiers .py lus par runpy, donc embarqués comme données.
WORKERS = ["ontoforge/shacl/_worker.py", "ontoforge/localstore/_worker.py", "ontoforge/localstore/_infer_worker.py", "ontoforge/conformance/_owlrl_worker.py"]
DATA_DIRS = ["ontoforge/targets", "ontoforge/standards", "ontoforge/assistant", "ontoforge/queries"]   # fichiers .json embarqués (schémas, aide, QGI)
COLLECT_ALL = ["pyshacl", "rdflib", "owlrl", "pyoxigraph", "owlready2", "docx", "svglib", "reportlab", "pypdfium2"]
METADATA = ["rdflib", "pyshacl", "owlrl"]   # entry points lus au démarrage (plugins rdflib)


def build_front(skip: bool) -> Path:
    dist = ROOT / "frontend" / "dist"
    if (dist / "index.html").is_file() or skip:
        return dist
    npm = shutil.which("npm")
    if not npm:
        sys.exit("Node.js 22 (npm) est requis pour construire le front : https://nodejs.org (ou construisez frontend/dist ailleurs).")
    subprocess.run([npm, "ci", "--no-audit", "--no-fund"], cwd=ROOT / "frontend", check=True)
    subprocess.run([npm, "run", "build"], cwd=ROOT / "frontend", check=True)
    return dist


def pyinstaller_args(onefile: bool, icon: str | None, jre: str | None = None) -> list[str]:
    b = ROOT / "backend"
    a = ["--noconfirm", "--clean", "--console", "--name", "OntoForge", "--paths", str(b),
         "--distpath", str(ROOT / "dist-pc"), "--workpath", str(ROOT / "build-pc"), "--specpath", str(ROOT / "build-pc"),
         "--collect-submodules", "ontoforge", "--collect-submodules", "uvicorn", "--collect-submodules", "argon2",
         "--hidden-import", "multipart", "--hidden-import", "python_multipart",
         "--add-data", f"{ROOT / 'frontend' / 'dist'}{SEP}static", "--add-data", f"{ROOT / 'samples'}{SEP}samples"]
    for w in WORKERS:
        a += ["--add-data", f"{b / w}{SEP}{Path(w).parent.as_posix()}"]
    for d in DATA_DIRS:
        for f in (b / d).rglob("*.json"):
            a += ["--add-data", f"{f}{SEP}{f.parent.relative_to(b).as_posix()}"]
    for m in COLLECT_ALL:
        a += ["--collect-all", m]
    for m in METADATA:
        a += ["--copy-metadata", m]
    if jre:   # JRE minimal (make_jre.py) : posé dans <paquet>/jre, retrouvé par le lanceur avant tout Java système
        a += ["--add-data", f"{Path(jre).resolve()}{SEP}jre"]
    a.append("--onefile" if onefile else "--onedir")
    if icon:
        a += ["--icon", icon]
    return a + [str(ROOT / "deploy" / "pc" / "ontoforge_pc.py")]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--onefile", action="store_true", help="un seul fichier (démarrage plus lent)")
    ap.add_argument("--icon", default=None, help="icône .ico (facultatif)")
    ap.add_argument("--jre", default=None, help="dossier d'un JRE minimal fabriqué par deploy/pc/make_jre.py (raisonneur HermiT embarqué)")
    ap.add_argument("--skip-front", action="store_true", help="ne construit pas le front")
    ap.add_argument("--print-args", action="store_true", help="affiche les arguments PyInstaller puis quitte")
    ns = ap.parse_args()
    build_front(ns.skip_front or ns.print_args)
    args = pyinstaller_args(ns.onefile, ns.icon, ns.jre)
    if ns.print_args:
        print("\n".join(args))
        return 0
    try:
        import PyInstaller.__main__ as pi
    except ImportError:
        sys.exit("PyInstaller manque : pip install -r deploy/pc/requirements-build.txt")
    pi.run(args)
    print(f"\nTerminé : {ROOT / 'dist-pc'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
