"""L91 « OntoForge sur ton PC » : lanceur, emballage, processus fils portables, documentation."""
import ast
import importlib.util
import json
import os
import socket
import subprocess
import sys
import textwrap
from pathlib import Path

import pytest

from ontoforge import childproc, localseed, pclauncher

ROOT = Path(__file__).resolve().parents[2]
PC = ROOT / "deploy" / "pc"


def _load_build():
    spec = importlib.util.spec_from_file_location("build_exe_l91", PC / "build_exe.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def test_pick_port_defaults_to_free_port_from_8088():
    p = pclauncher.pick_port()
    assert p in pclauncher.PORT_RANGE or p > 1023


def test_pick_port_refuses_busy_requested_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        s.listen()
        with pytest.raises(SystemExit) as e:
            pclauncher.pick_port(s.getsockname()[1])
    assert "déjà utilisé" in str(e.value)


def test_configure_env_is_local_only_and_unauthenticated(tmp_path, monkeypatch):
    for k in ("ONTOFORGE_PUBLIC", "ONTOFORGE_AUTH", "ONTOFORGE_BIND_HOST"):
        monkeypatch.setenv(k, "x")
    monkeypatch.delenv("ONTOFORGE_LLM_PROVIDER", raising=False)
    saved = dict(os.environ)
    try:
        pclauncher.configure_env(tmp_path, tmp_path / "static", tmp_path / "samples")
        env = os.environ
        assert "ONTOFORGE_PUBLIC" not in env and "ONTOFORGE_AUTH" not in env and "ONTOFORGE_BIND_HOST" not in env
        assert env["ONTOFORGE_LLM_PROVIDER"] == "mock"
        assert Path(env["ONTOFORGE_DATA"]) == tmp_path / "data" and Path(env["ONTOFORGE_SECRET_FILE"]).parent == tmp_path / "keys"
        assert all((tmp_path / d).is_dir() for d in ("data", "keys", "triplestore", "run", "logs"))
    finally:
        os.environ.clear()
        os.environ.update(saved)


def test_launcher_binds_loopback_only():
    assert pclauncher.HOST == "127.0.0.1"
    src = (ROOT / "backend" / "ontoforge" / "pclauncher.py").read_text(encoding="utf-8")
    assert "0.0.0.0" not in src.replace("jamais", "")
    assert "host=HOST" in src


def test_home_dir_override(monkeypatch, tmp_path):
    monkeypatch.setenv("ONTOFORGE_HOME", str(tmp_path / "h"))
    assert pclauncher.home_dir() == tmp_path / "h"
    assert pclauncher.home_dir(str(tmp_path / "x")) == tmp_path / "x"
    monkeypatch.delenv("ONTOFORGE_HOME")
    assert pclauncher.home_dir() == Path.home() / "OntoForge"


def test_stale_instance_file_is_removed(tmp_path):
    (tmp_path / "run").mkdir()
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        dead = s.getsockname()[1]
    pclauncher.instance_file(tmp_path).write_text(json.dumps({"port": dead}), encoding="utf-8")
    assert pclauncher.running_instance(tmp_path) is None
    assert not pclauncher.instance_file(tmp_path).exists()


def test_seed_refuses_non_local_base():
    with pytest.raises(localseed.SeedError):
        localseed.seed("http://example.org")
    with pytest.raises(localseed.SeedError):
        localseed.seed("http://169.254.169.254")


def test_project_url_targets_queries_screen():
    assert pclauncher.project_url(8088, "p1") == "http://127.0.0.1:8088/#/projet/p1/requetes"


# ---- processus fils portables (childproc) ----------------------------------------------------------------------
def test_minimal_env_never_carries_secrets(monkeypatch):
    monkeypatch.setenv("ONTOFORGE_SECRET_KEY", "s3cret")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "k")
    monkeypatch.setenv("SYSTEMROOT", "C:\\Windows")
    monkeypatch.setenv("_PYI_APPLICATION_HOME_DIR", "/tmp/x")
    monkeypatch.setattr(childproc, "_WINDOWS", True)
    monkeypatch.setattr(childproc, "_FROZEN", True)
    env = childproc.minimal_env()
    assert "ONTOFORGE_SECRET_KEY" not in env and "ANTHROPIC_API_KEY" not in env
    assert env["SYSTEMROOT"] == "C:\\Windows" and env["_PYI_APPLICATION_HOME_DIR"] == "/tmp/x"


def test_minimal_env_unchanged_on_posix(monkeypatch):
    monkeypatch.setenv("SYSTEMROOT", "x")
    monkeypatch.setenv("_PYI_X", "y")
    monkeypatch.setattr(childproc, "_WINDOWS", False)
    monkeypatch.setattr(childproc, "_FROZEN", False)
    env = childproc.minimal_env()
    assert "SYSTEMROOT" not in env and "_PYI_X" not in env


def _capture_run(monkeypatch):
    seen = {}

    def fake_run(cmd, **kw):
        seen["cmd"], seen["kw"] = cmd, kw
        return subprocess.CompletedProcess(cmd, 0, b"{}", b"")
    monkeypatch.setattr(subprocess, "run", fake_run)
    return seen


def test_run_limited_frozen_relaunches_the_executable(monkeypatch):
    seen = _capture_run(monkeypatch)
    monkeypatch.setattr(childproc, "_FROZEN", True)
    monkeypatch.setattr(childproc, "_WINDOWS", False)
    childproc.run_limited("/w.py", b"x", timeout=5, mem_mb=64, cpu_s=2)
    assert seen["cmd"][:2] == [sys.executable, childproc.WORKER_FLAG] and seen["cmd"][2:] == ["64", "2", "0", "/w.py"]
    assert seen["kw"]["start_new_session"] is True


def test_run_limited_windows_has_no_posix_options(monkeypatch):
    seen = _capture_run(monkeypatch)
    monkeypatch.setattr(childproc, "_FROZEN", False)
    monkeypatch.setattr(childproc, "_WINDOWS", True)
    childproc.run_limited("/w.py", b"x", timeout=5, mem_mb=64, cpu_s=2)
    assert "start_new_session" not in seen["kw"] and seen["kw"]["cwd"] != "/"
    assert seen["cmd"][1:3] == ["-I", "-c"]


def test_run_limited_posix_unchanged(monkeypatch):
    seen = _capture_run(monkeypatch)
    monkeypatch.setattr(childproc, "_FROZEN", False)
    monkeypatch.setattr(childproc, "_WINDOWS", False)
    childproc.run_limited("/w.py", b"x", timeout=5, mem_mb=64, cpu_s=2)
    assert seen["cmd"][1:3] == ["-I", "-c"] and seen["kw"]["cwd"] == "/" and seen["kw"]["start_new_session"] is True


@pytest.mark.skipif(os.name == "nt", reason="plafonds POSIX")
def test_worker_main_runs_script_with_args(tmp_path):
    script = tmp_path / "w.py"
    script.write_text("import sys\nprint('ok', sys.argv[1:], __name__)\n", encoding="utf-8")
    code = f"import sys; sys.path.insert(0, {str(ROOT / 'backend')!r}); from ontoforge import childproc; childproc.worker_main(['512','5','0',{str(script)!r},'a'])"
    out = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True)
    assert out.returncode == 0 and "ok ['a'] __main__" in out.stdout, out.stderr


# ---- emballage ------------------------------------------------------------------------------------------------
def test_every_worker_script_is_bundled():
    b = _load_build()
    found = {p.relative_to(ROOT / "backend").as_posix() for p in (ROOT / "backend" / "ontoforge").rglob("*worker*.py")}
    assert found and found == set(b.WORKERS), found ^ set(b.WORKERS)


def test_pyinstaller_args_bundle_front_samples_and_json(monkeypatch):
    b = _load_build()
    args = b.pyinstaller_args(False, None)
    joined = "\n".join(args)
    assert "--onedir" in args and "--console" in args
    assert f"static" in joined and f"samples" in joined and "help_map.json" in joined and "ogs_schema.json" in joined
    assert "--onefile" in b.pyinstaller_args(True, None)


def test_entry_point_handles_worker_flag_before_launcher():
    tree = ast.parse((PC / "ontoforge_pc.py").read_text(encoding="utf-8"))
    src = (PC / "ontoforge_pc.py").read_text(encoding="utf-8")
    assert src.index("--ontoforge-worker") < src.index("pclauncher")
    assert childproc.WORKER_FLAG == "--ontoforge-worker" and tree


def test_shell_launcher_static_checks():
    sh = (PC / "ontoforge-pc.sh").read_text(encoding="utf-8")
    assert sh.startswith("#!/usr/bin/env bash") and "set -euo pipefail" in sh
    assert "pkill" not in sh and "killall" not in sh and "kill " not in sh
    assert "pclauncher" in sh and (PC / "ontoforge-pc.sh").stat().st_mode & 0o111
    subprocess.run(["bash", "-n", str(PC / "ontoforge-pc.sh")], check=True)


def test_windows_workflow_is_manual_and_secret_free():
    wf = (ROOT / ".github" / "workflows" / "build-windows-exe.yml").read_text(encoding="utf-8")
    assert "workflow_dispatch" in wf and "secrets." not in wf and "windows-latest" in wf


def test_no_secret_in_pc_files():
    for p in list(PC.iterdir()) + [ROOT / "backend" / "ontoforge" / "pclauncher.py", ROOT / "backend" / "ontoforge" / "localseed.py"]:
        if p.is_file():
            low = p.read_text(encoding="utf-8").lower()
            assert "api_key=" not in low and "password=" not in low and "gen-lang-client" not in low


def test_guide_pages_exist_in_both_languages_and_are_linked():
    for n in ("pc.md", "pc.en.md"):
        assert (ROOT / "docs" / "guide" / n).is_file()
    for f in ("README.md", "README.en.md", "docs/guide/utilisateur.md", "docs/guide/utilisateur.en.md", "docs/guide/CHANGELOG.md", "docs/guide/CHANGELOG.en.md"):
        t = (ROOT / f).read_text(encoding="utf-8")
        assert "pc.md" in t or "pc.en.md" in t or "L91" in t, f


# ---- Java embarqué (HermiT) ----------------------------------------------------------------------------------
def _fake_jre(root: Path) -> Path:
    exe = "java.exe" if os.name == "nt" else "java"
    (root / "bin").mkdir(parents=True)
    (root / "bin" / exe).write_text("x", encoding="utf-8")
    return root


def test_bundled_java_found_and_wins_over_system(tmp_path, monkeypatch):
    jre = _fake_jre(tmp_path / "jre")
    monkeypatch.setenv("ONTOFORGE_PC_JRE", str(jre))
    monkeypatch.setenv("ONTOFORGE_JAVA", "/usr/bin/java")
    path_before = os.environ["PATH"]
    saved = dict(os.environ)
    try:
        pclauncher.configure_env(tmp_path / "home", tmp_path / "s", tmp_path / "x")
        assert Path(os.environ["ONTOFORGE_JAVA"]) == (jre / "bin" / ("java.exe" if os.name == "nt" else "java")).resolve()
        assert os.environ["PATH"] == path_before   # le PATH n'est jamais modifié
    finally:
        os.environ.clear()
        os.environ.update(saved)


def test_no_bundled_java_leaves_system_java(tmp_path, monkeypatch):
    monkeypatch.delenv("ONTOFORGE_PC_JRE", raising=False)
    monkeypatch.setattr(pclauncher, "resource_root", lambda: tmp_path / "vide")
    assert pclauncher.find_bundled_java() is None


def test_build_adds_jre_data_only_when_given():
    b = _load_build()
    assert not any(a.endswith(os.pathsep + "jre") for a in b.pyinstaller_args(False, None))
    assert any(a.endswith(os.pathsep + "jre") for a in b.pyinstaller_args(False, None, "/tmp/jre-x"))


def test_make_jre_checks_sha256_and_host():
    src = (PC / "make_jre.py").read_text(encoding="utf-8")
    assert "hexdigest() != want" in src and "ALLOWED_HOSTS" in src and 'startswith("https://")' in src
    assert "À VÉRIFIER" in src
