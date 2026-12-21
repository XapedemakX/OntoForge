"""L92 : non-régression des correctifs SEC-L91-08, SEC-L91-09 et SEC-L91-10 (mode « OntoForge sur ton PC » ; ids seulement, détails non publics).

Garde testée au niveau ASGI (application factice) puis sur un vrai serveur uvicorn local (127.0.0.1, port libre). Aucun réseau externe.
"""
from __future__ import annotations

import asyncio
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import pytest

from ontoforge import localguard, pclauncher

BACKEND = Path(__file__).resolve().parents[1]
PORT = 8123
HOST = f"127.0.0.1:{PORT}"


async def _ok_app(scope, receive, send):
    await send({"type": "http.response.start", "status": 200, "headers": [(b"content-type", b"text/plain")]})
    await send({"type": "http.response.body", "body": b"ok"})


def call(method: str, path: str, headers: dict[str, str] | None = None, kind: str = "http") -> int | str:
    """Statut HTTP renvoyé par la garde (ou « close » / « open » pour un websocket)."""
    hdrs = [(b"host", HOST.encode())] + [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()]
    scope = {"type": kind, "method": method, "path": path, "headers": hdrs}
    sent: list[dict] = []

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(msg):
        sent.append(msg)

    async def ws_app(scope, receive, send):
        await send({"type": "websocket.accept"})

    guard = localguard.LocalGuard(ws_app if kind == "websocket" else _ok_app, PORT)
    asyncio.run(guard(scope, receive, send))
    if kind == "websocket":
        return "close" if sent[0]["type"] == "websocket.close" else "open"
    return sent[0]["status"]


# ---- SEC-L91-08 : Sec-Fetch-Site étranger refusé sur tout /api/, méthodes sûres comprises --------------------------------------------
@pytest.mark.parametrize("site", ["cross-site", "same-site", "Cross-Site"])
@pytest.mark.parametrize("method", ["GET", "HEAD", "OPTIONS", "POST"])
def test_l92_08_foreign_site_refused_on_api(site, method):
    assert call(method, "/api/projects/p1/generate/neo4j", {"Sec-Fetch-Site": site}) == 403
    assert call(method, "/api", {"Sec-Fetch-Site": site}) == 403


@pytest.mark.parametrize("site", [None, "same-origin", "none"])
def test_l92_08_same_origin_and_non_browser_accepted(site):
    h = {"Sec-Fetch-Site": site} if site else {}
    assert call("GET", "/api/health", h) == 200
    assert call("POST", "/api/projects", {**h, "Origin": f"http://{HOST}"}) == 200


def test_l92_08_navigation_to_app_page_still_allowed():
    """Un lien depuis un autre site vers la page OntoForge (hors /api/) s'ouvre toujours."""
    nav = {"Sec-Fetch-Site": "cross-site", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document"}
    assert call("GET", "/", nav) == 200
    assert call("GET", "/projects/p1", nav) == 200
    assert call("GET", "/apiculture", nav) == 200   # préfixe exact : /api ou /api/…
    assert call("GET", "/api/health", nav) == 403   # mais pas une navigation vers l'API


def test_l92_08_foreign_websocket_refused():
    assert call("GET", "/api/ws", {"Origin": "http://attaquant.example"}, kind="websocket") == "close"
    assert call("GET", "/api/ws", {"Sec-Fetch-Site": "cross-site"}, kind="websocket") == "close"
    assert call("GET", "/api/ws", {"Origin": f"http://{HOST}"}, kind="websocket") == "open"


def test_l92_08_unsafe_method_origin_still_checked():
    assert call("POST", "/api/projects", {"Origin": "http://attaquant.example"}) == 403
    assert call("POST", "/", {"Sec-Fetch-Site": "cross-site"}) == 403


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _raw(port: int, data: bytes) -> int:
    with socket.create_connection(("127.0.0.1", port), timeout=5) as s:
        s.sendall(data)
        s.settimeout(2)
        out = b""
        try:
            while True:
                c = s.recv(65536)
                if not c:
                    break
                out += c
        except (socket.timeout, OSError):
            pass
    return int(out.split(b" ", 2)[1]) if out.startswith(b"HTTP/") else 0


def test_l92_08_real_server(tmp_path):
    """Vrai serveur uvicorn avec la garde active : GET inter-sites vers /api/ refusé, même GET sans en-tête accepté."""
    port = _free_port()
    env = {k: v for k, v in os.environ.items() if not k.startswith("ONTOFORGE_")}
    env.update({"ONTOFORGE_LOCAL_PC_PORT": str(port), "ONTOFORGE_DATA": str(tmp_path / "data"), "ONTOFORGE_SECRET_FILE": str(tmp_path / "k"),
                "ONTOFORGE_LOCAL_STORE_DIR": str(tmp_path / "ts"), "PYTHONPATH": str(BACKEND)})
    p = subprocess.Popen([sys.executable, "-m", "uvicorn", "ontoforge.main:app", "--host", "127.0.0.1", "--port", str(port), "--log-level", "warning"],
                         cwd=str(BACKEND), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        def get(extra: str = "") -> int:
            return _raw(port, f"GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n{extra}Connection: close\r\n\r\n".encode())
        for _ in range(120):
            try:
                if get() == 200:
                    break
            except OSError:
                pass
            time.sleep(0.25)
        assert get() == 200
        assert get("Sec-Fetch-Site: cross-site\r\n") == 403
        assert get("Sec-Fetch-Site: same-site\r\n") == 403
        assert get("Sec-Fetch-Site: same-origin\r\n") == 200
    finally:
        p.terminate()   # notre propre processus uniquement
        try:
            p.wait(10)
        except subprocess.TimeoutExpired:
            p.kill()


# ---- SEC-L91-09 : variables CORS / hôte héritées retirées par le lanceur PC ----------------------------------------------------------
@pytest.mark.parametrize("var", ["ONTOFORGE_CORS_ORIGINS", "ONTOFORGE_ALLOW_PUBLIC_NOAUTH", "ONTOFORGE_PROXY_HOPS", "ONTOFORGE_PUBLIC",
                                 "ONTOFORGE_AUTH", "ONTOFORGE_BIND_HOST"])
def test_l92_09_launcher_drops_inherited_env(monkeypatch, tmp_path, var):
    saved = dict(os.environ)
    try:
        monkeypatch.setenv(var, "*" if var == "ONTOFORGE_CORS_ORIGINS" else "1")
        pclauncher.configure_env(tmp_path / "h", tmp_path, tmp_path, 9999)
        assert var not in os.environ
        assert os.environ["ONTOFORGE_LOCAL_PC_PORT"] == "9999"
    finally:
        os.environ.clear()
        os.environ.update(saved)


# ---- SEC-L91-10 : port en chiffres ASCII, identifiant de projet par fullmatch ---------------------------------------------------------
@pytest.mark.parametrize("raw, expected", [("\u00b2", None), ("\u0663\u0663", None), ("８０８８", None), ("8088", 8088), (" 8088 ", 8088),
                                           ("0", None), ("65536", None), ("65535", 65535), ("+80", None), ("-1", None), ("8088\n", 8088),
                                           ("", None), ("1e3", None), ("0008088", None)])
def test_l92_10_guard_port_ascii_only(monkeypatch, raw, expected):
    monkeypatch.setenv("ONTOFORGE_LOCAL_PC_PORT", raw)
    assert localguard.guard_port() == expected


@pytest.mark.parametrize("project, ok", [("demo", True), ("p_1.a-b", True), ("demo\n", False), ("a/b", False), ("", False), ("x" * 121, False)])
def test_l92_10_project_id_fullmatch(project, ok):
    url = pclauncher.instance_url(8088, project)
    assert (url != "http://127.0.0.1:8088") == ok, url
    assert "\n" not in url
