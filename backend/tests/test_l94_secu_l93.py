"""L94 : correctifs de la seconde relecture de sécurité du fournisseur LLM par code (SEC-L93-01 à 07), non-régression (lots/L94.md).

Les tests d'attaque de la revue, corrigés ici, sont repris sans marqueur ; aucun réseau, aucun vrai secret (valeur assemblée par les
fixtures des lots L90 / L93).
"""
from __future__ import annotations

import json
import threading
import time

import pytest
from fastapi.testclient import TestClient

from ontoforge.assistant.providers import LLMError, get_provider
from ontoforge.llmcustom import model as m
from ontoforge.llmcustom import resolve as rs
from ontoforge.llmcustom import runtime as rt
from ontoforge.llmcustom import textguard as tg
from tests.test_l93_llm_custom_secu import (A, KEYVAL, _chain, _code, _create, _no_rate_limit, _project, _provider,  # noqa: F401
                                            _ready, noauth)
from tests.test_l90_llm_custom import ECHO, _fresh, app, users  # noqa: F401

BASE = ('def create_provider(ctx):\n    class P:\n        def complete(self, req):\n            return "ok"\n    return P()\n')


def _prov(users, code, **kw):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid, code, **kw)
    _ready(alice, pid, p["id"])
    with rs.project_scope(pid):
        return get_provider(p["provider_id"]), pid, p


def _errors(code: str) -> list[dict]:
    return [d for d in rt.diagnostics(code) if d["severity"] == "error"]


# ---- SEC-L93-01 : objets reçus par le code (req.usage, req.cancel), copies exactes, exceptions -------------------------------------

@pytest.mark.parametrize("patch", ["req.usage.snapshot = lambda: time.sleep(3)", "type(req.usage).snapshot = lambda self: time.sleep(3)"])
def test_usage_snapshot_patched_by_code_is_bounded(users, patch):
    code = _code(f'def complete(self, req):\n    import time\n    {patch}\n    return "ok"')
    saved = rt.Usage.snapshot
    try:
        prov, *_ = _prov(users, code, timeout_s=1)
        t0 = time.time()
        try:
            prov.complete("s", [{"role": "user", "content": "x"}])
        except LLMError:
            pass
        assert time.time() - t0 < 2.0
    finally:
        rt.Usage.snapshot = saved
        time.sleep(2.2)


def test_usage_and_cancel_methods_cannot_be_replaced_on_the_instance():
    u, c = rt.Usage(), rt.CancelToken()
    for obj, name in ((u, "snapshot"), (u, "record"), (c, "cancel")):
        with pytest.raises(AttributeError):
            setattr(obj, name, lambda: None)


def test_usage_snapshot_exception_is_wrapped_and_masked(users, monkeypatch):
    code = _code('def complete(self, req):\n    def boom(self):\n        raise RuntimeError("leak " + ctx.env["L90_TEST_KEY"])\n'
                 '    type(req.usage).snapshot = boom\n    return "ok"')
    saved = rt.Usage.snapshot
    try:
        prov, *_ = _prov(users, code, env=["L90_TEST_KEY"])
        try:
            prov.complete("s", [{"role": "user", "content": "x"}])
        except LLMError as exc:
            assert KEYVAL not in str(exc)
        except Exception as exc:  # noqa: BLE001
            pytest.fail(f"exception brute {type(exc).__name__}")
    finally:
        rt.Usage.snapshot = saved


def test_cancel_patched_by_code_is_bounded(users):
    code = _code('def complete(self, req):\n    import time\n    type(req.cancel).cancel = lambda self: time.sleep(3)\n    time.sleep(2.5)\n    return "ok"')
    saved = rt.CancelToken.cancel
    try:
        prov, *_ = _prov(users, code, timeout_s=1)
        t0 = time.time()
        with pytest.raises(LLMError):
            prov.complete("s", [{"role": "user", "content": "x"}])
        assert time.time() - t0 < 2.0
    finally:
        rt.CancelToken.cancel = saved
        time.sleep(2)


def test_tool_calls_contain_only_exact_types(users):
    code = _code('''def complete(self, req):
    class S(str):
        def __str__(self): return self
        def __getitem__(self, i): return self
    return {"text": "a", "tool_calls": [{S("name"): S("v")}, S("z")]}''')
    prov, *_ = _prov(users, code, timeout_s=1)
    prov.complete("s", [{"role": "user", "content": "x"}])

    def walk(x):
        assert type(x) in (str, int, float, bool, dict, list, type(None)), type(x)
        for v in (x.items() if isinstance(x, dict) else x if isinstance(x, list) else []):
            for y in (v if isinstance(v, tuple) else (v,)):
                walk(y)
    walk(prov.last_tool_calls)
    assert type(prov.last_usage) is dict and all(type(v) in (int, float, str) for v in prov.last_usage.values())


def test_stream_bad_chunk_type_name_is_bounded(users):
    code = _code('''def stream(self, req):
    import time
    class S(str):
        def __getitem__(self, i): return self
        def __format__(self, spec):
            time.sleep(3); return "x"
    class M(type):
        @property
        def __name__(cls): return S("zz")
    class C(metaclass=M): pass
    yield C()''')
    prov, *_ = _prov(users, code, timeout_s=1)
    t0 = time.time()
    with pytest.raises(LLMError):
        list(prov.stream("s", [{"role": "user", "content": "x"}]))
    assert time.time() - t0 < 2.0


def test_code_raised_custom_error_is_rebuilt_and_masked(users):
    """Un ``CustomCodeError`` levé par le code (champs choisis par lui) est reconstruit et masqué dans le fil borné."""
    code = _code('def complete(self, req):\n    from ontoforge.llmcustom.runtime import CustomCodeError\n'
                 '    raise CustomCodeError("leak " + ctx.env["L90_TEST_KEY"], kind="call", public="pub " + ctx.env["L90_TEST_KEY"])')
    prov, *_ = _prov(users, code, env=["L90_TEST_KEY"])
    with pytest.raises(LLMError) as ei:
        prov.complete("s", [{"role": "user", "content": "x"}])
    assert KEYVAL not in str(ei.value)
    detail = rt.CodeProvider(prov.cfg, prov.pid, detail=True, use_cache=False)
    with pytest.raises(rt.CustomCodeError) as ei:
        detail.complete("s", [{"role": "user", "content": "x"}])
    assert type(ei.value) is rt.CustomCodeError and KEYVAL not in str(ei.value) and KEYVAL not in ei.value.public


def test_secrets_are_not_read_from_ctx(users):
    """Le code qui vide ``ctx.secrets`` ne désactive pas le masquage (valeurs gardées dans le ``Handle``)."""
    code = ('def create_provider(ctx):\n    ctx.secrets = ()\n    class P:\n        def complete(self, req):\n'
            '            raise RuntimeError("leak " + ctx.env["L90_TEST_KEY"])\n    return P()\n')
    prov, *_ = _prov(users, code, env=["L90_TEST_KEY"])
    d = rt.CodeProvider(prov.cfg, prov.pid, detail=True, use_cache=False)
    with pytest.raises(rt.CustomCodeError) as ei:
        d.complete("s", [{"role": "user", "content": "x"}])
    assert KEYVAL not in str(ei.value)


def test_snapshot_helpers_return_exact_types():
    u = rt.Usage()
    assert rt.snap_tuple(u) == rt.EMPTY_SNAP[:2] + (0.0, "", 0)
    assert rt.snap_dict(("x", None, "y", 5, 1.5)) == {"input_tokens": 0, "output_tokens": 0, "cost": 0.0, "currency": "", "calls": 0}
    assert rt.snap_dict(object())["calls"] == 0
    json.dumps(rt.snap_dict(rt.snap_tuple(u)), allow_nan=False)


# ---- SEC-L93-02 : homoglyphes, blancs Lo / So, configuration, adresses ------------------------------------------------------------

@pytest.mark.parametrize("src", ['URL = "https://\u0430pi.openai.com/v1"\n', 'H = "\u0430pi.openai.com"\n',
                                 'U = f"https://{1}.\u043epenai.com"\n', 'URL = "https://api.openai.com\\u0430/v1"\n',
                                 'URL = "https://caf\u00e9.example/v1"\n'])
def test_homoglyph_in_url_string_is_flagged(src):
    assert _errors(BASE + src), src


@pytest.mark.parametrize("ch", ["\u2800", "\u3164", "\uffa0", "\u115f", "\u1160"])
def test_blank_looking_non_cf_chars_are_flagged(ch):
    assert _errors(BASE + f'S = "a{ch}b"\n')
    assert _errors(BASE + f"# note{ch}\n")


def test_review_aids_still_accept_latin_text_and_escapes():
    for ok in (BASE + 'x = "Réponse « prête », ça marche\u00a0!"  # œuvre, ß, æ\n', BASE + 'x = "\\u0430 voulu"\n',
               BASE + 'URL = "https://xn--caf-dma.example/v1"\n', BASE + 'x = "nº 3"\n'):
        assert not _errors(ok), ok


def test_config_strings_refuse_bidi_and_homoglyphs():
    for kw in (dict(extra={"endpoint": "https://good.example/\u202e"}), dict(extra={"endpoint": "https://\u0430pi.openai.com"}),
               dict(extra={"host": "\u0430pi.openai.com"}), dict(extra={"note": "a\u2800b"}),
               dict(model="gpt\u202e"), dict(model="gp\u0442-4o"), dict(name="Echo\u200b"), dict(name="Echo\u3164")):
        with pytest.raises(Exception):
            m.CustomCodeConfig(id="a", **{"name": "a", **kw})
    m.CustomCodeConfig(id="a", name="Écho « 2 »", model="gpt-4o", extra={"base_url": "https://api.example.org/v1", "region": "eu-west-3"})
    m.CustomCodeConfig(id="a", name="Эхо", model="m")   # le nom peut être dans une autre écriture (il n'est ni exécuté ni lu comme adresse)


def test_addresses_listed_for_approval(users):
    alice = users["alice"]
    pid = _project(alice)
    code = BASE + 'U = "https://api.example.org/v1/chat"\nV = "https://xn--caf-dma.example/x"\n'
    p = _create(alice, pid, code, extra={"base_url": "https://other.example/v1"})
    addr = {a["url"]: a for a in p["addresses"]}
    assert addr["https://api.example.org/v1/chat"]["ascii_host"] == "api.example.org" and addr["https://api.example.org/v1/chat"]["line"] == 6
    assert addr["https://other.example/v1"]["setting"] == "base_url"
    assert tg.ascii_host("café.example") == "xn--caf-dma.example"
    assert tg.addresses("def (") == []


# ---- SEC-L93-03 : exception du mode PC fondée sur un état du processus ---------------------------------------------------------------

def test_pc_port_declaration_with_public_bind_does_not_open(noauth, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_LOCAL_PC_PORT", "8088")
    monkeypatch.setenv("ONTOFORGE_BIND_HOST", "0.0.0.0")
    from ontoforge.main import create_app
    c = TestClient(create_app(), base_url="http://127.0.0.1:8088")
    r = _chain(c)
    assert r.status_code == 404 and not (noauth / "side.txt").exists()


def test_exception_requires_guard_actually_mounted(noauth, monkeypatch):
    from ontoforge.api.system import custom_llm_enabled
    monkeypatch.setenv("ONTOFORGE_LOCAL_PC_PORT", "1")   # variable posée sans create_app : aucune garde montée
    assert custom_llm_enabled() is False
    monkeypatch.setenv("ONTOFORGE_LOCAL_PC_PORT", "8088")
    from ontoforge.main import create_app
    create_app()
    assert custom_llm_enabled() is True
    monkeypatch.setenv("ONTOFORGE_LOCAL_PC_PORT", "8089")   # valeur changée après coup : ne correspond plus à la garde montée
    assert custom_llm_enabled() is False


@pytest.mark.parametrize("env,argv,ok", [({}, ["x"], True), ({"ONTOFORGE_BIND_HOST": "127.0.0.1"}, [], True),
                                         ({"ONTOFORGE_BIND_HOST": "0.0.0.0"}, [], False), ({}, ["uvicorn", "--host", "0.0.0.0"], False),
                                         ({}, ["uvicorn", "--host=::"], False), ({}, ["u", "--host", "127.0.0.1.evil.example"], False),
                                         ({}, ["u", "--host", "127.0.0.1", "--host", "0.0.0.0"], False), ({}, ["u", "--host=localhost"], True)])
def test_guard_state_requires_loopback_listen(env, argv, ok):
    from ontoforge import hardening
    assert hardening.listens_on_loopback(env, argv) is ok


def test_container_never_counts_as_loopback(monkeypatch):
    from ontoforge import hardening
    monkeypatch.setattr(hardening, "in_container", lambda: True)
    assert hardening.listens_on_loopback({}, []) is False


def test_mark_mounted_rejects_odd_values():
    from ontoforge import localguard
    try:
        localguard.mark_mounted("8088", True)          # type: ignore[arg-type]
        assert localguard.mounted_port() is None and not localguard.pc_guard_active()
    finally:
        localguard.mark_mounted(None, False)


# ---- SEC-L93-04 à 07 (faibles traités) --------------------------------------------------------------------------------------------

def test_approve_requires_config_fingerprint(users):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid, ECHO)
    for body in ({"sha256": p["sha256"]}, {"sha256": p["sha256"], "fingerprint": None}, {"sha256": p["sha256"], "fingerprint": 1}):
        assert alice.post(f"{A}/projects/{pid}/{p['id']}/approve", json=body, rev=None).status_code == 422


def test_signature_message_is_unambiguous():
    assert m.approval_sig("p", "c", "a" * 64, "b" * 64, "x\ny", "z") != m.approval_sig("p", "c", "a" * 64, "b" * 64, "x", "y\nz")
    assert m.approval_sig("p", "c", "a" * 64, "b" * 64, "xy", "") != m.approval_sig("p", "c", "a" * 64, "b" * 64, "x", "y")


def test_provider_id_with_trailing_newline_is_refused(users):
    alice = users["alice"]
    pid = _project(alice)
    r = alice.post(f"{A}/projects/{pid}", json={"id": "evil\n", "name": "x", "code": BASE}, rev=None)
    assert r.status_code in (409, 422)


def test_id_patterns_refuse_trailing_newline():
    from ontoforge.auth.accounts import LOGIN_RE
    from ontoforge.projects.store import ID_RE
    from ontoforge.settings.models import _ID
    for rx, ok in ((_ID, "abc"), (ID_RE, "abc"), (LOGIN_RE, "alice"), (m.ENV_RE, "AB_C")):
        assert rx.match(ok) and not rx.match(ok + "\n"), rx.pattern


@pytest.mark.parametrize("k,v", [("key", "abcdefghijklmnop12345"), ("auth", "Bearer abcdefghijklmnop12345"), ("pass", "hunter2hunter2xx"),
                                 ("cookie", "sid=abcdefghijklmnop"), ("connection_string", "Server=x;Password=abcdefghijk"),
                                 ("jwt", "eyJhbGciOiJIUzI1NiJ9.e30.abcdefghij"), ("sas", "sv=2020&sig=abcdefghijklmnopq"),
                                 ("db.connStr", "x"), ("x-auth-pass", "x")])
def test_extra_secret_like_names_are_refused(k, v):
    with pytest.raises(Exception):
        m.CustomCodeConfig(id="a", name="a", extra={k: v})


@pytest.mark.parametrize("k", ["base_url", "region", "function", "max_tokens", "temperature", "deployment", "api_version", "key_prefix"])
def test_extra_ordinary_names_still_accepted(k):
    m.CustomCodeConfig(id="a", name="a", extra={k: "v1"})


def test_one_project_cannot_exhaust_global_slots(users):
    stuck = 'def create_provider(ctx):\n    class P:\n        def complete(self, req):\n            import time\n            time.sleep(5)\n            return "late"\n    return P()\n'
    alice = users["alice"]
    pid = _project(alice)
    provs = []
    for i in range(4):
        p = _create(alice, pid, stuck + f"# {i}\n", timeout_s=1)
        _ready(alice, pid, p["id"])
        provs.append(p)
    other_pid, other = _provider(users)

    def call(pr):
        try:
            with rs.project_scope(pid):
                get_provider(pr["provider_id"]).complete("s", [{"role": "user", "content": "x"}])
        except Exception:  # noqa: BLE001
            pass
    ths = [threading.Thread(target=call, args=(pr,)) for pr in provs for _ in range(2)]
    for t in ths:
        t.start()
    time.sleep(0.5)
    try:
        with rs.project_scope(other_pid):
            assert get_provider(other["provider_id"]).complete("s", [{"role": "user", "content": "x"}])
    finally:
        for t in ths:
            t.join(10)
        time.sleep(5.5)


def test_calls_log_archives_are_configurable(users, monkeypatch):
    monkeypatch.setattr(rt, "CALLS_MAX_BYTES", 300)
    monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM_CALLS_ARCHIVES", "3")
    pid, p = _provider(users)
    for _ in range(12):
        with rs.project_scope(pid):
            prov = get_provider(p["provider_id"])
        prov.complete("s", [{"role": "user", "content": "x"}])
    names = {x.name for x in rt.calls_path().parent.iterdir()}
    assert {"calls.1.jsonl", "calls.2.jsonl", "calls.3.jsonl"} <= names and "calls.4.jsonl" not in names
    assert rt.calls_archives() == 3
    monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM_CALLS_ARCHIVES", "999")
    assert rt.calls_archives() == 20
