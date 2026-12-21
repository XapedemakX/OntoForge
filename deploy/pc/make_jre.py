#!/usr/bin/env python3
"""Fabrique le JRE minimal embarqué (jlink) pour le raisonneur HermiT (L91). Sortie : un dossier ``jre/`` (bin/java[.exe], lib/...).

  python deploy/pc/make_jre.py --out jre-pc                    # télécharge un JDK Temurin 21 (Adoptium), vérifie son SHA-256, jlink
  python deploy/pc/make_jre.py --out jre-pc --jdk-dir <JDK>    # JDK déjà installé (hors ligne ; c'est ce que fait la recette Linux)

Téléchargement (aucun secret, aucun compte) : l'API Adoptium (https://api.adoptium.net/v3/assets/latest/21/hotspot) donne le lien du
paquet ET son empreinte SHA-256 ; le script refuse toute archive dont l'empreinte diffère. Format de la réponse JSON : À VÉRIFIER (aucun
accès réseau à cet hôte pendant le lot L91, le chemin « téléchargement » n'a donc pas été exécuté).
Licence : Eclipse Temurin = GPLv2 avec exception Classpath (redistribution autorisée) ; texte dans ``jre/legal`` (copié par jlink), à joindre au paquet.
Modules : java.base, java.logging, java.xml, java.management, java.desktop, java.sql, java.naming (liste obtenue avec ``jdeps`` sur HermiT.jar,
élargie par prudence) ; HermiT est lancé réellement par la recette ``tools/recette/l91_pc.py --reason``.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

FEATURE = "21"
MODULES = "java.base,java.logging,java.xml,java.management,java.desktop,java.sql,java.naming"
API = "https://api.adoptium.net/v3/assets/latest/{feature}/hotspot?architecture={arch}&image_type=jdk&os={os}&vendor=eclipse"
ALLOWED_HOSTS = ("github.com", "api.adoptium.net", "adoptium.net")


def _os_arch() -> tuple[str, str]:
    os_ = {"Windows": "windows", "Darwin": "mac", "Linux": "linux"}[platform.system()]
    m = platform.machine().lower()
    return os_, "aarch64" if m in ("arm64", "aarch64") else "x64"


def download_jdk(dest: Path) -> Path:
    os_, arch = _os_arch()
    with urllib.request.urlopen(API.format(feature=FEATURE, arch=arch, os=os_), timeout=60) as r:   # noqa: S310 : URL constante, https
        assets = json.loads(r.read())
    pkg = assets[0]["binary"]["package"]   # À VÉRIFIER : champs binary.package.{link,checksum,name}
    link, want, name = pkg["link"], pkg["checksum"].lower(), pkg["name"]
    host = urllib.parse.urlparse(link).hostname or ""
    if not link.startswith("https://") or not host.endswith(ALLOWED_HOSTS):
        sys.exit(f"Lien de téléchargement inattendu : {link}")
    archive = dest / name
    h = hashlib.sha256()
    with urllib.request.urlopen(link, timeout=600) as r, open(archive, "wb") as f:   # noqa: S310
        for chunk in iter(lambda: r.read(1 << 20), b""):
            h.update(chunk)
            f.write(chunk)
    if h.hexdigest() != want:
        archive.unlink(missing_ok=True)
        sys.exit(f"SHA-256 différent pour {name} : attendu {want}, obtenu {h.hexdigest()}. Téléchargement refusé.")
    print(f"JDK {assets[0].get('version', {}).get('semver', '?')} : {name} SHA-256 {want} vérifié")
    out = dest / "jdk"
    out.mkdir()
    if name.endswith(".zip"):
        with zipfile.ZipFile(archive) as z:
            z.extractall(out)
    else:
        with tarfile.open(archive) as t:
            t.extractall(out, filter="data")
    roots = [p for p in out.iterdir() if p.is_dir()]
    jdk = roots[0]
    return jdk / "Contents" / "Home" if (jdk / "Contents" / "Home").is_dir() else jdk


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True, help="dossier de sortie (supprimé s'il existe)")
    ap.add_argument("--jdk-dir", default=None, help="JDK déjà installé (sinon téléchargement Temurin, empreinte vérifiée)")
    ns = ap.parse_args()
    out = Path(ns.out).resolve()
    with tempfile.TemporaryDirectory(prefix="ontoforge-jdk-") as tmp:
        jdk = Path(ns.jdk_dir).resolve() if ns.jdk_dir else download_jdk(Path(tmp))
        exe = ".exe" if platform.system() == "Windows" else ""
        jlink = jdk / "bin" / f"jlink{exe}"
        if not jlink.is_file():
            sys.exit(f"jlink introuvable dans {jdk} : il faut un JDK (pas un JRE).")
        if out.exists():
            shutil.rmtree(out)
        subprocess.run([str(jlink), "--add-modules", MODULES, "--strip-debug", "--no-header-files", "--no-man-pages", "--compress", "zip-6",
                        "--output", str(out)], check=True)
    java = out / "bin" / f"java{exe}"
    v = subprocess.run([str(java), "-version"], capture_output=True, text=True, env={})
    print((v.stderr or v.stdout).strip().splitlines()[0], "->", out, f"({sum(f.stat().st_size for f in out.rglob('*') if f.is_file()) >> 20} Mo)")
    return 0 if v.returncode == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
