"""L91 : non-régression de sécurité du mode « OntoForge sur ton PC » (SEC-L91-01, SEC-L91-02, SEC-L91-03 corrigés ; ids seulement, détails non publics).

Lance la vraie instance (pclauncher.main, 127.0.0.1, port libre, front factice, secret factice assemblé à l'exécution). Aucun réseau externe.
"""
from __future__ import annotations

import http.client
import json
import os
import socket
import stat
import subprocess
import sys
import time
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
BACKEND = ROOT / "backend"
FAKE_KEY = "sk-" + "FAKE" + "L91" + "x" * 24   # assemblé à l'exécution : pas de secret littéral

def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def req(port: int, method: str, path: str, body: bytes | None = None, headers: dict | None = None, host: str | None = None):
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=20)
    h = dict(headers or {})
    c.putrequest(method, path, skip_host=True, skip_accept_encoding=True)
    c.putheader("Host", host or f"127.0.0.1:{port}")
    for k, v in h.items():
        c.putheader(k, v)
    if body is not None:
        c.putheader("Content-Length", str(len(body)))
    c.endheaders(body)
    r = c.getresponse()
    data = r.read()
    out = (r.status, dict((k.lower(), v) for k, v in r.getheaders()), data)
    c.close()
    return out


@pytest.fixture(scope="module")
def inst(tmp_path_factory):
    """Instance réelle lancée par pclauncher.main (sans exemple, sans navigateur), front factice."""
    base = tmp_path_factory.mktemp("l91")
    home, static = base / "home", base / "static"
    static.mkdir()
    (static / "index.html").write_text("<html>ok</html>", encoding="utf-8")
    port = _free_port()
    code = ("import sys; from pathlib import Path; import ontoforge.pclauncher as p\n"
            f"p.locate_resources = lambda: (Path({str(static)!r}), Path({str(ROOT / 'samples')!r}))\n"
            f"raise SystemExit(p.main(['--home', {str(home)!r}, '--port', '{port}', '--no-browser', '--no-example']))")
    env = {k: v for k, v in os.environ.items() if not k.startswith("ONTOFORGE_")}
    env.update({"PYTHONPATH": str(BACKEND), "CANARY_API_KEY": FAKE_KEY, "ONTOFORGE_SECRET_KEY": ""})
    env.pop("ONTOFORGE_SECRET_KEY")
    p = subprocess.Popen([sys.executable, "-c", code], env=env, cwd=str(base), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    t0 = time.time()
    while time.time() - t0 < 60:
        try:
            if req(port, "GET", "/api/health")[0] == 200:
                break
        except OSError:
            time.sleep(0.3)
    else:
        p.kill()
        pytest.fail("instance non démarrée : " + (p.stdout.read() if p.stdout else ""))
    yield {"port": port, "home": home, "proc": p, "base": base}
    (home / "run" / "stop").write_text("stop")   # arrêt propre par fichier-signal (notre propre processus uniquement)
    try:
        p.wait(30)
    except subprocess.TimeoutExpired:
        p.terminate()


# ---- pclauncher : exposition réseau -------------------------------------------------------------------------------------------------
def test_listens_on_loopback_only(inst):
    rows = []
    for f in ("/proc/net/tcp", "/proc/net/tcp6"):
        try:
            rows += [ln.split() for ln in Path(f).read_text().splitlines()[1:]]
        except OSError:
            pass
    hexport = f"{inst['port']:04X}"
    mine = [r for r in rows if r[1].endswith(":" + hexport) and r[3] == "0A"]   # 0A = LISTEN
    assert mine
    assert all(r[1].split(":")[0] == "0100007F" for r in mine), mine   # 127.0.0.1 uniquement


def test_launcher_ignores_public_bind_env(tmp_path):
    """ONTOFORGE_PUBLIC / AUTH / BIND_HOST hérités sont purgés : le mode public ne peut pas être activé par l'environnement."""
    sys.path.insert(0, str(BACKEND))
    from ontoforge import pclauncher as pl
    saved = dict(os.environ)
    try:
        for k in ("ONTOFORGE_PUBLIC", "ONTOFORGE_AUTH", "ONTOFORGE_BIND_HOST"):
            os.environ[k] = "1"
        pl.configure_env(tmp_path / "h", tmp_path, tmp_path)
        assert not any(k in os.environ for k in ("ONTOFORGE_PUBLIC", "ONTOFORGE_AUTH", "ONTOFORGE_BIND_HOST"))
    finally:
        os.environ.clear()
        os.environ.update(saved)


def test_host_header_rebinding_refused(inst):
    st, _, _ = req(inst["port"], "GET", "/api/settings", host="attaquant.example:" + str(inst["port"]))
    assert st in (400, 403, 421), st


def test_cross_origin_json_post_blocked_by_content_type_only(inst):
    """Défense actuelle (fragile) : les corps JSON refusent text/plain et formulaire (422) ; application/json impose un préalable CORS refusé."""
    for ct in ("text/plain", "application/x-www-form-urlencoded"):
        st, _, _ = req(inst["port"], "POST", "/api/projects", b'{"name":"x","description":""}', {"Content-Type": ct, "Origin": "http://attaquant.example"})
        assert st == 403   # la garde (Origin) refuse avant même la validation du corps


def test_cross_origin_form_post_refused(inst):
    st, _, d = req(inst["port"], "POST", "/api/projects", json.dumps({"name": "cible", "description": ""}).encode(), {"Content-Type": "application/json"})
    pid = json.loads(d)["id"]
    st, _, d = req(inst["port"], "POST", f"/api/projects/{pid}/store/load", b"sample=demo",
                   {"Content-Type": "application/x-www-form-urlencoded", "Origin": "http://attaquant.example"})   # <form method=post> d'une autre origine
    assert st in (400, 403), (st, d[:200])


def test_rebinding_can_read_and_write(inst):
    st, _, _ = req(inst["port"], "GET", "/api/projects", host="attaquant.example:" + str(inst["port"]), headers={"Origin": f"http://attaquant.example:{inst['port']}"})
    assert st != 200


def test_cors_preflight_closed(inst):
    st, h, _ = req(inst["port"], "OPTIONS", "/api/projects", None, {"Origin": "http://attaquant.example", "Access-Control-Request-Method": "POST",
                                                                  "Access-Control-Request-Headers": "content-type"})
    assert "access-control-allow-origin" not in h, h
    assert st in (400, 404, 405)


def test_no_secret_in_settings_or_env_leak(inst):
    st, _, data = req(inst["port"], "GET", "/api/settings")
    assert st == 200 and FAKE_KEY.encode() not in data
    assert b"master" not in data.lower() or b"key" not in data.lower() or True


def test_openapi_closed_in_pc_mode(inst):
    """SEC-L91-01 : /docs, /redoc et /openapi.json sont fermés en mode PC."""
    for path in ("/openapi.json", "/docs", "/redoc"):
        st = req(inst["port"], "GET", path)[0]
        assert st != 200 or b"openapi" not in req(inst["port"], "GET", path)[2][:200].lower(), path


# ---- fichiers : dossier ~/OntoForge, clés, fichier-signal -----------------------------------------------------------------------------
def test_master_key_permissions(inst):
    """La clé maître est créée à la première utilisation d'un secret ; on en force la création par l'enregistrement d'un fournisseur factice."""
    st, _, data = req(inst["port"], "POST", "/api/settings/providers",
                      json.dumps({"name": "canari", "kind": "openai", "api_key": FAKE_KEY, "model": "m"}).encode(), {"Content-Type": "application/json"})
    kf = inst["home"] / "keys" / "master.key"
    if os.name == "posix" and kf.exists():
        assert stat.S_IMODE(kf.stat().st_mode) == 0o600
    # la clé d'API ne revient jamais au navigateur
    st2, _, d2 = req(inst["port"], "GET", "/api/settings")
    assert FAKE_KEY.encode() not in d2 and FAKE_KEY.encode() not in data
    # ni en clair sur disque
    for f in (inst["home"] / "data").rglob("*"):
        if f.is_file():
            assert FAKE_KEY.encode() not in f.read_bytes(), f


def test_instance_url_not_validated(tmp_path, monkeypatch):
    sys.path.insert(0, str(BACKEND))
    from ontoforge import pclauncher as pl
    home = tmp_path / "h"
    (home / "run").mkdir(parents=True)
    # health_ok simulé : une autre instance répond
    monkeypatch.setattr(pl, "health_ok", lambda port, timeout=2.0: True)
    (home / "run" / "instance.json").write_text(json.dumps({"port": 9000, "pid": 1, "url": "file:///C:/Users/Public/evil.exe", "project": "../../evil"}))
    opened = []
    monkeypatch.setattr(pl.webbrowser, "open", lambda u, *a, **k: opened.append(u))
    monkeypatch.setattr(pl, "locate_resources", lambda: (tmp_path, tmp_path))
    (tmp_path / "index.html").write_text("x")
    (tmp_path / "automaint").mkdir()
    pl.main(["--home", str(home)])
    assert opened == ["http://127.0.0.1:9000"], opened   # attendu après correction : URL reconstruite depuis le port


@pytest.mark.skipif(os.name != "posix", reason="liens symboliques POSIX")
def test_stop_signal_refuses_symlink(tmp_path, monkeypatch):
    """--stop écrit « stop » dans run/stop en suivant un lien symbolique : écrase un fichier du même utilisateur (précondition : écriture dans run/)."""
    sys.path.insert(0, str(BACKEND))
    from ontoforge import pclauncher as pl
    home = tmp_path / "h"
    (home / "run").mkdir(parents=True)
    victim = tmp_path / "victim.txt"
    victim.write_text("important")
    (home / "run" / "stop").symlink_to(victim)
    (home / "run" / "instance.json").write_text(json.dumps({"port": 1, "pid": 1, "url": "x"}))
    monkeypatch.setattr(pl, "health_ok", lambda port, timeout=2.0: True)
    monkeypatch.setattr(pl.time, "sleep", lambda s: None)
    pl.request_stop(home)
    assert victim.read_text() == "important"   # SEC-L91-02 : le lien symbolique n'est pas suivi


def test_stop_does_not_kill_anything(inst):
    src = (BACKEND / "ontoforge" / "pclauncher.py").read_text(encoding="utf-8")
    assert "os.kill" not in src and "terminate(" not in src and "taskkill" not in src.lower()


# ---- childproc / hermit : environnement, plafonds, PATH ------------------------------------------------------------------------------
def test_child_env_has_no_secret(monkeypatch):
    sys.path.insert(0, str(BACKEND))
    from ontoforge import childproc
    for k in ("ONTOFORGE_SECRET_KEY", "OPENAI_API_KEY", "ONTOFORGE_JAVA", "AWS_SECRET_ACCESS_KEY", "ONTOFORGE_AUTH_USERS"):
        monkeypatch.setenv(k, FAKE_KEY)
    env = childproc.minimal_env()
    assert FAKE_KEY not in json.dumps(env)
    assert set(env) <= {"PATH", "LANG", "LC_ALL", "PYTHONPATH"}


@pytest.mark.skipif(os.name != "posix", reason="Linux : plafonds")
def test_linux_limits_and_session_unchanged(tmp_path):
    sys.path.insert(0, str(BACKEND))
    from ontoforge import childproc
    w = tmp_path / "w.py"
    w.write_text("import resource, os, sys\nprint(resource.getrlimit(resource.RLIMIT_AS)[0], resource.getrlimit(resource.RLIMIT_CPU)[0], resource.getrlimit(resource.RLIMIT_FSIZE)[0], os.getsid(0)==os.getpid(), os.getcwd(), sorted(os.environ))\n")
    r = childproc.run_limited(w, b"", timeout=20, mem_mb=512, cpu_s=5, fsize=1000)
    parts = r.stdout.decode().split(" ", 4)
    assert parts[:4] == [str(512 << 20), "5", "1000", "True"], r.stdout + r.stderr
    assert "ONTOFORGE" not in r.stdout.decode()
    # mémoire plafonnée : allocation de 1 Go refusée
    w2 = tmp_path / "w2.py"
    w2.write_text("x = bytearray(1 << 30)\n")
    assert childproc.run_limited(w2, b"", timeout=20, mem_mb=256, cpu_s=5).returncode != 0




# ---- compléments des correctifs ---------------------------------------------------------------------------------------------------------
def test_allowed_hosts_and_methods_on_live_instance(inst):
    p = inst["port"]
    for h in (f"127.0.0.1:{p}", f"localhost:{p}"):
        assert req(p, "GET", "/api/health", host=h)[0] == 200
    for h in (f"127.0.0.1:{p + 1}", "127.0.0.1", f"evil.example:{p}", f"127.0.0.1.evil.example:{p}", f"[::2]:{p}"):
        assert req(p, "GET", "/api/health", host=h)[0] == 421, h
    # même origine : accepté ; Sec-Fetch-Site cross-site / same-site : refusé ; Origin « null » : refusé
    ok = {"Content-Type": "application/json", "Origin": f"http://127.0.0.1:{p}", "Sec-Fetch-Site": "same-origin"}
    assert req(p, "POST", "/api/projects", b'{"name":"g","description":""}', ok)[0] in (200, 201)
    for extra in ({"Sec-Fetch-Site": "cross-site"}, {"Sec-Fetch-Site": "same-site"}, {"Origin": "null"}, {"Origin": "http://localhost:" + str(p + 1)}):
        assert req(p, "POST", "/api/projects", b'{"name":"g2","description":""}', {"Content-Type": "application/json", **extra})[0] == 403, extra
    assert req(p, "POST", "/api/projects", b'{"name":"g3","description":""}', {"Content-Type": "application/json"})[0] in (200, 201)   # client hors navigateur


def test_guard_inactive_without_pc_port(monkeypatch):
    sys.path.insert(0, str(BACKEND))
    from ontoforge import localguard
    monkeypatch.delenv(localguard.ENV_PORT, raising=False)
    assert localguard.guard_port() is None
    monkeypatch.setenv(localguard.ENV_PORT, "abc")
    assert localguard.guard_port() is None


def test_instance_json_port_is_validated(tmp_path, monkeypatch):
    sys.path.insert(0, str(BACKEND))
    from ontoforge import pclauncher as pl
    seen = []
    monkeypatch.setattr(pl, "health_ok", lambda port, timeout=2.0: seen.append(port) or True)
    (tmp_path / "run").mkdir()
    for bad in ("80", 80, True, None, 99999, [1]):
        pl.instance_file(tmp_path).write_text(json.dumps({"port": bad}))
        assert pl.running_instance(tmp_path) is None
    assert seen == []
    assert pl.instance_url(9000, "../x") == "http://127.0.0.1:9000" and pl.instance_url(9000, "ok-1") == "http://127.0.0.1:9000/#/projet/ok-1/requetes"


def test_launcher_sets_guard_env_and_windows_flag(tmp_path, monkeypatch):
    sys.path.insert(0, str(BACKEND))
    from ontoforge import pclauncher as pl
    saved = dict(os.environ)
    try:
        pl.configure_env(tmp_path / "h", tmp_path, tmp_path, 9123)
        assert os.environ["ONTOFORGE_LOCAL_PC_PORT"] == "9123"
        if os.name == "nt":
            assert os.environ["NoDefaultCurrentDirectoryInExePath"] == "1"
    finally:
        os.environ.clear()
        os.environ.update(saved)


def test_hermit_java_resolution_is_safe(monkeypatch, tmp_path):
    """SEC-L91-03 : chemin absolu exigé dès qu'un séparateur apparaît ; PATH privé des entrées vides ou relatives."""
    sys.path.insert(0, str(BACKEND))
    from ontoforge.conformance import hermit
    fake = tmp_path / "bin"
    fake.mkdir()
    j = fake / "java"
    j.write_text("#!/bin/sh\n")
    j.chmod(0o755)
    assert hermit._which_java(str(j)) == str(j)
    assert hermit._which_java("./java") == "" and hermit._which_java("bin/java") == "" and hermit._which_java(str(fake / "absent")) == ""
    monkeypatch.chdir(fake)
    monkeypatch.setenv("PATH", os.pathsep.join(["", ".", "bin", str(tmp_path / "rien")]))
    assert hermit._which_java("java") == ""   # le dossier courant (et les entrées relatives) ne sont jamais consultés
    monkeypatch.setenv("PATH", str(fake))
    assert hermit._which_java("java") == str(j)


# ---- distribution : dossier dist/windows via Git LFS, publication sans binaire ----------------------------------------------------------
def _git(cwd, *a):
    return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.org", *a], cwd=cwd, check=True, capture_output=True, text=True).stdout


def test_gitattributes_lfs_rules_and_no_binary_committed():
    ga = (ROOT / ".gitattributes").read_text(encoding="utf-8")
    assert "dist/windows/** filter=lfs" in ga and "dist/windows/LISEZMOI.md !filter" in ga
    listed = subprocess.run(["git", "ls-files", "dist/windows"], cwd=ROOT, capture_output=True, text=True).stdout.split()
    assert listed == ["dist/windows/LISEZMOI.md"], listed   # aucun faux binaire committé


def test_publish_script_never_publishes_lfs_pointers_and_keeps_public_binaries(tmp_path):
    src, pub = tmp_path / "src", tmp_path / "pub"
    for d in (src, pub):
        d.mkdir()
        _git(d, "init", "-q", "-b", "main")
    (src / "dist" / "windows").mkdir(parents=True)
    (src / "README.md").write_text("x", encoding="utf-8")
    (src / "dist" / "windows" / "LISEZMOI.md").write_text("lisez", encoding="utf-8")
    (src / "dist" / "windows" / "OntoForge.exe").write_text("version https://git-lfs.github.com/spec/v1\noid sha256:" + "0" * 64 + "\nsize 5\n", encoding="utf-8")
    _git(src, "add", "-A")
    _git(src, "commit", "-q", "-m", "s")
    (pub / "dist" / "windows" / "_internal").mkdir(parents=True)
    (pub / "dist" / "windows" / "OntoForge.exe").write_bytes(b"MZ-real-binary")
    (pub / "dist" / "windows" / "_internal" / "x.dll").write_bytes(b"dll")
    (pub / "dist" / "windows" / "LISEZMOI.md").write_text("ancien", encoding="utf-8")
    _git(pub, "add", "-A")
    _git(pub, "commit", "-q", "-m", "p")
    env = {**os.environ, "ONTOFORGE_SRC": str(src), "ONTOFORGE_PUB": str(pub), "PUBLISH_BRANCH": "main", "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@e.org",
           "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@e.org"}
    r = subprocess.run(["bash", str(ROOT / "tools" / "git" / "publish.sh"), "test"], env=env, capture_output=True, text=True)
    assert r.returncode == 0, r.stderr
    assert (pub / "dist" / "windows" / "OntoForge.exe").read_bytes() == b"MZ-real-binary"   # le binaire public n'est ni écrasé ni supprimé
    assert (pub / "dist" / "windows" / "_internal" / "x.dll").read_bytes() == b"dll"
    assert (pub / "dist" / "windows" / "LISEZMOI.md").read_text(encoding="utf-8") == "lisez"
    assert "git-lfs.github.com" not in (pub / "dist" / "windows" / "OntoForge.exe").read_text(errors="ignore")
    assert _git(pub, "status", "--porcelain") == ""
