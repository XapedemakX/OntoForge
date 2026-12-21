"""L91 : « OntoForge sur ton PC » — lanceur local, un double-clic.

Même application que la version en ligne, dans un seul processus : API + front compilé sur 127.0.0.1 (jamais ouvert au réseau), projet
d'exemple et triplestore local prêts, navigateur ouvert, arrêt propre. Sans télémétrie, sans compte, sans clé, hors ligne.
Utilisé tel quel par l'exécutable Windows (PyInstaller, voir deploy/pc/) et, depuis les sources, par ``deploy/pc/ontoforge-pc.sh``.

Dossier de travail (sauvegarde = copie de ce dossier) : ``$ONTOFORGE_HOME`` ou ``~/OntoForge`` :
  data/ (projets, réglages), keys/ (clé maître), triplestore/ (reconstruit à la demande), run/ (instance en cours), logs/.
Arrêt : Ctrl+C, fermeture de la fenêtre, touche « q » puis Entrée, ou ``--stop`` (fichier-signal ; aucun processus n'est tué).
"""
from __future__ import annotations

import argparse
import json
import os
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path
from typing import Optional

HOST = "127.0.0.1"
PORT_RANGE = range(8088, 8189)
LANDING = "requetes"


def home_dir(override: Optional[str] = None) -> Path:
    v = override or os.environ.get("ONTOFORGE_HOME", "").strip()
    return Path(v).expanduser() if v else Path.home() / "OntoForge"


def resource_root() -> Path:
    """Dossier des ressources embarquées : ``sys._MEIPASS`` dans un exécutable PyInstaller, sinon la racine du dépôt."""
    if getattr(sys, "frozen", False):
        return Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
    return Path(__file__).resolve().parents[2]


def locate_resources() -> tuple[Path, Path]:
    root = resource_root()
    if getattr(sys, "frozen", False):
        return root / "static", root / "samples"
    return root / "frontend" / "dist", root / "samples"


def port_is_free(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        if os.name != "nt":   # comme uvicorn : un port en TIME_WAIT (arrêt récent) reste utilisable ; sous Windows SO_REUSEADDR permettrait de voler un port
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            s.bind((HOST, port))
            return True
        except OSError:
            return False


def pick_port(wanted: Optional[int] = None) -> int:
    """Port demandé s'il est libre (sinon erreur claire) ; sinon le premier port libre de 8088 à 8188 ; sinon un port choisi par le système."""
    if wanted:
        if not port_is_free(wanted):
            raise SystemExit(f"Le port {wanted} est déjà utilisé. Choisissez-en un autre (--port) ou laissez OntoForge en trouver un libre.")
        return wanted
    for p in PORT_RANGE:
        if port_is_free(p):
            return p
    with socket.socket() as s:
        s.bind((HOST, 0))
        return s.getsockname()[1]


def find_bundled_java() -> Optional[Path]:
    """Java embarqué (jlink, dossier ``jre/`` du paquet ou ``ONTOFORGE_PC_JRE``), sinon None. Retourné par chemin absolu : le PATH n'est jamais modifié."""
    exe = "java.exe" if os.name == "nt" else "java"
    cands = [Path(v) for v in (os.environ.get("ONTOFORGE_PC_JRE", "").strip(),) if v] + [resource_root() / "jre"]
    for c in cands:
        f = c / "bin" / exe
        if f.is_file():
            return f.resolve()
    return None


# Variables héritées jamais reprises par l'instance PC : mode public, authentification, écoute, CORS et confiance aux proxys (SEC-L91-09).
INHERITED_DROPPED = ("ONTOFORGE_PUBLIC", "ONTOFORGE_AUTH", "ONTOFORGE_BIND_HOST", "ONTOFORGE_LOCAL_PC_PORT", "ONTOFORGE_CORS_ORIGINS",
                     "ONTOFORGE_ALLOW_PUBLIC_NOAUTH", "ONTOFORGE_PROXY_HOPS")


def configure_env(home: Path, static: Path, samples: Path, port: Optional[int] = None) -> None:
    """Pose l'environnement AVANT l'import de ``ontoforge.main``. Aucune authentification ni mode public : l'instance n'écoute que ce poste."""
    for sub in ("data", "keys", "triplestore", "run", "logs"):
        (home / sub).mkdir(parents=True, exist_ok=True)
    for var in INHERITED_DROPPED:
        os.environ.pop(var, None)
    if port:   # SEC-L91-01 : active la garde Host / Origin de l'API (localguard.py)
        os.environ["ONTOFORGE_LOCAL_PC_PORT"] = str(port)
    if os.name == "nt":   # SEC-L91-03 : jamais de recherche d'exécutable dans le dossier courant
        os.environ["NoDefaultCurrentDirectoryInExePath"] = "1"
    os.environ.update({
        "ONTOFORGE_DATA": str(home / "data"),
        "ONTOFORGE_SECRET_FILE": str(home / "keys" / "master.key"),
        "ONTOFORGE_LOCAL_STORE_DIR": str(home / "triplestore"),
        "ONTOFORGE_STATIC_DIR": str(static),
        "ONTOFORGE_SAMPLES": str(samples),
    })
    java = find_bundled_java()
    if java is not None:   # le Java embarqué passe avant tout Java du système (hermit.locate lit ONTOFORGE_JAVA en premier)
        os.environ["ONTOFORGE_JAVA"] = str(java)
    os.environ.setdefault("ONTOFORGE_LLM_PROVIDER", "mock")   # assistant sans clé : analyseur déterministe, rien ne sort du poste


def instance_file(home: Path) -> Path:
    return home / "run" / "instance.json"


def stop_file(home: Path) -> Path:
    return home / "run" / "stop"


def health_ok(port: int, timeout: float = 2.0) -> bool:
    try:
        with urllib.request.urlopen(f"http://{HOST}:{port}/api/health", timeout=timeout) as r:   # noqa: S310 : boucle locale
            return json.loads(r.read()).get("status") == "ok"
    except Exception:  # noqa: BLE001
        return False


_PROJECT_ID = __import__("re").compile(r"[A-Za-z0-9._-]{1,120}")   # utilisé par fullmatch (SEC-L91-10 : « $ » laissait passer un saut de ligne final)


def write_private(path: Path, text: str, *, replace: bool = False) -> None:
    """Écrit un petit fichier d'état sans suivre de lien symbolique (SEC-L91-02). ``replace`` : remplace un fichier ou un lien existant (nos
    propres fichiers d'instance) ; sinon un lien symbolique est refusé."""
    if path.is_symlink():
        if not replace:
            raise OSError(f"{path} est un lien symbolique : refusé.")
        path.unlink()
    flags = os.O_WRONLY | os.O_CREAT | os.O_TRUNC | getattr(os, "O_NOFOLLOW", 0)
    fd = os.open(path, flags, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        f.write(text)


def valid_port(v: object) -> Optional[int]:
    return v if isinstance(v, int) and not isinstance(v, bool) and 1024 <= v <= 65535 else None


def instance_url(port: int, project: object = None) -> str:
    """URL reconstruite depuis le port validé (SEC-L91-02) : jamais lue telle quelle dans instance.json."""
    if isinstance(project, str) and _PROJECT_ID.fullmatch(project):
        return project_url(port, project)
    return f"http://{HOST}:{port}"


def running_instance(home: Path) -> Optional[dict]:
    """Instance déjà lancée avec ce dossier (fichier ``instance.json`` ET /api/health qui répond), sinon None (fichier périmé supprimé)."""
    f = instance_file(home)
    try:
        raw = json.loads(f.read_text(encoding="utf-8"))
        port = valid_port(raw.get("port")) if isinstance(raw, dict) else None
        if port and health_ok(port):
            return {"port": port, "project": raw.get("project"), "url": instance_url(port, raw.get("project"))}
    except (OSError, ValueError, KeyError, TypeError):
        pass
    f.unlink(missing_ok=True)
    return None


def project_url(port: int, pid: str) -> str:
    return f"http://{HOST}:{port}/#/projet/{pid}/{LANDING}"


def request_stop(home: Path) -> int:
    info = running_instance(home)
    if info is None:
        print("OntoForge n'est pas en cours d'exécution pour ce dossier.")
        return 0
    try:
        write_private(stop_file(home), "stop")
    except OSError as exc:
        print(f"Signal d'arrêt refusé : {exc}", file=sys.stderr)
        return 1
    for _ in range(60):
        time.sleep(0.5)
        if not instance_file(home).exists():
            print("OntoForge est arrêté.")
            return 0
    print("L'arrêt n'a pas été confirmé en 30 s : fermez la fenêtre d'OntoForge.", file=sys.stderr)
    return 1


def _windows_close_handler(quit_evt: threading.Event):   # pragma: no cover (Windows réel : À VÉRIFIER)
    """Fermer la fenêtre console ou éteindre la session = arrêt propre (l'événement réveille la boucle principale, qui a quelques secondes)."""
    try:
        import ctypes
        handler_t = ctypes.WINFUNCTYPE(ctypes.c_int, ctypes.c_uint)

        def _h(_evt: int) -> int:
            quit_evt.set()
            time.sleep(4)   # Windows laisse environ 5 s avant de terminer le processus
            return 1
        h = handler_t(_h)
        ctypes.windll.kernel32.SetConsoleCtrlHandler(h, 1)
        return h   # à garder référencé
    except Exception:  # noqa: BLE001
        return None


def _watch_stdin(quit_evt: threading.Event) -> None:
    try:
        for line in sys.stdin:
            if line.strip().lower() in ("q", "quit", "quitter", "exit", "stop"):
                quit_evt.set()
                return
    except Exception:  # noqa: BLE001
        return


def main(argv: Optional[list[str]] = None) -> int:
    ap = argparse.ArgumentParser(prog="OntoForge", description="OntoForge sur ton PC : lance l'application en local, avec un exemple prêt à interroger.")
    ap.add_argument("--port", type=int, default=int(os.environ.get("ONTOFORGE_PORT", "0") or 0), help="port (défaut : premier port libre à partir de 8088)")
    ap.add_argument("--home", default=None, help="dossier de travail (défaut : ~/OntoForge ou $ONTOFORGE_HOME)")
    ap.add_argument("--no-browser", action="store_true", help="n'ouvre pas le navigateur")
    ap.add_argument("--no-example", action="store_true", help="ne crée pas le projet d'exemple")
    ap.add_argument("--stop", action="store_true", help="arrête l'instance lancée avec ce dossier")
    ap.add_argument("--status", action="store_true", help="indique si une instance tourne")
    ap.add_argument("--check", action="store_true", help="vérifie les ressources embarquées puis quitte")
    args = ap.parse_args(argv)
    home = home_dir(args.home)
    static, samples = locate_resources()

    if args.stop:
        return request_stop(home)
    if args.status:
        info = running_instance(home)
        print(f"En cours : http://{HOST}:{info['port']}" if info else "Arrêté.")
        return 0 if info else 1
    if args.check:
        print("Java embarqué : " + (str(find_bundled_java()) if find_bundled_java() else "absent (HermiT utilisera le Java du système, s'il existe)"))
    missing = [str(p) for p in (static / "index.html", samples / "automaint") if not p.exists()]
    if args.check:
        print("Ressources : " + ("OK" if not missing else "MANQUANTES " + ", ".join(missing)))
        return 1 if missing else 0
    if missing:
        print("Ressources introuvables : " + ", ".join(missing) + "\nDepuis les sources, construisez d'abord le front : cd frontend && npm ci && npm run build", file=sys.stderr)
        return 2

    already = running_instance(home)
    if already:
        print(f"OntoForge tourne déjà sur http://{HOST}:{already['port']} : ouverture du navigateur.")
        if not args.no_browser:
            webbrowser.open(already["url"])
        return 0

    port = pick_port(args.port or None)
    configure_env(home, static, samples, port)
    if sys.stdout is None or sys.stderr is None:   # exécutable sans console : journal dans un fichier
        sys.stdout = sys.stderr = open(home / "logs" / "ontoforge.log", "a", encoding="utf-8", buffering=1)   # noqa: SIM115
    import uvicorn
    from . import localseed
    from .main import app   # importé APRÈS configure_env : l'application lit l'environnement à l'import

    print("=" * 64 + "\n OntoForge sur ton PC\n" + "=" * 64)
    print(f" Données : {home}\n Adresse : http://{HOST}:{port}  (ce poste seulement ; rien n'est exposé au réseau)")
    server = uvicorn.Server(uvicorn.Config(app, host=HOST, port=port, log_level="warning", access_log=False, server_header=False))
    th = threading.Thread(target=server.run, name="ontoforge-server", daemon=True)
    th.start()
    quit_evt = threading.Event()
    keep = _windows_close_handler(quit_evt) if os.name == "nt" else None   # noqa: F841
    try:
        base = f"http://{HOST}:{port}"
        localseed.wait_ready(base, 90)
        url, project = base, None
        if not args.no_example:
            print(" Préparation de l'exemple AutoMaint (données de démonstration, triplestore local)...")
            project = localseed.seed(base)
            url = instance_url(port, project)
        write_private(instance_file(home), json.dumps({"port": port, "pid": os.getpid(), "project": project, "url": url}), replace=True)
        stop_file(home).unlink(missing_ok=True)
        print(f"\n OntoForge est prêt : {url}\n Pour arrêter : fermez cette fenêtre, ou Ctrl+C, ou tapez q puis Entrée.\n")
        if not args.no_browser:
            webbrowser.open(url)
        if sys.stdin is not None and sys.stdin.isatty():
            threading.Thread(target=_watch_stdin, args=(quit_evt,), daemon=True).start()
        while not quit_evt.is_set() and th.is_alive() and not stop_file(home).exists():
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    except Exception as exc:  # noqa: BLE001
        print(f"\n Erreur : {exc}", file=sys.stderr)
        server.should_exit = True
        th.join(10)
        instance_file(home).unlink(missing_ok=True)
        return 1
    print(" Arrêt en cours...")
    server.should_exit = True
    th.join(15)
    instance_file(home).unlink(missing_ok=True)
    stop_file(home).unlink(missing_ok=True)
    print(" OntoForge est arrêté. Vos données sont dans : " + str(home))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
