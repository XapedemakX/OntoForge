"""L90 : fournisseurs LLM par code (lots/L90.md, CA-01 à CA-13)."""
import io
import json
import os
import time
import zipfile

import pytest
from fastapi.testclient import TestClient

from ontoforge.auth import limiter, passwords
from ontoforge.llmcustom import model as m
from ontoforge.llmcustom import packages as pk
from ontoforge.llmcustom import runtime as rt

PW = "correct horse battery"
HASH = passwords.hash_password(PW)
ENV = {"ONTOFORGE_AUTH": "password", "ONTOFORGE_SECRET_KEY": "k" * 48,
       "ONTOFORGE_AUTH_USERS": f"alice:{HASH};bob:{HASH};carol:{HASH}", "ONTOFORGE_AUTH_ADMINS": "alice"}
A = "/api/admin/llm-custom"
# valeur de variable assemblée à l'exécution (aucun littéral de clé dans le dépôt)
SECRET_VALUE = "-".join(["zeta", "omega", "sigma", str(os.getpid()), "xyz"])

ECHO = '''
def create_provider(ctx):
    class P:
        context_limit = 1000
        output_limit = 100
        def complete(self, req):
            req.usage.record(input_tokens=3, output_tokens=2, cost=0.01, currency="EUR")
            return "OK " + req.messages[-1]["content"] + " " + ctx.model
    return P()
'''
STREAM_ONLY = '''
def create_provider(ctx):
    class P:
        def stream(self, req):
            yield "A"
            yield "B"
    return P()
'''
LEAK = '''
def create_provider(ctx):
    class P:
        def complete(self, req):
            raise RuntimeError("boom " + ctx.env["L90_TEST_KEY"])
    return P()
'''
SLOW = '''
def create_provider(ctx):
    class P:
        def complete(self, req):
            req.cancel.wait(10)
            return "late"
    return P()
'''
BIG = '''
def create_provider(ctx):
    class P:
        def complete(self, req):
            return "x" * 5000
    return P()
'''
SIDE = '''
import os
open(os.environ["L90_SIDE_FILE"], "w").write("ran")
def create_provider(ctx):
    class P:
        def complete(self, req):
            return "ok"
    return P()
'''


@pytest.fixture(scope="module")
def app(tmp_path_factory):
    mp = pytest.MonkeyPatch()
    tmp = tmp_path_factory.mktemp("l90")
    mp.setenv("ONTOFORGE_DATA", str(tmp))
    mp.setenv("ONTOFORGE_LOCAL_STORE_DIR", str(tmp / "ls"))
    mp.setenv("ONTOFORGE_CUSTOM_LLM_PACKAGES", str(tmp / "pk"))
    mp.setenv("ONTOFORGE_CUSTOM_LLM", "1")
    mp.setenv("L90_TEST_KEY", SECRET_VALUE)
    for k in ("ONTOFORGE_PUBLIC", "ONTOFORGE_AUTH_USERS_FILE", "ONTOFORGE_ACCOUNTS_FILE"):
        mp.delenv(k, raising=False)
    for k, v in ENV.items():
        mp.setenv(k, v)
    limiter.reset()
    from ontoforge.main import create_app
    a = create_app()
    a.data_dir = tmp
    yield a
    mp.undo()


@pytest.fixture(autouse=True)
def _fresh(monkeypatch):
    limiter.reset()
    rt.clear_cache()
    monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM", "1")


class User:
    def __init__(self, app, name):
        self.c = TestClient(app, base_url="https://testserver")
        r = self.c.post("/api/auth/login", json={"username": name, "password": PW})
        assert r.status_code == 200, r.text
        self.name, self.csrf = name, r.json()["csrf"]

    def req(self, method, url, rev="*", **kw):
        h = {"X-CSRF-Token": self.csrf, **kw.pop("headers", {})}
        if rev is not None and method not in ("GET", "HEAD"):
            h["If-Match"] = str(rev)
        return self.c.request(method, url, headers=h, **kw)

    def get(self, url, **kw): return self.req("GET", url, **kw)
    def post(self, url, **kw): return self.req("POST", url, **kw)
    def put(self, url, **kw): return self.req("PUT", url, **kw)
    def delete(self, url, **kw): return self.req("DELETE", url, **kw)


@pytest.fixture(scope="module")
def users(app):
    return {n: User(app, n) for n in ("alice", "bob", "carol")}


def _project(alice, name="P90", member=None):
    pid = alice.post("/api/projects", json={"name": name}, rev=None).json()["id"]
    if member:
        assert alice.post(f"/api/projects/{pid}/access/members", json={"login": member, "role": "editor"}, rev=None).status_code == 200
    return pid


def _create(alice, pid, code=ECHO, **kw):
    r = alice.post(f"{A}/projects/{pid}", json={"name": kw.pop("name", "Echo"), "model": "m1", "code": code, **kw}, rev=None)
    assert r.status_code == 201, r.text
    return r.json()


def _ready(alice, pid, cid):
    view = next(p for p in alice.get(f"{A}/projects/{pid}").json()["providers"] if p["id"] == cid)
    sha = view["sha256"]
    assert alice.post(f"{A}/projects/{pid}/{cid}/approve", json={"sha256": sha, "fingerprint": view["fingerprint"]}, rev=None).status_code == 200
    assert alice.post(f"{A}/projects/{pid}/{cid}/enable", json={"enabled": True}, rev=None).status_code == 200


def _chat_provider(user, pid):
    return [p for p in user.get(f"/api/assistant/status?project_id={pid}").json()["providers"] if p["kind"] == "custom_code"]


# ---- CA-01 : drapeau --------------------------------------------------------------------------------------------------------------

def test_flag_off_everything_404(users, monkeypatch):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid)
    _ready(alice, pid, p["id"])
    monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM", "")
    assert alice.get("/api/features/custom-llm").json() == {"enabled": False}
    for method, url in (("GET", f"{A}/projects/{pid}"), ("POST", f"{A}/projects/{pid}"), ("GET", f"{A}/templates"), ("GET", f"{A}/packages"),
                        ("POST", f"{A}/projects/{pid}/{p['id']}/test")):
        assert alice.req(method, url, json={}, rev=None).status_code == 404, url
    assert _chat_provider(alice, pid) == []
    from ontoforge.assistant.providers import LLMError, get_provider
    with pytest.raises(LLMError):
        get_provider(p["provider_id"])
    for v in ("0", "off", "maybe", "2"):
        monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM", v)
        assert alice.get("/api/features/custom-llm").json() == {"enabled": False}
    for v in ("1", "TRUE", "yes", "on"):
        monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM", v)
        assert alice.get("/api/features/custom-llm").json() == {"enabled": True}


def test_flag_enabled_default_semantics(monkeypatch):
    from ontoforge.api.system import flag_enabled
    monkeypatch.delenv("L90_X", raising=False)
    assert flag_enabled("L90_X") is True and flag_enabled("L90_X", default=False) is False
    monkeypatch.setenv("L90_X", "off")
    assert flag_enabled("L90_X") is False and flag_enabled("L90_X", default=False) is False
    monkeypatch.setenv("L90_X", "on")
    assert flag_enabled("L90_X") is True and flag_enabled("L90_X", default=False) is True


# ---- CA-02 : administrateur seulement ----------------------------------------------------------------------------------------------

def test_non_admin_forbidden(users):
    alice, bob = users["alice"], users["bob"]
    pid = _project(alice, member="bob")
    p = _create(alice, pid)
    for method, url, body in (("GET", f"{A}/projects/{pid}", None), ("POST", f"{A}/projects/{pid}", {"name": "x", "code": ECHO}),
                              ("PUT", f"{A}/projects/{pid}/{p['id']}", {"code": ECHO + "\n"}),
                              ("POST", f"{A}/projects/{pid}/{p['id']}/approve", {"sha256": p["sha256"], "fingerprint": p["fingerprint"]}),
                              ("POST", f"{A}/projects/{pid}/{p['id']}/enable", {"enabled": True}),
                              ("POST", f"{A}/projects/{pid}/{p['id']}/test", {}), ("DELETE", f"{A}/projects/{pid}/{p['id']}", None),
                              ("POST", f"{A}/packages/install", {"requirements": ["boto3"]}), ("GET", f"{A}/templates", None)):
        r = bob.req(method, url, json=body, rev=None)
        assert r.status_code == 403 and r.json()["code"] == "admin_only", (url, r.text)
    # un administrateur ne peut pas non plus créer un fournisseur de genre custom_code dans les réglages de l'instance
    r = alice.post("/api/settings/providers", json={"name": "x", "kind": "custom_code"}, rev=None)
    assert r.status_code == 422


# ---- CA-03 / CA-04 : création, approbation par empreinte -------------------------------------------------------------------------

def test_create_not_approved(users):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid, enabled=True, approval={"sha256": m.sha256(ECHO), "by": "x", "at": "y"})
    assert p["sha256"] == m.sha256(ECHO) and not p["approved"] and not p["enabled"] and not p["configured"]
    assert p["provider_id"] == f"custom:{pid}:{p['id']}"
    r = alice.post(f"{A}/projects/{pid}/{p['id']}/enable", json={"enabled": True}, rev=None)
    assert r.status_code == 409


def test_save_does_not_execute(users, tmp_path, monkeypatch):
    alice = users["alice"]
    side = tmp_path / "side.txt"
    monkeypatch.setenv("L90_SIDE_FILE", str(side))
    pid = _project(alice)
    p = _create(alice, pid, code=SIDE)
    alice.put(f"{A}/projects/{pid}/{p['id']}", json={"name": "Side 2"}, rev=None)
    alice.post(f"{A}/projects/{pid}/{p['id']}/approve", json={"sha256": p["sha256"], "fingerprint": p["fingerprint"]}, rev=None)
    alice.post(f"{A}/projects/{pid}/{p['id']}/test", json={}, rev=None)   # approuvé : exécuté au test
    assert side.read_text() == "ran"
    side.unlink()
    alice.post(f"{A}/projects/{pid}/{p['id']}/revoke", rev=None)
    r = alice.post(f"{A}/projects/{pid}/{p['id']}/test", json={}, rev=None).json()
    assert r["executed"] is False and not side.exists()
    data = alice.get(f"/api/projects/{pid}/export.krk").content
    assert not side.exists()


def test_approve_requires_matching_sha(users):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid)
    r = alice.post(f"{A}/projects/{pid}/{p['id']}/approve", json={"sha256": "0" * 64, "fingerprint": p["fingerprint"]}, rev=None)
    assert r.status_code == 409
    r = alice.post(f"{A}/projects/{pid}/{p['id']}/approve", json={"sha256": p["sha256"], "fingerprint": p["fingerprint"]}, rev=None)
    assert r.status_code == 200 and r.json()["approved"] and r.json()["approval"]["by"] == "alice"


def test_edit_invalidates_approval(users):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid)
    _ready(alice, pid, p["id"])
    from ontoforge.assistant.providers import get_provider
    from ontoforge.llmcustom.resolve import project_scope
    with project_scope(pid):
        assert get_provider(p["provider_id"]).complete("s", [{"role": "user", "content": "hi"}]).startswith("OK hi")
    r = alice.put(f"{A}/projects/{pid}/{p['id']}", json={"code": ECHO + "\n# une ligne\n"}, rev=None).json()
    assert not r["approved"] and r["approval_stale"] and r["enabled"]
    from ontoforge.assistant.providers import LLMError
    with pytest.raises(LLMError, match="non approuvé"), project_scope(pid):
        get_provider(p["provider_id"])
    # changer le nom seulement ne touche pas l'approbation
    _ready(alice, pid, p["id"])
    assert alice.put(f"{A}/projects/{pid}/{p['id']}", json={"name": "Autre"}, rev=None).json()["approved"]


# ---- CA-05 : utilisation ---------------------------------------------------------------------------------------------------------

def test_use_complete_and_usage(users, app):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid)
    _ready(alice, pid, p["id"])
    r = alice.post("/api/assistant/chat", json={"project_id": pid, "provider_id": p["provider_id"],
                                                "messages": [{"role": "user", "content": "bonjour"}]}, rev=None)
    assert r.status_code == 200, r.text
    u = rt.read_usage()[f"{pid}/{p['id']}"]
    assert u["calls"] >= 1 and u["input_tokens"] >= 3 and u["currency"] == "EUR"
    assert alice.get(f"{A}/projects/{pid}").json()["providers"][0]["usage"]["calls"] >= 1


def test_stream_only_and_complete_only():
    cfg = m.CustomCodeConfig(id="s", name="S", code=STREAM_ONLY, approval=None)
    prov = rt.CodeProvider(cfg, "p", detail=True, use_cache=False)
    assert prov.complete("s", [{"role": "user", "content": "x"}]) == "AB"
    assert list(prov.stream("s", [{"role": "user", "content": "x"}])) == ["A", "B"]
    cfg2 = m.CustomCodeConfig(id="c", name="C", code=ECHO, model="mm")
    prov2 = rt.CodeProvider(cfg2, "p", detail=True, use_cache=False)
    assert list(prov2.stream("s", [{"role": "user", "content": "x"}])) == ["OK x mm"]
    assert prov2.limits() == {"context_limit": 1000, "output_limit": 100}


# ---- CA-06 : portée --------------------------------------------------------------------------------------------------------------

def test_scope(users):
    alice, bob, carol = users["alice"], users["bob"], users["carol"]
    pid = _project(alice, member="bob")
    p = _create(alice, pid)
    _ready(alice, pid, p["id"])
    msg = {"project_id": pid, "provider_id": p["provider_id"], "messages": [{"role": "user", "content": "bonjour"}]}
    assert [x["id"] for x in _chat_provider(alice, pid)] == [p["provider_id"]]
    assert _chat_provider(bob, pid) == []
    r = bob.post("/api/assistant/chat", json=msg, rev=None)
    assert r.status_code in (404, 503) and "inconnu" in r.text
    v = alice.put(f"{A}/projects/{pid}/{p['id']}", json={"shared": True}, rev=None).json()
    assert v["approved"] is False   # L93 (SEC-L90-10) : la portée entre dans l'empreinte approuvée : nouvelle approbation
    _ready(alice, pid, p["id"])
    view = _chat_provider(bob, pid)
    assert [x["id"] for x in view] == [p["provider_id"]] and "code" not in view[0] and view[0]["configured"]
    assert bob.post("/api/assistant/chat", json=msg, rev=None).status_code == 200
    # carol n'a pas accès au projet : ni liste, ni appel (même avec l'identifiant)
    assert _chat_provider(carol, pid) == []
    r = carol.post("/api/assistant/draft", json={"text": "véhicule", "provider_id": p["provider_id"]}, rev=None)
    assert r.status_code in (404, 503) and "propre projet" in r.text   # hors projet : refusé avant tout contrôle d'accès
    r = carol.post("/api/assistant/chat", json={**msg, "project_id": pid}, rev=None)
    assert r.status_code == 404 and p["provider_id"] not in r.text   # projet inaccessible : « introuvable »
    # désactivé : plus listé pour bob
    alice.post(f"{A}/projects/{pid}/{p['id']}/enable", json={"enabled": False}, rev=None)
    assert _chat_provider(bob, pid) == []


def test_scope_own_project_only(users):
    """Décision de Jerem : un fournisseur par code ne sert que dans SON projet, même pour un compte qui a accès aux deux projets
    (administrateur compris) ; hors projet (assistant sans projet), refusé aussi."""
    alice, bob = users["alice"], users["bob"]
    pa = _project(alice, "A90", member="bob")
    pb = _project(alice, "B90", member="bob")
    p = _create(alice, pa, shared=True)
    _ready(alice, pa, p["id"])
    ok = {"project_id": pa, "provider_id": p["provider_id"], "messages": [{"role": "user", "content": "bonjour"}]}
    assert bob.post("/api/assistant/chat", json=ok, rev=None).status_code == 200
    for who in (alice, bob):
        r = who.post("/api/assistant/chat", json={**ok, "project_id": pb}, rev=None)
        assert r.status_code == 404 and "propre projet" in r.text, r.text
        assert who.post("/api/assistant/shapes", json={"project_id": pb, "provider_id": p["provider_id"]}, rev=None).status_code == 404
        r = who.post(f"/api/projects/{pb}/query/nl", json={"question": "véhicules", "provider_id": p["provider_id"]}, rev=None)
        assert r.status_code == 404 and "propre projet" in r.text, r.text
    # la liste du projet B ne propose pas le fournisseur de A
    assert _chat_provider(bob, pb) == [] and _chat_provider(alice, pb) == []
    # estimation d'un document : avec le projet du fournisseur, oui ; sans projet ou avec B, non
    doc = {"name": "d.txt", "pages": [{"page": 1, "text": "Un véhicule a un propriétaire."}]}
    assert bob.post("/api/assistant/document/estimate", json={"document": doc, "provider_id": p["provider_id"], "project_id": pa},
                    rev=None).status_code == 200
    for extra in ({}, {"project_id": pb}):
        r = bob.post("/api/assistant/document/estimate", json={"document": doc, "provider_id": p["provider_id"], **extra}, rev=None)
        assert r.status_code == 404 and "propre projet" in r.text, r.text
    # appel direct sans portée : refusé
    from ontoforge.assistant.providers import LLMError, get_provider
    from ontoforge.llmcustom.resolve import project_scope
    with pytest.raises(LLMError, match="propre projet"):
        get_provider(p["provider_id"])
    with pytest.raises(LLMError, match="propre projet"), project_scope(pb):
        get_provider(p["provider_id"])


# ---- CA-07 : test et diagnostics ------------------------------------------------------------------------------------------------

def test_test_syntax_error(users):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid)
    r = alice.post(f"{A}/projects/{pid}/{p['id']}/test", json={"code": "def create_provider(ctx):\n    return (\n"}, rev=None).json()
    assert r["ok"] is False and r["executed"] is False and r["diagnostics"][0]["line"] >= 2
    r = alice.post(f"{A}/diagnostics", json={"code": "x = 1\n"}, rev=None).json()
    assert "create_provider" in r["diagnostics"][0]["message"]


def test_test_runtime_error_masked(users):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid, code=LEAK, env=["L90_TEST_KEY"])
    assert p["env_present"] == {"L90_TEST_KEY": True} and SECRET_VALUE not in json.dumps(p)
    r = alice.post(f"{A}/projects/{pid}/{p['id']}/test", json={"code": LEAK}, rev=None)
    body = r.text
    assert r.json()["ok"] is False and SECRET_VALUE not in body and "***" in body and "RuntimeError" in body
    assert any(d.get("line") == 5 for d in r.json()["diagnostics"])
    ok = alice.post(f"{A}/projects/{pid}/{p['id']}/test", json={"code": ECHO}, rev=None).json()
    assert ok["ok"] and ok["sample"].startswith("OK ping") and ok["stream"]["chunks"] == 1 and ok["limits"]["output_limit"] == 100


# ---- CA-08 : bornes ----------------------------------------------------------------------------------------------------------------

def test_bounds_code_size(users, monkeypatch):
    alice = users["alice"]
    pid = _project(alice)
    monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM_CODE_MAX", "1024")
    r = alice.post(f"{A}/projects/{pid}", json={"name": "Big", "code": ECHO + "#" * 2000}, rev=None)
    assert r.status_code == 413


def test_bounds_timeout_and_response(monkeypatch):
    cfg = m.CustomCodeConfig(id="slow", name="Slow", code=SLOW, timeout_s=1)
    prov = rt.CodeProvider(cfg, "p", detail=True, use_cache=False)
    t0 = time.monotonic()
    with pytest.raises(rt.CustomCodeError, match="délai dépassé"):
        prov.complete("s", [{"role": "user", "content": "x"}])
    assert time.monotonic() - t0 < 5
    monkeypatch.setenv("ONTOFORGE_CUSTOM_LLM_RESPONSE_MAX", "1000")
    prov = rt.CodeProvider(m.CustomCodeConfig(id="big", name="Big", code=BIG), "p", detail=True, use_cache=False)
    with pytest.raises(rt.CustomCodeError, match="trop longue"):
        prov.complete("s", [{"role": "user", "content": "x"}])
    # non administrateur : erreur du code sans détail (ni message, ni ligne)
    prov = rt.CodeProvider(m.CustomCodeConfig(id="leak", name="Leak", code=LEAK, env=["L90_TEST_KEY"]), "p", detail=False, use_cache=False)
    with pytest.raises(Exception) as ei:
        prov.complete("s", [{"role": "user", "content": "x"}])
    assert "boom" not in str(ei.value) and "RuntimeError" in str(ei.value) and "Paramètres" in str(ei.value)


# ---- CA-09 : secrets ---------------------------------------------------------------------------------------------------------------

def test_secret_literal_refused_and_env_names(users):
    alice = users["alice"]
    pid = _project(alice)
    fake = "AKIA" + "ABCDEFGHIJKLMNOP"
    r = alice.post(f"{A}/projects/{pid}", json={"name": "k", "code": ECHO + f"\nKEY = '{fake}'\n"}, rev=None)
    assert r.status_code == 422 and "ligne" in r.json()["detail"] and fake not in r.text
    tok = "x" * 20
    r = alice.post(f"{A}/projects/{pid}", json={"name": "k", "code": ECHO + f'\napi_key = "{tok}"\n'}, rev=None)
    assert r.status_code == 422
    r = alice.post(f"{A}/projects/{pid}", json={"name": "k", "code": ECHO, "env": ["ONTOFORGE_SECRET_KEY"]}, rev=None)
    assert r.status_code == 422
    r = alice.post(f"{A}/projects/{pid}", json={"name": "k", "code": ECHO, "env": ["bad name"]}, rev=None)
    assert r.status_code == 422
    r = alice.post(f"{A}/projects/{pid}", json={"name": "k", "code": ECHO, "api_key": "x" * 30}, rev=None)
    assert r.status_code == 201 and "api_key" not in r.json()   # champ ignoré : jamais de clé stockée


# ---- CA-10 / CA-13 : export / import, PUT du projet --------------------------------------------------------------------------------

def test_krk_roundtrip(users):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid, env=["L90_TEST_KEY"], shared=True)
    _ready(alice, pid, p["id"])
    data = alice.get(f"/api/projects/{pid}/export.krk").content
    z = zipfile.ZipFile(io.BytesIO(data))
    raw = z.read("annex/llm-custom.json").decode()
    d = json.loads(raw)["providers"][0]
    assert d["code"] == ECHO and d["env"] == ["L90_TEST_KEY"] and d["shared"] is True
    assert "approval" not in d and "enabled" not in d and "created_by" not in d and SECRET_VALUE not in data.decode("latin-1")
    # archive forgée avec une approbation et une activation : ignorées
    files = {n: z.read(n) for n in z.namelist()}
    forged = json.loads(raw)
    forged["providers"][0].update(approval={"sha256": m.sha256(ECHO), "by": "evil", "at": "x"}, enabled=True)
    files["annex/llm-custom.json"] = json.dumps(forged).encode()
    man = json.loads(files["manifest.json"])
    import hashlib
    for c in man["contents"]:
        if c["path"] == "annex/llm-custom.json":
            c["sha256"] = hashlib.sha256(files[c["path"]]).hexdigest()
            c["size"] = len(files[c["path"]])
    files["manifest.json"] = json.dumps(man).encode()
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zw:
        for n, b in files.items():
            zw.writestr(n, b)
    r = alice.post("/api/projects/import-krk", files={"file": ("p.krk", buf.getvalue(), "application/zip")}, rev=None)
    assert r.status_code in (200, 201), r.text
    out = r.json()
    assert any(w["code"] == "krk_llm_custom_pending" for w in out["warnings"])
    npid = out["project"]["id"]
    v = alice.get(f"{A}/projects/{npid}").json()["providers"][0]
    assert not v["approved"] and not v["enabled"] and v["approval"] is None and v["code"] == ECHO
    from ontoforge.assistant.providers import LLMError, get_provider
    from ontoforge.llmcustom.resolve import project_scope
    with pytest.raises(LLMError), project_scope(npid):
        get_provider(v["provider_id"])


def test_krk_export_code_owner_or_admin_only(users):
    """D-L90-08 : le code n'est exporté que pour le propriétaire du projet ou un administrateur ; un éditeur ne le reçoit pas."""
    alice, bob = users["alice"], users["bob"]
    pid = _project(alice, member="bob")
    _create(alice, pid, shared=True)
    names = zipfile.ZipFile(io.BytesIO(alice.get(f"/api/projects/{pid}/export.krk").content)).namelist()
    assert "annex/llm-custom.json" in names
    r = bob.get(f"/api/projects/{pid}/export.krk")
    assert r.status_code == 200, r.text
    names = zipfile.ZipFile(io.BytesIO(r.content)).namelist()
    assert "annex/llm-custom.json" not in names and "create_provider" not in r.content.decode("latin-1")


def test_put_project_cannot_touch(users):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid)
    proj = alice.get(f"/api/projects/{pid}").json()
    proj["llm_custom"] = {"providers": [{"id": p["id"], "approval": {"sha256": p["sha256"], "fingerprint": p["fingerprint"]}}]}
    alice.put(f"/api/projects/{pid}", json=proj)
    assert not alice.get(f"{A}/projects/{pid}").json()["providers"][0]["approved"]


# ---- CA-11 : audit ----------------------------------------------------------------------------------------------------------------

def test_audit(users):
    alice = users["alice"]
    pid = _project(alice)
    p = _create(alice, pid, env=["L90_TEST_KEY"])
    _ready(alice, pid, p["id"])
    alice.delete(f"{A}/projects/{pid}/{p['id']}", rev=None)
    rows = alice.get("/api/admin/audit?limit=50").json()
    rows = rows["entries"]
    acts = [r["action"] for r in rows if r.get("target") == f"{pid}/{p['id']}"]
    for a in ("llm_custom_create", "llm_custom_approve", "llm_custom_enable", "llm_custom_delete"):
        assert a in acts
    appr = next(r for r in rows if r["action"] == "llm_custom_approve" and r["target"] == f"{pid}/{p['id']}")
    assert appr["actor"] == "alice" and appr["detail"]["sha256"] == p["sha256"]
    assert SECRET_VALUE not in json.dumps(rows) and "create_provider" not in json.dumps(rows)
    act = alice.get(f"/api/projects/{pid}/activity").json()
    act = act.get("items", act) if isinstance(act, dict) else act
    assert any(x.get("action") == "llm_custom" for x in act)


# ---- CA-12 : packages ---------------------------------------------------------------------------------------------------------------

def _wheel(name="l90demo", version="0.1"):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr(f"{name}/__init__.py", "VALUE = 'from-wheel'\n")
        di = f"{name}-{version}.dist-info"
        z.writestr(f"{di}/METADATA", f"Metadata-Version: 2.1\nName: {name}\nVersion: {version}\n")
        z.writestr(f"{di}/WHEEL", "Wheel-Version: 1.0\nGenerator: test\nRoot-Is-Purelib: true\nTag: py3-none-any\n")
        z.writestr(f"{di}/RECORD", "")
    return buf.getvalue()


def test_packages_requirements_validation():
    for bad in ("https://evil/x.whl", "-e .", "--index-url=http://x", "../pkg", "pkg @ https://x", "a;b", "git+https://x"):
        with pytest.raises(pk.PackageError):
            pk.check_requirements([bad])
    assert pk.check_requirements(["boto3==1.35.0", "# commentaire", "", "requests[socks] >= 2.0"]) == ["boto3==1.35.0", "requests[socks]>=2.0"]


def test_packages_upload_install_and_use(users):
    alice = users["alice"]
    whl = _wheel()
    r = alice.post(f"{A}/packages/upload", files={"file": ("l90demo-0.1-py3-none-any.whl", whl, "application/octet-stream")}, rev=None)
    assert r.status_code == 200, r.text
    import hashlib
    assert r.json()["sha256"] == hashlib.sha256(whl).hexdigest()
    bad = alice.post(f"{A}/packages/upload", files={"file": ("bad name.whl", whl, "application/octet-stream")}, rev=None)
    assert bad.status_code == 422
    r = alice.post(f"{A}/packages/install-uploads", json={"names": ["l90demo-0.1-py3-none-any.whl"]}, rev=None).json()
    assert r["ok"], r["output"]
    assert {"name": "l90demo", "version": "0.1"} in r["installed"]
    files = r["last"]["files"]   # rapport de pip : fichier local, empreinte calculée, pas une empreinte d'index
    assert [f["name"] for f in files] == ["l90demo"] and not files[0]["hash_from_index"], files
    code = "import l90demo\n" + ECHO.replace('return "OK "', 'return l90demo.VALUE + " OK "')
    pid = _project(alice)
    p = _create(alice, pid, code=code)
    t = alice.post(f"{A}/projects/{pid}/{p['id']}/test", json={"code": code}, rev=None).json()
    assert t["ok"] and t["sample"].startswith("from-wheel"), t


def test_packages_wheels_only(users):
    """Décision de Jerem : import depuis l'ordinateur en roues .whl SEULEMENT (une archive source exécute son code à l'installation)."""
    alice = users["alice"]
    import tarfile
    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode="w:gz") as tf:
        data = b"print('x')\n"
        ti = tarfile.TarInfo("evil-0.1/setup.py")
        ti.size = len(data)
        tf.addfile(ti, io.BytesIO(data))
    r = alice.post(f"{A}/packages/upload", files={"file": ("evil-0.1.tar.gz", buf.getvalue(), "application/gzip")}, rev=None)
    assert r.status_code == 422 and ".whl" in r.text
    assert not (pk.uploads_dir() / "evil-0.1.tar.gz").exists()
    with pytest.raises(pk.PackageError):
        pk.install_uploads(["evil-0.1.tar.gz"], "alice")
    # un compte simple ne touche ni à la liste ni aux fichiers
    bob = users["bob"]
    assert bob.post(f"{A}/packages/install", json={"requirements": ["boto3"]}, rev=None).status_code == 403


def test_report_files_parsing(tmp_path):
    rep = {"install": [
        {"metadata": {"name": "boto3", "version": "1.0"},
         "download_info": {"url": "https://files.example/boto3-1.0-py3-none-any.whl#sha256=" + "a" * 64,
                           "archive_info": {"hash": "sha256=" + "a" * 64, "hashes": {"sha256": "a" * 64}}}},
        {"metadata": {"name": "nohash", "version": "2"}, "download_info": {"url": "https://x/nohash-2-py3-none-any.whl", "archive_info": {}}}]}
    f = tmp_path / "r.json"
    f.write_text(json.dumps(rep))
    out = pk._report_files(f)
    assert out[0] == {"name": "boto3", "version": "1.0", "file": "boto3-1.0-py3-none-any.whl", "sha256": "a" * 64, "hash_from_index": True}
    assert out[1]["sha256"] is None and not out[1]["hash_from_index"]


def test_slug_id_keeps_accented_letters():
    from ontoforge.settings.store import slug_id
    assert slug_id("Écho Bedrock", set()) == "echo-bedrock"
    assert slug_id("数据", set()) == "fournisseur" and slug_id("Écho", {"echo"}) == "echo-2"
