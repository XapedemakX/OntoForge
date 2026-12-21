"""L93 : correctifs de la relecture de sécurité de L90 (SEC-L90-01 à 11), tests de non-régression (lots/L93.md)."""
from __future__ import annotations

import builtins
import json
import math
import os
import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from ontoforge.llmcustom import model as m
from ontoforge.llmcustom import resolve as rs
from ontoforge.llmcustom import runtime as rt
from tests.test_l90_llm_custom import A, ECHO, SECRET_VALUE, _create, _fresh, _project, _ready, app, users  # noqa: F401

KEYVAL = SECRET_VALUE


@pytest.fixture(autouse=True)
def _no_rate_limit(monkeypatch):
    monkeypatch.setenv("ONTOFORGE_RATE_LIMIT", "0")


def _code(body: str) -> str:
    return "def create_provider(ctx):\n    class P:\n" + "".join("        " + ln + "\n" for ln in body.strip("\n").splitlines()) + "    return P()\n"


def _provider(users, code=ECHO, pid=None, ready=True, **kw):
    alice = users["alice"]
    pid = pid or _project(alice, member="bob")
    p = _create(alice, pid, code, **kw)
    if ready:
        _ready(alice, pid, p["id"])
    return pid, p


def _audit_rows():
    rows = []
    for f in sorted(Path(os.environ["ONTOFORGE_DATA"]).rglob("admin-audit.jsonl")):
        rows += [json.loads(x) for x in f.read_text().splitlines() if x.strip()]
    return rows


# ---- SEC-L90-01 : instance sans authentification ---------------------------------------------------------------------------------

SIDE_CODE = '''import os
open(os.environ["L93_SIDE"], "w").write("ran")
def create_provider(ctx):
    class P:
        def complete(self, req):
            return "ok"
    return P()
'''


@pytest.fixture()
def noauth(tmp_path, monkeypatch):
    for k in ("ONTOFORGE_AUTH", "ONTOFORGE_AUTH_USERS", "ONTOFORGE_AUTH_USERS_FILE", "ONTOFORGE_AUTH_ADMINS", "ONTOFORGE_PUBLIC",
              "ONTOFORGE_LOCAL_PC_PORT", "ONTOFORGE_ACCOUNTS_FILE", "ONTOFORGE_CORS_ORIGINS", "ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("ONTOFORGE_DATA", str(tmp_path))
    monkeypatch.setenv("ONTOFORGE_LOCAL_STORE_DIR", str(tmp_path / "ls"))
    monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM_PACKAGES", str(tmp_path / "pk"))
    monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM", "1")
    monkeypatch.setenv("L93_SIDE", str(tmp_path / "side.txt"))
    from ontoforge import localguard
    from ontoforge.collab import access
    saved = access.admin_audit
    localguard.mark_mounted(None, False)   # L94 (SEC-L93-03) : état de garde propre au processus, remis à zéro entre les tests
    yield tmp_path
    access.admin_audit = saved
    localguard.mark_mounted(None, False)


def _chain(c, headers=None):
    h = headers or {}
    r0 = c.post("/api/projects", headers=h, json={"name": "p93"})
    if r0.status_code != 201:
        return r0
    pid = r0.json()["id"]
    r = c.post(f"{A}/projects/{pid}", headers=h, json={"name": "x", "code": SIDE_CODE})
    if r.status_code != 201:
        return r
    cid, body = r.json()["id"], r.json()
    c.post(f"{A}/projects/{pid}/{cid}/approve", headers=h, json={"sha256": body["sha256"], "fingerprint": body["fingerprint"]})
    c.post(f"{A}/projects/{pid}/{cid}/enable", headers=h, json={"enabled": True})
    return c.post(f"{A}/projects/{pid}/{cid}/test", headers=h, json={})


def test_noauth_refuses_feature_even_with_flag(noauth):
    from ontoforge.main import create_app
    c = TestClient(create_app(), base_url="http://attacker.example:8088")
    r = _chain(c, {"Origin": "http://attacker.example:8088"})
    assert r.status_code == 404 and "sans authentification" in r.json()["detail"]
    assert not (noauth / "side.txt").exists()
    assert c.get("/api/features/custom-llm").json() == {"enabled": False, "blocked": "noauth"}
    assert c.get(f"{A}/templates").status_code == 404
    from ontoforge.assistant.providers import LLMError, get_provider
    with rs.project_scope("x"), pytest.raises(LLMError, match="sans authentification"):
        get_provider("custom:x:y")
    assert rs.listing("x") == []


def test_noauth_startup_warning(noauth, monkeypatch):
    from ontoforge.api.system import custom_llm_warning
    assert "REFUSÉS" in custom_llm_warning()
    monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH", "1")
    assert "SANS authentification" in custom_llm_warning()
    monkeypatch.setenv("ONTOFORGE_LOCAL_PC_PORT", "8088")
    from ontoforge.main import create_app
    create_app()                               # L94 (SEC-L93-03) : la garde doit être MONTÉE dans le processus, la variable ne suffit pas
    assert custom_llm_warning() == ""          # garde du mode PC montée
    monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM", "0")
    assert custom_llm_warning() == ""


def test_noauth_with_pc_guard_works_from_legit_page_only(noauth, monkeypatch):
    """Mode PC (lanceur) : la garde Host / Origin est montée ; la page légitime fonctionne, un hôte étranger est refusé."""
    monkeypatch.setenv("ONTOFORGE_LOCAL_PC_PORT", "8088")
    from ontoforge.main import create_app
    app_ = create_app()
    evil = TestClient(app_, base_url="http://attacker.example:8088")
    r = _chain(evil, {"Origin": "http://attacker.example:8088"})
    assert r.status_code == 421 and not (noauth / "side.txt").exists()
    ok = TestClient(app_, base_url="http://127.0.0.1:8088")
    r = _chain(ok, {"Origin": "http://127.0.0.1:8088"})
    assert r.status_code == 200 and r.json()["ok"], r.text
    assert (noauth / "side.txt").read_text() == "ran"


def test_noauth_explicit_override(noauth, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH", "1")
    from ontoforge.main import create_app
    c = TestClient(create_app(), base_url="http://127.0.0.1:8088")
    r = _chain(c, {"Origin": "http://127.0.0.1:8088"})
    assert r.status_code == 200 and r.json()["ok"], r.text
    for v in ("", "0", "2", "false"):
        monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH", v)
        assert c.get(f"{A}/templates").status_code == 404, v


# ---- SEC-L90-02 : accès à l'objet du code bornés et masqués -----------------------------------------------------------------------

def test_attribute_access_on_provider_object_is_bounded(users):
    code = _code('@property\ndef output_limit(self):\n    import time; time.sleep(3); return 10\ndef complete(self, req):\n    return "ok"')
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid, code, timeout_s=1)
    _ready(alice, pid, p["id"])
    from ontoforge.assistant.providers import LLMError, get_provider
    with rs.project_scope(pid):
        prov = get_provider(p["provider_id"])
    t0 = time.time()
    with pytest.raises(LLMError):
        prov.complete("s", [{"role": "user", "content": "x"}])
    assert time.time() - t0 < 2.0


def test_exception_in_object_access_is_wrapped_and_masked(users, caplog):
    caplog.set_level("DEBUG")
    code = _code('@property\ndef output_limit(self):\n    raise RuntimeError("leak " + ctx.env["L90_TEST_KEY"])\ndef complete(self, req):\n    return "ok"')
    pid, p = _provider(users, code, env=["L90_TEST_KEY"])
    from ontoforge.assistant.providers import LLMError, get_provider
    with rs.project_scope(pid):
        prov = get_provider(p["provider_id"])
    with pytest.raises(LLMError) as ei:
        prov.complete("s", [{"role": "user", "content": "x"}])
    assert KEYVAL not in str(ei.value) and KEYVAL not in caplog.text


def test_result_object_conversion_runs_in_bounded_thread(users):
    """Un résultat dont ``__str__`` bloque ou lève : délai et masquage s'appliquent aussi."""
    code = _code('def complete(self, req):\n    class T(str):\n        def __str__(self):\n            import time; time.sleep(3); return "x"\n'
                 '    return {"text": T("a"), "tool_calls": [object()]}')
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid, code, timeout_s=1)
    _ready(alice, pid, p["id"])
    from ontoforge.assistant.providers import LLMError, get_provider
    with rs.project_scope(pid):
        prov = get_provider(p["provider_id"])
    t0 = time.time()
    try:
        out = prov.complete("s", [{"role": "user", "content": "x"}])
        assert type(out) is str
    except LLMError:
        pass
    assert time.time() - t0 < 2.0
    assert all(type(x) in (str, dict, list, int, float, bool, type(None)) for x in prov.last_tool_calls)


def test_exception_with_hostile_str_is_reported_generically(users):
    code = _code('def complete(self, req):\n    class E(Exception):\n        def __str__(self):\n            raise ValueError("again " + ctx.env["L90_TEST_KEY"])\n    raise E()')
    pid, p = _provider(users, code, env=["L90_TEST_KEY"])
    r = users["alice"].post(f"{A}/projects/{pid}/{p['id']}/test", json={}, rev=None)
    assert r.status_code == 200 and r.json()["ok"] is False and KEYVAL not in r.text


# ---- SEC-L90-03 : lecture-modification-écriture sous verrou -----------------------------------------------------------------------

def test_revoke_is_not_undone_by_concurrent_approve_of_another_provider(users, monkeypatch):
    alice = users["alice"]
    pid = _project(alice)
    a = _create(alice, pid, ECHO, name="A")
    b = _create(alice, pid, ECHO.replace("OK", "B"), name="B")
    _ready(alice, pid, a["id"])
    hold, go = threading.Event(), threading.Event()
    real = rt.diagnostics
    from ontoforge.api import llm_custom as route

    def slow(code, fname="<llm-custom>"):
        hold.set()
        go.wait(5)
        return real(code, fname)
    monkeypatch.setattr(route.rt, "diagnostics", slow)
    th = threading.Thread(target=lambda: alice.post(f"{A}/projects/{pid}/{b['id']}/approve", json={"sha256": b["sha256"], "fingerprint": b["fingerprint"]}, rev=None))
    th.start()
    assert hold.wait(5)
    monkeypatch.setattr(route.rt, "diagnostics", real)
    assert alice.post(f"{A}/projects/{pid}/{a['id']}/revoke", rev=None).status_code == 200
    go.set()
    th.join(10)
    assert m.get(pid, a["id"]).approved is False
    assert m.get(pid, b["id"]).approved is True


def test_approve_refused_if_changed_during_diagnostics(users, monkeypatch):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid, ECHO)
    from ontoforge.api import llm_custom as route
    real = rt.diagnostics
    out = {}
    hold, go = threading.Event(), threading.Event()

    def slow(code, fname="<llm-custom>"):
        hold.set()
        go.wait(5)
        return real(code, fname)
    monkeypatch.setattr(route.rt, "diagnostics", slow)
    th = threading.Thread(target=lambda: out.update(r=alice.post(f"{A}/projects/{pid}/{p['id']}/approve", json={"sha256": p["sha256"], "fingerprint": p["fingerprint"]}, rev=None)))
    th.start()
    assert hold.wait(5)
    monkeypatch.setattr(route.rt, "diagnostics", real)
    assert alice.put(f"{A}/projects/{pid}/{p['id']}", json={"env": ["L90_TEST_KEY"]}, rev=None).status_code == 200
    go.set()
    th.join(10)
    assert out["r"].status_code == 409 and m.get(pid, p["id"]).approved is False


# ---- SEC-L90-04 : usage borné ------------------------------------------------------------------------------------------------------

def test_usage_values_are_clamped(users):
    code = _code('def complete(self, req):\n    req.usage.record(cost=1e308, input_tokens=1e300)\n    req.usage.record(cost=1e308)\n'
                 '    req.usage.record(cost=float("nan"), output_tokens=float("inf"))\n    return "ok"')
    pid, p = _provider(users, code)
    from ontoforge.assistant.providers import get_provider
    with rs.project_scope(pid):
        get_provider(p["provider_id"]).complete("s", [{"role": "user", "content": "x"}])
    row = rt.read_usage()[f"{pid}/{p['id']}"]
    raw = rt.usage_path().read_text()
    rt.forget_usage(pid, p["id"])
    assert math.isfinite(row["cost"]) and row["cost"] <= 2 * rt.MAX_COST_PER_RECORD
    assert row["input_tokens"] <= rt.MAX_TOKENS_PER_RECORD and row["output_tokens"] == 0
    assert "Infinity" not in raw and "NaN" not in raw


def test_usage_record_rejects_odd_types():
    u = rt.Usage()
    u.record(input_tokens="12", output_tokens=-5, cost=True, currency="EUR<script>")
    u.record(input_tokens=object(), cost="1e400")
    s = u.snapshot()
    assert s["input_tokens"] == 12 and s["output_tokens"] == 0 and math.isfinite(s["cost"]) and s["currency"] == "EURscri"


# ---- SEC-L90-05 : code trompeur -----------------------------------------------------------------------------------------------------

def test_review_aids_flag_deceptive_source():
    deceptive = ['x = "\u202e}" # bidi', "\uff45\uff58\uff45\uff43('1')", "a = 1" + " " * 5000 + "; import os", "x = 1\u200b", "y = '\u2028'",
                 "\ufeffz = 1", "w = '\x1b[2J'"]
    for c in deceptive:
        d = [x for x in rt.diagnostics(_code("pass") + c + "\n") if x["severity"] == "error"]
        assert any(w in x["message"].lower() for x in d for w in ("unicode", "invisible", "ligne")), repr(c[:20])


def test_review_aids_accept_accents_in_text_and_comments():
    ok = _code('def complete(self, req):\n    return "Réponse « prête »"  # commentaire accentué')
    assert [x for x in rt.diagnostics(ok) if x["severity"] == "error"] == []


def test_deceptive_code_cannot_be_approved_nor_executed(users):
    alice = users["alice"]
    pid = _project(alice)
    code = ECHO.replace('return "OK "', 'return "OK\u202e "')
    p = _create(alice, pid, code)
    r = alice.post(f"{A}/projects/{pid}/{p['id']}/approve", json={"sha256": p["sha256"], "fingerprint": p["fingerprint"]}, rev=None)
    assert r.status_code == 422 and "bidirectionnel" in r.json()["detail"]
    r = alice.post(f"{A}/projects/{pid}/{p['id']}/test", json={"code": code}, rev=None).json()
    assert r["executed"] is False


def test_front_editor_highlights_special_chars_and_approval_confirms():
    root = Path(__file__).resolve().parents[2] / "frontend" / "src"
    assert "highlightSpecialChars" in (root / "CodeEditor.tsx").read_text(encoding="utf-8")
    sec = (root / "screens" / "settings" / "CustomLlmSection.tsx").read_text(encoding="utf-8")
    assert "cllm-approve-confirm" in sec and "fingerprint" in sec


# ---- SEC-L90-06 et 07 : secrets ------------------------------------------------------------------------------------------------------

def test_masking_covers_trivial_transforms(users):
    code = _code('def complete(self, req):\n    import base64\n    raise RuntimeError("boom " + ctx.env["L90_TEST_KEY"][::-1] + " " + '
                 'base64.b64encode(ctx.env["L90_TEST_KEY"].encode()).decode())')
    pid, p = _provider(users, code, env=["L90_TEST_KEY"])
    r = users["alice"].post(f"{A}/projects/{pid}/{p['id']}/test", json={}, rev=None)
    import base64
    assert KEYVAL[::-1] not in r.text and base64.b64encode(KEYVAL.encode()).decode().rstrip("=") not in r.text


def test_ctx_repr_does_not_hold_secret_values():
    ctx = rt.Context(env={"K": KEYVAL}, model="m", extra={}, provider_id="custom:p:x", project_id="p", secrets=(KEYVAL,))
    assert KEYVAL not in repr(ctx)


@pytest.mark.parametrize("name", ["PIP_INDEX_URL", "PIP_EXTRA_INDEX_URL", "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY", "PYTHONPATH",
                                  "PYTHONSTARTUP"])
def test_env_denylist_pip_python_proxy(users, name):
    alice = users["alice"]
    pid = _project(alice)
    assert alice.post(f"{A}/projects/{pid}", json={"name": "x", "code": ECHO, "env": [name]}, rev=None).status_code == 422


def test_extra_cannot_carry_a_literal_secret(users):
    alice = users["alice"]
    pid = _project(alice)
    fake = "sk-" + "a1B2" * 8
    for extra in ({"api_key": fake}, {"api_key": "x"}, {"client-secret": "x"}, {"AWS.SessionToken": "x"}, {"region": fake}, {"password": "x"}):
        r = alice.post(f"{A}/projects/{pid}", json={"name": "x", "code": ECHO, "extra": extra}, rev=None)
        assert r.status_code == 422, extra
    r = alice.post(f"{A}/projects/{pid}", json={"name": "ok", "code": ECHO, "extra": {"max_tokens": 10, "region": "eu-west-3"}}, rev=None)
    assert r.status_code == 201, r.text


# ---- SEC-L90-08 : audit après écriture, journal des exécutions ----------------------------------------------------------------------

def test_audit_is_not_written_for_failed_actions(users, monkeypatch):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid, ECHO)
    n0 = len(_audit_rows())

    def boom(*a, **k):
        raise OSError("disk full")
    monkeypatch.setattr(m, "save", boom)
    try:
        alice.post(f"{A}/projects/{pid}/{p['id']}/approve", json={"sha256": p["sha256"], "fingerprint": p["fingerprint"]}, rev=None)
    except Exception:  # noqa: BLE001
        pass
    assert not [r for r in _audit_rows()[n0:] if r["action"] == "llm_custom_approve"]


def test_failed_audit_rolls_back_the_write(users, monkeypatch):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid, ECHO)
    from ontoforge.collab import access

    def boom(*a, **k):
        raise OSError("audit down")
    monkeypatch.setattr(access, "admin_audit", boom)
    try:
        alice.post(f"{A}/projects/{pid}/{p['id']}/approve", json={"sha256": p["sha256"], "fingerprint": p["fingerprint"]}, rev=None)
    except Exception:  # noqa: BLE001
        pass
    assert m.get(pid, p["id"]).approval is None


def test_executions_are_logged_without_content(users):
    pid, p = _provider(users, env=["L90_TEST_KEY"], shared=True)
    from ontoforge.assistant.providers import get_provider
    with rs.project_scope(pid):
        get_provider(p["provider_id"]).complete("s", [{"role": "user", "content": "secret prompt text"}])
    rows = [json.loads(x) for x in rt.calls_path().read_text().splitlines()]
    mine = [r for r in rows if r["project"] == pid and r["provider"] == p["id"]]
    assert mine and mine[-1]["outcome"] == "ok" and mine[-1]["sha256"] == m.get(pid, p["id"]).sha and mine[-1]["actor"]
    raw = rt.calls_path().read_text()
    assert "secret prompt text" not in raw and KEYVAL not in raw


# ---- SEC-L90-09 : code pathologique ----------------------------------------------------------------------------------------------------

def test_diagnostics_never_crash_on_pathological_code():
    for code in ("(" * 60000, "[" * 60000, "1" + "+1" * 30000, "x=" + "(" * 190 + ")" * 190, "\x0c" * 1000, "def f(:\n" * 100, "\ufeff" + "x", "a\\\n" * 20000,
                 "if 1:\n" + " " * 200000 + "x", "lambda:" * 5000 + "1", "-" * 60000 + "1", "not " * 30000 + "1", "async def f():\n await 1\n" * 1000):
        d = rt.diagnostics(code)
        assert isinstance(d, list)


def test_pathological_code_routes_answer_422_not_500(users):
    alice = users["alice"]
    pid = _project(alice)
    code = "not " * 15000 + "1\n"
    p = _create(alice, pid, code)
    r = alice.post(f"{A}/diagnostics", json={"code": code}, rev=None)
    assert r.status_code == 200 and r.json()["diagnostics"][0]["severity"] == "error"
    assert alice.post(f"{A}/projects/{pid}/{p['id']}/approve", json={"sha256": p["sha256"], "fingerprint": p["fingerprint"]}, rev=None).status_code == 422
    assert alice.put(f"{A}/projects/{pid}/{p['id']}", json={"code": "lambda:" * 5000 + "1"}, rev=None).status_code in (200, 422)


# ---- SEC-L90-10 : empreinte de la configuration et signature ---------------------------------------------------------------------------

@pytest.mark.parametrize("patch", [{"env": ["L90_TEST_KEY"]}, {"extra": {"region": "x"}}, {"model": "other"}, {"timeout_s": 7}, {"shared": True}])
def test_config_change_invalidates_approval(users, patch):
    alice = users["alice"]
    pid, p = _provider(users)
    v = alice.put(f"{A}/projects/{pid}/{p['id']}", json=patch, rev=None).json()
    assert v["approved"] is False and v["configured"] is False
    assert alice.put(f"{A}/projects/{pid}/{p['id']}", json={"name": "renamed"}, rev=None).json()["approved"] is False


def test_rename_keeps_approval(users):
    pid, p = _provider(users)
    assert users["alice"].put(f"{A}/projects/{pid}/{p['id']}", json={"name": "renamed"}, rev=None).json()["approved"] is True


def test_approve_with_stale_fingerprint_is_refused(users):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid, ECHO)
    r = alice.post(f"{A}/projects/{pid}/{p['id']}/approve", json={"sha256": p["sha256"], "fingerprint": "0" * 64}, rev=None)
    assert r.status_code == 409
    r = alice.post(f"{A}/projects/{pid}/{p['id']}/approve", json={"sha256": p["sha256"], "fingerprint": p["fingerprint"]}, rev=None)
    assert r.status_code == 200 and r.json()["approved"] and "sig" not in r.json()["approval"]


def test_forged_or_copied_approval_is_invalid(users):
    from ontoforge.projects import store
    alice = users["alice"]
    pid, p = _provider(users)
    d = json.loads((Path(os.environ["ONTOFORGE_DATA"]) / "projects" / pid / "llm-custom.json").read_text())
    good = dict(d["providers"][0]["approval"])
    # approbation écrite à la main (sans signature, ou signature d'une autre clé)
    for forged in ({"sha256": good["sha256"], "config": good["config"], "by": "x", "at": "y"},
                   {**good, "sig": "0" * 64}, {**good, "by": "mallory"}):
        d["providers"][0]["approval"] = forged
        store.write_file(pid, "llm-custom.json", json.dumps(d))
        assert m.get(pid, p["id"]).approved is False, forged
    # approbation valide recopiée dans un autre projet : invalide (projet dans la signature)
    d["providers"][0]["approval"] = good
    store.write_file(pid, "llm-custom.json", json.dumps(d))
    assert m.get(pid, p["id"]).approved is True        # la vraie approbation, remise en place, est valable
    pid2 = _project(alice, "P93b")
    store.write_file(pid2, "llm-custom.json", json.dumps(d))
    assert m.get(pid2, p["id"]).approved is False


# ---- SEC-L90-11 : places par fournisseur, extinction automatique ------------------------------------------------------------------------

def test_stuck_provider_keeps_only_its_own_slots_and_is_auto_disabled(users, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM_CONCURRENCY", "8")
    monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM_CONCURRENCY_PER_PROVIDER", "2")
    builtins._L93_STOP = False
    stuck = _code('def complete(self, req):\n    import builtins, time\n    while not getattr(builtins, "_L93_STOP", False):\n        time.sleep(0.01)\n    return "x"')
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid, stuck, timeout_s=1)
    q = _create(alice, pid, ECHO, name="healthy")
    _ready(alice, pid, p["id"]); _ready(alice, pid, q["id"])
    from ontoforge.assistant.providers import LLMError, get_provider
    try:
        for i in range(3):
            with rs.project_scope(pid):
                prov = get_provider(p["provider_id"])
            with pytest.raises(LLMError, match="délai dépassé" if i < 2 else "CE fournisseur"):
                prov.complete("s", [{"role": "user", "content": "x"}])
        # un fournisseur sain garde ses places
        with rs.project_scope(pid):
            assert get_provider(q["provider_id"]).complete("s", [{"role": "user", "content": "x"}]).startswith("OK")
        # trois échecs de suite (2 délais, puis places tenues par le code bloqué) : éteint, journal d'administration
        cfg = m.get(pid, p["id"])
        assert cfg.enabled is False and cfg.approved is True
        assert any(r["action"] == "llm_custom_auto_disable" and r["target"] == f"{pid}/{p['id']}" for r in _audit_rows())
        with rs.project_scope(pid), pytest.raises(LLMError, match="désactivé"):
            get_provider(p["provider_id"])
    finally:
        builtins._L93_STOP = True
        time.sleep(0.3)


def test_busy_healthy_provider_is_not_auto_disabled():
    prov = rt.CodeProvider(m.CustomCodeConfig(id="c", name="C", code=ECHO), "p", track=True)
    for _ in range(5):
        rt.note_outcome(prov, "busy", time.monotonic())
    assert not any(k[0] == "p" for k in rt._timeouts)
