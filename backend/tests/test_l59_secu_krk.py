"""L59 revue de sécurité : archive .krk (import hostile, droits, non-écrasement, mémoire).

Complète tests/test_l59_krk.py (zip slip, bombe, empreintes, version...) avec des attaques d'un autre angle. Les archives
hostiles sont fabriquées ici avec un manifeste COHÉRENT (empreintes recalculées) : c'est le cas d'un attaquant qui connaît le
format. Plafonds de Cloud Run (deploy/cloudrun/env.yaml). Constat non corrigé = `xfail(strict=True)`.
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import struct
import tracemalloc
import zipfile
from pathlib import Path

import pytest

from ontoforge.auth import limiter
from ontoforge.projects import krk, store

from tests.test_l59_secu_wall import Room, auth_app, login, room  # noqa: F401  (fixtures)


@pytest.fixture(autouse=True)
def cloudrun_limits(monkeypatch):
    for k, v in dict(MAX_MB="10", MAX_UNCOMPRESSED_MB="4", MAX_ENTRY_MB="8", MAX_WORKSHOP_MB="2", MAX_FILES="300", MAX_RATIO="200",
                PER_MINUTE="1000").items():
        monkeypatch.setenv(f"ONTOFORGE_KRK_{k}", v)


def good_files(room: Room) -> dict[str, bytes]:
    a = room.u["alice"]
    a.post("/glossary", {"term": "Véhicule", "definition": "Engin"})
    room.note("bob", "Post-it", name="Bob")
    a.post("/board/dots", {"session_id": room.sid, "target": {"kind": "note", "id": a.get(f"/board?session_id={room.sid}").json()["notes"][0]["id"]}})
    z = zipfile.ZipFile(io.BytesIO(a.c.get(f"/api/projects/{room.pid}/export.krk", headers=a.h).content))
    return {n: z.read(n) for n in z.namelist() if n != "manifest.json"}


def pack(files: dict[str, bytes], **manifest_over) -> bytes:
    m = {"format": "krk", "format_version": 1, "ontoforge_version": "t", "created_at": "2026-01-01T00:00:00+00:00",
         "exporter": {}, "project": {}, "options": {}, "excluded": [],
         "contents": [{"path": k, "kind": "other", "sha256": hashlib.sha256(v).hexdigest(), "size": len(v)} for k, v in files.items()]}
    m.update(manifest_over)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("manifest.json", json.dumps(m))
        for k, v in files.items():
            zf.writestr(k, v)
    return buf.getvalue()


def do_import(who, raw: bytes, **form):
    return who.c.post("/api/projects/import-krk", files={"file": ("p.krk", raw, "application/zip")}, data=form, headers=who.h)


def tree(root: Path) -> set[str]:
    return {str(p.relative_to(root)) for p in root.rglob("*")}


# ---- format hostile ------------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("name", ["Project.json", "project.json\u200b", "annex/../project.json", "annex\\data.ttl", "/project.json", "C:/x", "workshop/board.json/",
                                  "local-store/data/0.nt", "local-store/data/000.NT", "readable/../../x", "annex/data.ttl\x00.png", "a" * 300,
                                  "\u202eknr.json", "workshop//board.json"])
def test_hostile_names_never_reach_the_disk(room, name):
    files = good_files(room)
    root = Path(os.environ["ONTOFORGE_DATA"])
    before = tree(root)
    files[name] = b"{}"
    r = do_import(room.u["bob"], pack(files))
    assert r.status_code in (413, 422), (name, r.status_code)
    assert tree(root) == before


def test_zip_symlink_and_directory_entries_refused(room):
    files = good_files(room)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("manifest.json", pack(files)[:0] or json.dumps({"format": "krk", "format_version": 1, "contents": []}))
        zi = zipfile.ZipInfo("annex/data.ttl")
        zi.external_attr = (0o120777 << 16)
        zf.writestr(zi, "/etc/passwd")
    assert do_import(room.u["bob"], buf.getvalue()).json()["code"] == "krk_symlink"


def test_forged_header_size_does_not_defeat_the_cap(room):
    files = good_files(room)
    files["annex/data.ttl"] = b"# " + b"a" * 3_000_000 + b"\n"
    raw = bytearray(pack(files))
    # falsifie file_size dans le répertoire central (1 Ko annoncé pour 3 Mo réels)
    i = raw.rfind(b"PK\x01\x02")
    while i != -1:
        n = struct.unpack_from("<H", raw, i + 28)[0]
        if bytes(raw[i + 46:i + 46 + n]) == b"annex/data.ttl":
            struct.pack_into("<I", raw, i + 24, 1024)
        i = raw.rfind(b"PK\x01\x02", 0, i)
    r = do_import(room.u["bob"], bytes(raw))
    assert r.status_code in (413, 422)


def test_bombs_under_the_cloudrun_caps(room):
    files = good_files(room)
    big = dict(files, **{"annex/data.ttl": b"#" + b"0" * (20 * 2**20)})
    assert do_import(room.u["bob"], pack(big)).status_code == 413             # 20 Mo d'un seul fichier : plafond 8 Mo / ratio
    many = dict(files)
    for i in range(190):
        many[f"local-store/data/{i:03d}.nt"] = b"#" + b"0" * 65000            # chacun sous le seuil du ratio ; total > 12 Mo
    assert do_import(room.u["bob"], pack(many)).status_code in (413, 422)
    many = {**files, **{f"local-store/data/{i:03d}.nt": b"" for i in range(400)}}
    assert do_import(room.u["bob"], pack(many)).status_code == 413            # nombre de fichiers


@pytest.mark.parametrize("v", [True, 1.0, "1", 0, -1, 2**70, None, [1]])
def test_format_version_must_be_a_plain_supported_integer(room, v):
    r = do_import(room.u["bob"], pack(good_files(room), format_version=v))
    assert r.status_code == 422 and r.json()["code"] in ("krk_bad_version", "krk_future_version", "krk_bad_manifest", "krk_invalid")


def test_manifest_cannot_smuggle_unlisted_or_duplicate_files(room):
    files = good_files(room)
    m = pack(files)
    z = zipfile.ZipFile(io.BytesIO(m))
    man = json.loads(z.read("manifest.json"))
    man["contents"].append(man["contents"][0])
    assert do_import(room.u["bob"], pack(files, contents=man["contents"])).json()["code"] == "krk_bad_manifest"
    assert do_import(room.u["bob"], pack(files, contents=man["contents"][:1])).json()["code"] == "krk_contents"


# ---- ce que l'import laisse entrer ---------------------------------------------------------------------------------------

def test_import_never_overwrites_and_belongs_to_the_importer(room, auth_app):
    alice, bob, dave = room.u["alice"], room.u["bob"], room.u["dave"]
    files = good_files(room)
    p = json.loads(files["project.json"])
    assert p["id"] == room.pid
    before = (store.project_dir(room.pid) / "project.json").read_bytes()
    r = do_import(dave, pack(files))                                          # un étranger rejoue l'identifiant d'un projet qu'il ne voit pas
    assert r.status_code == 201, r.text
    new = r.json()["project"]["id"]
    assert new != room.pid and (store.project_dir(room.pid) / "project.json").read_bytes() == before
    assert dave.c.get(f"/api/projects/{new}", headers=dave.h).status_code == 200
    carol = room.u["carol"]   # (alice est administratrice de l'instance : elle voit tout, par conception)
    assert carol.c.get(f"/api/projects/{new}", headers=carol.h).status_code == 404   # ni propriétaire ni membre : pas d'accès à l'import d'autrui
    assert dave.c.get(f"/api/projects/{room.pid}", headers=dave.h).status_code == 404


def test_import_requires_a_session(auth_app):
    from fastapi.testclient import TestClient
    c = TestClient(auth_app, base_url="https://testserver")
    assert c.post("/api/projects/import-krk", files={"file": ("p.krk", b"PK", "application/zip")}).status_code in (401, 403)


def test_import_does_not_carry_ai_activation(room):
    a = room.u["alice"]
    a.put("/settings", {"ai_enabled": True})
    files = good_files(room)
    assert json.loads(files["project.json"])["workshop"]["settings"]["ai_enabled"] is True
    r = do_import(room.u["bob"], pack(files))
    assert r.status_code == 201
    assert store.get(r.json()["project"]["id"]).workshop.settings.ai_enabled is False
    assert "krk_ai_reset" in [w["code"] for w in r.json()["warnings"]]


def test_import_replays_input_limits(room):
    files = good_files(room)
    b = json.loads(files["workshop/board.json"])
    b["notes"][0]["text"] = "x" * 5_000   # 1 Mo de « x » est refusé plus tôt par le taux de compression (413)
    files["workshop/board.json"] = json.dumps(b).encode()
    assert do_import(room.u["bob"], pack(files)).status_code == 422
    b = json.loads(files["workshop/board.json"])
    b["notes"][0]["text"] = "ok"
    b["notes"][0]["x"] = 1e300
    files["workshop/board.json"] = json.dumps(b).encode()
    r = do_import(room.u["bob"], pack(files))
    assert r.status_code == 422 and "x/y" in r.json()["detail"]


def test_import_memory_amplification_is_bounded(room):
    files = good_files(room)
    note = '{"id":"n-%d","session_id":"s-1","phase":"framing","text":"t","created_at":"2026-01-01","updated_at":"2026-01-01"}'
    n = 60000
    files["workshop/board.json"] = ('{"notes":[' + ",".join(note % i for i in range(n)) + '],"groups":[],"links":[],"dots":[]}').encode()
    raw = pack(files)
    assert len(raw) < 1_000_000
    tracemalloc.start()
    try:
        do_import(room.u["bob"], raw)
        _, peak = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()
    assert peak < 64 * 2**20


# ---- droits à l'export ---------------------------------------------------------------------------------------------------

def test_reader_export_hides_bin_inbox_and_other_dot_authors(room):
    from ontoforge.projects import store as st
    from ontoforge.workshop import board
    alice, bob, erin = room.u["alice"], room.u["bob"], room.u["erin"]
    n = room.note("alice", "Au mur").json()["id"]
    board.add_note(room.pid, st.get(room.pid).workshop, {"session_id": room.sid, "text": "dans-le-bac-de-krakie"}, krakie=True)
    alice.post("/board/dots", {"session_id": room.sid, "target": {"kind": "note", "id": n}})
    erin.c.post(erin.url("/inbox"), json={"kind": "term", "text": "proposition-secrete"}, headers=erin.h)

    def export(who):
        z = zipfile.ZipFile(io.BytesIO(who.c.get(f"/api/projects/{room.pid}/export.krk", headers=who.h).content))
        return {k: z.read(k).decode("utf-8", "ignore") for k in z.namelist()}
    r = export(bob)
    assert "workshop/inbox.json" not in r and "proposition-secrete" not in "".join(r.values())
    assert "dans-le-bac-de-krakie" not in r["workshop/board.json"]
    dots = json.loads(r["workshop/board.json"])["dots"]
    assert dots and all(d["author"].startswith("participant-") for d in dots)
    o = export(alice)
    assert "proposition-secrete" in o["workshop/inbox.json"] and "dans-le-bac-de-krakie" in o["workshop/board.json"]
    assert json.loads(r["manifest.json"])["exporter"] == {"application": "OntoForge", "scope": "reader"}


def test_export_is_read_level_and_secret_free(room):
    dave, bob = room.u["dave"], room.u["bob"]
    assert dave.c.get(f"/api/projects/{room.pid}/export.krk", headers=dave.h).status_code == 404
    r = bob.c.get(f"/api/projects/{room.pid}/export.krk", headers=bob.h)
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    cd = r.headers["content-disposition"]
    assert cd == f'attachment; filename="{room.pid}.krk"'
    blob = b"".join(zipfile.ZipFile(io.BytesIO(r.content)).read(n) for n in zipfile.ZipFile(io.BytesIO(r.content)).namelist())
    for needle in (b"password", b"secret_key", b"api_key", b"csrf", b"$2b$", b"pbkdf2"):
        assert needle not in blob.lower(), needle
