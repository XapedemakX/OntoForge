#!/usr/bin/env python3
"""Recette L91 « OntoForge sur ton PC » : démarre le lanceur (exécutable gelé ou sources), vérifie, arrête.

Usage : python tools/recette/l91_pc.py [--exe dist-pc/OntoForge/OntoForge]   (sans --exe : lanceur depuis les sources, front déjà construit)
Port unique (aucun port fixe), dossier de travail jetable. Ne tue AUCUN processus : l'arrêt passe par ``--stop`` (fichier-signal) ; le seul
processus signalé en dernier recours est celui que ce script a lancé lui-même (par son pid).
"""
from __future__ import annotations

import argparse
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RES: list[tuple[str, bool, str]] = []


def ok(name: str, cond: bool, detail: str = "") -> None:
    RES.append((name, bool(cond), detail))
    print(("OK   " if cond else "ECHEC"), name, detail)


def get(url: str, method: str = "GET", body: bytes | None = None, headers: dict | None = None):
    req = urllib.request.Request(url, data=body, method=method, headers=headers or {})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.status, r.read(), r.headers


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--exe", default=None)
    ap.add_argument("--reason", action="store_true", help="vérifie aussi HermiT avec le Java embarqué (PATH vidé : aucun Java système utilisable)")
    ap.add_argument("--jre", default=None, help="sources : dossier du JRE embarqué (ONTOFORGE_PC_JRE) ; l'exe gelé porte le sien")
    ns = ap.parse_args()
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        port = s.getsockname()[1]
    home = Path(tempfile.mkdtemp(prefix="ontoforge-pc-recette-"))
    base_cmd = [str(Path(ns.exe).resolve())] if ns.exe else [sys.executable, "-m", "ontoforge.pclauncher"]
    env = dict(os.environ, PYTHONPATH=str(ROOT / "backend"))
    if ns.jre:
        env["ONTOFORGE_PC_JRE"] = str(Path(ns.jre).resolve())
    if ns.reason:   # aucun java sur le PATH, et pas de ONTOFORGE_JAVA hérité : seul le Java embarqué peut répondre
        env["PATH"] = "/nonexistent" if os.name != "nt" else str(Path(sys.executable).parent)
        env.pop("ONTOFORGE_JAVA", None)
        env.pop("JAVA_HOME", None)
    common = ["--home", str(home)]
    proc = subprocess.Popen(base_cmd + common + ["--no-browser", "--port", str(port)], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                            stdin=subprocess.DEVNULL, cwd=str(ROOT / "backend") if not ns.exe else str(home))
    base = f"http://127.0.0.1:{port}"
    try:
        info_f = home / "run" / "instance.json"
        for _ in range(180):
            if info_f.exists() or proc.poll() is not None:
                break
            time.sleep(0.5)
        ok("démarrage : instance.json écrit", info_f.exists())
        if not info_f.exists():
            return 1
        info = json.loads(info_f.read_text(encoding="utf-8"))
        pid = info["url"].split("/")[5]
        ok("URL d'arrivée = projet d'exemple, écran Requêtes", info["url"].endswith("/requetes") and "/#/projet/" in info["url"], info["url"])
        st, body, _ = get(base + "/api/health")
        ok("/api/health", st == 200 and json.loads(body)["status"] == "ok")
        st, body, hd = get(base + "/")
        ok("page d'accueil servie", st == 200 and b"<div id=\"root\"" in body or b"id=\"root\"" in body)
        asset = [l for l in body.decode().split('"') if l.startswith("/assets/") or l.startswith("./assets/")]
        ok("fichier du front (assets) servi", bool(asset) and get(base + asset[0].lstrip("."))[0] == 200, asset[0] if asset else "")
        ok("aucune ressource externe dans la page (hors ligne)", b"http://" not in body.replace(b"http://www.w3.org", b"") and b"https://" not in body)
        # écoute : boucle locale seulement
        ok("écoute sur 127.0.0.1 seulement", _only_loopback(port))
        names = [p["name"] for p in json.loads(get(base + "/api/projects")[1])]
        ok("projet d'exemple présent", any(n.startswith("AutoMaint") for n in names), str(names))
        sp = json.dumps({"endpoint": {"kind": "local"}, "sparql": "SELECT (COUNT(*) AS ?n) WHERE { ?s a ?c }", "limit": 5}).encode()
        out = json.loads(get(f"{base}/api/projects/{pid}/query/run", "POST", sp, {"Content-Type": "application/json"})[1])
        n = int(out["rows"][0]["n"]["value"])
        ok("requête SPARQL sur le triplestore local (processus fils)", n > 100, f"{n} résultats")
        val = json.loads(get(f"{base}/api/projects/{pid}/store/validate", "POST", b"{}", {"Content-Type": "application/json"})[1])
        ok("validation SHACL (processus fils)", "conforms" in val)
        ogs = json.loads(get(f"{base}/api/projects/{pid}/generate/neo4j/ogs")[1])
        ok("export OGS (Neo4j)", bool(ogs))
        if ns.reason:
            r = json.loads(get(f"{base}/api/projects/{pid}/reason", "POST", b"{}", {"Content-Type": "application/json"})[1])
            ok("HermiT réellement lancé avec le Java embarqué", isinstance(r, dict) and "unsatisfiable" in r and "HermiT" in json.dumps(r), str(r.get("version", ""))[:60])
        ok("Devinette active", json.loads(get(base + "/api/features/akinator")[1]).get("enabled") is True)
        ok("Krakie unique active", json.loads(get(base + "/api/features/krakie-unique")[1]).get("enabled") is True)
        ok("pas d'authentification exigée (poste mono-utilisateur)", get(base + "/api/projects")[0] == 200)
        st2 = subprocess.run(base_cmd + common + ["--no-browser"], env=env, capture_output=True, text=True, timeout=60, cwd=str(home)).stdout
        ok("2e lancement : réutilise l'instance (pas de doublon)", "tourne déjà" in st2, st2.strip()[:80])
        ok("données persistantes dans le dossier de travail", (home / "data" / "projects" / pid).exists())
        stop = subprocess.run(base_cmd + common + ["--stop"], env=env, capture_output=True, text=True, timeout=60, cwd=str(home))
        ok("arrêt propre (--stop)", "arrêté" in stop.stdout, stop.stdout.strip())
        for _ in range(40):
            if proc.poll() is not None:
                break
            time.sleep(0.25)
        ok("le processus lancé est terminé, code 0", proc.poll() == 0, f"code {proc.poll()}")
        ok("port libéré", _free(port))
        ok("fichiers d'instance nettoyés", not info_f.exists() and not (home / "run" / "stop").exists())
        # redémarrage : même dossier, le projet est retrouvé sans doublon
        proc2 = subprocess.Popen(base_cmd + common + ["--no-browser", "--port", str(port)], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                 stdin=subprocess.DEVNULL, cwd=str(home))
        try:
            for _ in range(180):
                if info_f.exists() or proc2.poll() is not None:
                    break
                time.sleep(0.5)
            names2 = [p["name"] for p in json.loads(get(base + "/api/projects")[1])]
            ok("redémarrage : projet retrouvé, sans doublon", len([n for n in names2 if n.startswith("AutoMaint")]) == 1, str(names2))
            subprocess.run(base_cmd + common + ["--stop"], env=env, capture_output=True, text=True, timeout=60, cwd=str(home))
            proc2.wait(30)
            ok("2e arrêt propre, code 0", proc2.returncode == 0)
        finally:
            if proc2.poll() is None:
                proc2.terminate()
    finally:
        if proc.poll() is None:   # dernier recours, uniquement NOTRE processus
            proc.terminate()
            try:
                proc.wait(10)
            except subprocess.TimeoutExpired:
                proc.kill()
    bad = [r for r in RES if not r[1]]
    print(f"\n{len(RES) - len(bad)}/{len(RES)} contrôles réussis" + (f" ; échecs : {[b[0] for b in bad]}" if bad else ""))
    return 1 if bad else 0


def _free(port: int) -> bool:
    with socket.socket() as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind(("127.0.0.1", port))
            return True
        except OSError:
            return False


def _only_loopback(port: int) -> bool:
    """Le port répond sur 127.0.0.1 ; aucune autre adresse locale de la machine ne l'accepte."""
    others = {a[4][0] for a in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)} - {"127.0.0.1", "127.0.1.1"}
    for ip in others:
        with socket.socket() as s:
            s.settimeout(1)
            if s.connect_ex((ip, port)) == 0:
                return False
    return True


if __name__ == "__main__":
    raise SystemExit(main())
