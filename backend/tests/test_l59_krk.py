"""L59 : archive de projet .krk (CONTRACTS.md §23, D-L59K-01).

Aller-retour complet (projet automaint avec atelier rempli, annexes, triplestore local) et comparaison champ à champ ;
garde-fous de complétude (champ du modèle ou fichier du dossier projet non couvert : échec) ; archives hostiles (zip slip,
bombe, empreinte falsifiée, manifeste absent, version future, lien symbolique...) ; droits (lecture, lecteur, projet d'autrui) ;
jamais d'écrasement.
"""
from __future__ import annotations

import hashlib
import io
import json
import os
import re
import zipfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from ontoforge.auth import limiter
from ontoforge.core.project import Project
from ontoforge.projects import krk, store
from ontoforge.workshop import board as bd
from ontoforge.workshop.model import WorkshopState

from tests.test_l56_workshop import Scribe

AUTOMAINT = "https://w3id.org/ontoforge/automaint#"


@pytest.fixture
def local(tmp_path, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_DATA", str(tmp_path))
    monkeypatch.setenv("ONTOFORGE_LOCAL_STORE_DIR", str(tmp_path / "ls"))
    monkeypatch.setenv("ONTOFORGE_KRK_PER_MINUTE", "1000")
    for k in ("ONTOFORGE_AUTH", "ONTOFORGE_PUBLIC"):
        monkeypatch.delenv(k, raising=False)
    limiter.reset()
    from ontoforge.main import create_app
    return TestClient(create_app())


def _ok(r, codes=(200, 201)):
    assert r.status_code in codes, r.text
    return r.json()


def fill(c: TestClient) -> str:
    """Projet automaint dont chaque partie de l'état est renseignée."""
    pid = _ok(c.post("/api/projects", json={"name": "Maintenance du parc", "sample": "automaint"}))["id"]
    base = f"/api/projects/{pid}"
    # ---- atelier Data Therapy -------------------------------------------------------------------------------------------
    s = Scribe(c, pid)
    assert s.take().status_code == 200
    sess = s.post("/sessions", {"title": "Séance 1", "objective": "Comprendre la maintenance", "scope": "parc", "out_of_scope": "paie",
                                "date": "2026-12-01",
                                "participants": [{"first_name": "Lina", "role": "cheffe d'atelier"}, {"first_name": "Marc", "role": "planificateur"}]}).json()
    sid = s.sid = sess["id"]
    s.put(f"/sessions/{sid}", {"timer": "start"})
    s.put(f"/sessions/{sid}", {"phase": "discovery"})
    s.post("/sessions", {"title": "Séance 2"})
    v = s.post("/glossary", {"term": "Véhicule", "definition": "Engin du parc", "synonyms": ["engin"], "example": "Camion 12",
                             "counter_example": "Vélo du personnel", "status": "defined"}).json()
    o = s.post("/glossary", {"term": "Ordre de réparation", "definition": "Demande d'intervention"}).json()
    s.post("/questions", {"text": "Quels véhicules sont immobilisés ?", "sample_answer": "Camion 12", "priority": "must"})
    s.post("/open-points", {"text": "Qui valide un ordre ?", "owner": "Marc", "due": "2026-12-20"})
    s.post("/rules", {"text": "Un véhicule en retard de révision est immobilisé.", "domain": "Maintenance", "severity": "critical",
                      "classification": "internal", "related_terms": [v["id"]],
                      "logic": {"condition": {"entity": "Véhicule", "attribute": "date_revision", "operator": "less_than", "value": "aujourd'hui",
                                              "term_id": v["id"]},
                                "action": {"entity": "Véhicule", "attribute": "disponibilite", "operator": "becomes", "value": "immobilisé"}}})
    s.post("/data-sources", {"concept": "Véhicule", "term_id": v["id"], "system": "GMAO", "pivot_id": "immatriculation", "owner": "Lina",
                             "classification": "internal"})
    s.put("/settings", {"ai_enabled": True})
    n1 = s.post("/board/notes", {"session_id": sid, "text": "Camion en panne", "nature": "event", "x": 10, "y": 20, "name": "Lina"}).json()
    n2 = s.post("/board/notes", {"session_id": sid, "text": "Atelier", "nature": "thing", "x": 200, "y": 20}).json()
    g1 = s.post("/board/groups", {"session_id": sid, "name": "Véhicule", "note_ids": [n1["id"]]}).json()
    g2 = s.post("/board/groups", {"session_id": sid, "name": "Atelier", "note_ids": [n2["id"]]}).json()
    s.post("/board/links", {"session_id": sid, "source": g1["id"], "target": g2["id"], "label": "est réparé dans"})
    s.post("/board/dots", {"session_id": sid, "target": {"kind": "note", "id": n1["id"]}})
    s.post("/board/links", {"session_id": sid, "source": {"kind": "note", "id": n1["id"]}, "target": {"kind": "note", "id": n2["id"]},
                            "label": "a lieu dans"})   # L58 : lien nommé entre deux post-it
    s.put(f"/sessions/{sid}", {"krakie": {"volume": "active", "facilitator": True}})   # astuces de l'animateur et bulles
    s.post("/board/notes", {"session_id": sid, "text": "Atelier", "nature": "thing", "x": 300, "y": 40})   # doublon : Krakie le signale
    s.post("/board/notes", {"session_id": sid, "text": "Données", "nature": "thing"})   # objet fourre-tout
    s.post("/krakie/opinion", {"session_id": sid})   # post-it de Krakie en attente (bac du scribe)
    _ok(c.post(f"{base}/workshop/inbox", json={"kind": "term", "text": "Immobilisation", "detail": "Arrêt du véhicule"}))
    _ok(c.post(f"{base}/workshop/inbox", json={"kind": "vote", "target": {"kind": "term", "id": v["id"]}}))
    _ok(c.post(f"{base}/workshop/inbox", json={"kind": "reaction", "reaction": "unclear", "target": {"kind": "term", "id": o["id"]}}))
    # L58 (revue scout B1) : désaccords signalés, un ouvert et un tranché ; « Demander au groupe » sur deux mots
    s.post("/disagreements", {"session_id": sid, "kind": "same_word", "term_id": v["id"], "definition": "Tout engin, même loué",
                              "reason": "Lina et Marc n'ont pas le même périmètre", "said_by": "Lina"})
    dz2 = s.post("/disagreements", {"session_id": sid, "kind": "two_words", "term_id": v["id"], "other_term_id": o["id"]}).json()
    s.put(f"/disagreements/{dz2['id']}", {"status": "resolved", "outcome": "keep_both"})
    s.put(f"/sessions/{sid}", {"focus": {"kind": "term", "id": v["id"], "other_id": o["id"]}})
    # L60 : déroulé avec une phase personnalisée, cycle de vie d'un terme promu, instantanés, séance close
    ag = s.get().json()["sessions"][0]["agenda"]
    s.put(f"/sessions/{sid}", {"lifecycle_enabled": True, "agenda": ag + [{"label": "Revue des irritants", "planned_min": 10,
                                                                           "instruction": "Lister les irritants du quotidien"}]})
    _ok(c.post(f"{base}/workshop/glossary/{v['id']}/promote", json={"kind": "class"}, headers={"X-Workshop-Seat": s.seat}))
    s.put(f"/glossary/{v['id']}/lifecycle", {"session_id": sid, "states": [{"label": "En service"}, {"label": "Immobilisé"}],
                                             "transitions": [{"name": "tombe en panne", "source": "En service", "target": "Immobilisé"}]})
    # L61 : demandes des participants (une main levée qui a la parole, une clarification en attente) avant l'instantané
    rqx = _ok(c.post(f"{base}/workshop/requests", json={"session_id": sid, "kind": "raise_hand", "target": {"kind": "term", "id": v["id"]},
                                                        "text": "Sur ce terme"}))
    s.post(f"/requests/{rqx['id']}/give-floor", {})
    _ok(c.post(f"{base}/workshop/requests", json={"session_id": sid, "kind": "clarification", "text": "Le sens exact ?"}))
    s.post(f"/sessions/{sid}/snapshots", {"label": "Avant la pause"})
    sid2 = next(x["id"] for x in s.get().json()["sessions"] if x["title"] == "Séance 2")
    s.post(f"/sessions/{sid2}/close", {})
    # ---- gabarit des exports de l'atelier (L59 exports) : réglages et logo -----------------------------------------------
    _ok(c.put(f"{base}/workshop/exports/template", json={"primary": "#112233", "accent": "#445566", "footer": "Atelier du parc",
                                                         "language": "en", "use_logo": True}))
    _ok(c.post(f"{base}/workshop/exports/template/logo", files={"file": ("logo.png", _png(), "image/png")}))
    # ---- modèle, éditeur, versions -----------------------------------------------------------------------------------------
    _ok(c.post(f"{base}/ops", json={"ops": [{"op": "add_class", "iri": AUTOMAINT + "Moteur"}]}))
    _ok(c.post(f"{base}/perimeters", json={"name": "Flotte", "classes": [AUTOMAINT + "Moteur"]}))
    _ok(c.get(f"{base}/generate/curiosity"))
    _ok(c.post(f"{base}/releases", json={}))
    _ok(c.post(f"{base}/ops", json={"ops": [{"op": "add_class", "iri": AUTOMAINT + "Pneu"}]}))
    _ok(c.post(f"{base}/releases", json={}))
    _ok(c.post(f"{base}/ops/undo"))   # annule la 2e version : releases-undone.json et une entrée « rétablir »
    from ontoforge.queries import saved
    saved.create(pid, saved.SavedQuery(name="Tous", sparql="SELECT * WHERE { ?s ?p ?o } LIMIT 5"))
    from ontoforge.editing import files as fm
    p = store.get(pid)
    canon = fm.canonical_text(p, "onto.ttl")
    fm.save_source(p, "onto.ttl", "# commentaire conservé\n" + canon, fm.etag_of(canon))
    # ---- triplestore local --------------------------------------------------------------------------------------------------
    _ok(c.post(f"{base}/store/load", files={"file": ("mes-donnees.ttl", f"<{AUTOMAINT}v1> a <{AUTOMAINT}Moteur> .\n<{AUTOMAINT}v2> a <{AUTOMAINT}Moteur> .\n".encode())},
               data={"inference": "rdfs"}))
    # ---- champs du projet sans écran dédié ici ------------------------------------------------------------------------------
    p = store.get(pid)
    first = next(iter(p.onto.classes))
    p.view.icons[first] = "fa-truck"
    p.view.collapsed.append(first)
    p.target_versions["neo4j"] = "5.20"
    p.decisions["curiosity"]["X:1"] = "keep"
    from ontoforge.core.pg_model import DecisionNote
    p.decision_notes = {"curiosity": {"X:1": DecisionNote(option="keep", reason="arbitré en séance")}}
    p.notes = "note libre"
    p.active_perimeter = p.perimeters[0].id
    store.save(p)
    # L90 : fournisseur LLM par code (non approuvé, éteint : c'est ce que l'import produit, l'aller-retour reste à l'identique)
    from ontoforge.llmcustom import model as llm_custom
    llm_custom.save(pid, [llm_custom.CustomCodeConfig(id="echo", name="Echo", model="m", env=["L90_DEMO"], shared=True, timeout_s=30,
                                                      code="def create_provider(ctx):\n    return None\n", created_at="2026-12-20T00:00:00Z")])
    return pid


def _png() -> bytes:
    from PIL import Image
    im = Image.new("RGBA", (40, 20), (31, 58, 95, 255))
    for x in range(20):
        im.putpixel((x, x // 2), (255, 200, 0, 255))
    out = io.BytesIO()
    im.save(out, "PNG")
    return out.getvalue()


def _pixels(png: bytes | None):
    if png is None:
        return None
    from PIL import Image
    with Image.open(io.BytesIO(png)) as im:
        return im.size, im.convert("RGBA").tobytes()


def _state(pid: str) -> dict:
    """Tout l'état persistant d'un projet (hors fichiers exclus), sous une forme comparable."""
    d = store.project_dir(pid)
    p = json.loads((d / "project.json").read_text(encoding="utf-8"))
    p.pop("id")
    out = {"project": p}
    for name in krk.ANNEX.values():
        f = d / name
        out[name] = f.read_text(encoding="utf-8") if name == "data.ttl" and f.is_file() else (json.loads(f.read_text(encoding="utf-8")) if f.is_file() else None)
    out["board"] = bd.load(pid).model_dump(mode="json")
    f = d / "workshop-inbox.json"
    out["inbox"] = json.loads(f.read_text(encoding="utf-8")) if f.is_file() else None
    from ontoforge.workshop import exports_template as tpl
    f = d / tpl.SETTINGS_FILE
    out["template"] = json.loads(f.read_text(encoding="utf-8")) if f.is_file() else None
    out["logo"] = _pixels(tpl.logo_png(pid))   # ré-encodé à l'import : même image, pixel à pixel
    f = d / "workshop-snapshots.json"   # L60 : instantanés de séance
    out["snapshots"] = json.loads(f.read_text(encoding="utf-8")) if f.is_file() else None
    f = d / "workshop-requests.json"   # L61 : demandes des participants
    out["requests"] = json.loads(f.read_text(encoding="utf-8")) if f.is_file() else None
    from ontoforge.localstore import store as ls
    data = ls.export_data(pid)
    out["local"] = {"inference": data["inference"], "files": [{k: v for k, v in f.items() if k != "nt"} | {"nt": sorted(f["nt"].splitlines())}
                                                              for f in data["files"]]}
    return out


def _import(c, data: bytes, **form):
    return c.post("/api/projects/import-krk", files={"file": ("p.krk", data, "application/zip")},
                  data={k: str(v).lower() for k, v in form.items()})


# ---- aller-retour ---------------------------------------------------------------------------------------------------------------

def test_round_trip_is_complete(local):
    pid = fill(local)
    before = _state(pid)
    # tout est renseigné : sinon le test ne prouverait rien
    assert all(before[name] for name in krk.ANNEX.values()), [k for k in krk.ANNEX.values() if not before[k]]
    w = before["project"]["workshop"]
    assert all(w[k] for k in ("sessions", "glossary", "questions", "open_points", "rules", "data_sources", "disagreements"))
    assert {d["status"] for d in w["disagreements"]} == {"open", "resolved"} and any(s["focus"] and s["focus"]["other_id"] for s in w["sessions"])
    assert before["board"]["notes"] and before["board"]["groups"] and before["board"]["links"] and before["board"]["dots"]
    assert any(n["status"] == "pending" for n in before["board"]["notes"])
    assert any(x["source_kind"] == "note" and x["target_kind"] == "note" for x in before["board"]["links"])
    assert any(s["krakie"] == {"volume": "active", "facilitator": True} for s in w["sessions"]) and w["settings"]["ai_enabled"] is True
    assert before["template"]["footer"] == "Atelier du parc" and before["logo"] is not None
    assert {x["kind"] for x in before["snapshots"]["snapshots"]} == {"manual", "closing"}   # L60
    assert {x["status"] for x in before["requests"]["requests"]} == {"acknowledged", "open"}   # L61
    assert any(x["floor"] for x in before["requests"]["requests"])
    assert any(x["counts"]["requests"] == 2 for x in before["snapshots"]["snapshots"])
    assert any(t.get("lifecycle") for t in w["glossary"]) and any(x["builtin"] is None for x in w["sessions"][0]["agenda"])
    assert before["inbox"]["items"] and before["local"]["files"] and before["local"]["inference"] == "rdfs"
    assert before["project"]["decision_notes"] and before["project"]["generations"] == [] and before["project"]["business_maps"] == {}
    r = local.get(f"/api/projects/{pid}/export.krk")
    assert r.status_code == 200 and r.headers["content-disposition"].endswith('.krk"')
    zf = zipfile.ZipFile(io.BytesIO(r.content))
    m = json.loads(zf.read("manifest.json"))
    assert m["format"] == "krk" and m["format_version"] == krk.FORMAT_VERSION and m["exporter"] == {"application": "OntoForge", "scope": "full"}
    assert {x["path"] for x in m["contents"]} == set(zf.namelist()) - {"manifest.json"}
    for x in m["contents"]:
        assert hashlib.sha256(zf.read(x["path"])).hexdigest() == x["sha256"]
    for banned in ("collab.json", "activity.jsonl", "workshop-seat.json", "settings.json", ".secret"):
        assert not any(n.endswith(banned) for n in zf.namelist())
    # import : nouveau projet (l'identifiant d'origine est pris : régénéré)
    out = _ok(_import(local, r.content), (201,))
    new = out["project"]["id"]
    assert new != pid and any(w["code"] == "krk_id_changed" for w in out["warnings"])
    after = _state(new)
    # SEC-L59-05 : seule différence voulue, l'IA est éteinte dans le projet importé (avertissement krk_ai_reset)
    assert after["project"]["workshop"]["settings"]["ai_enabled"] is False and any(w["code"] == "krk_ai_reset" for w in out["warnings"])
    after["project"]["workshop"]["settings"]["ai_enabled"] = True
    assert after == before   # champ à champ, ordre et contenu compris
    # l'original n'a pas bougé et les deux projets sont listés
    assert _state(pid) == before
    assert {pid, new} <= {x["id"] for x in local.get("/api/projects").json()}
    # personne ne tient la main dans le projet importé
    assert not (store.project_dir(new) / "workshop-seat.json").exists()
    # le projet importé fonctionne : atelier, tableau, éditeur de fichiers (texte source servi), annuler
    assert local.get(f"/api/projects/{new}/workshop").status_code == 200
    f = local.get(f"/api/projects/{new}/files/onto.ttl").json()
    assert f["content"].startswith("# commentaire conservé")
    assert local.get(f"/api/projects/{new}/ops/history").json()["can_redo"] is True
    assert [x["version"] for x in local.get(f"/api/projects/{new}/releases").json()["releases"]] == \
        [x["version"] for x in local.get(f"/api/projects/{pid}/releases").json()["releases"]]


def test_import_keeps_free_id_and_options(local):
    pid = fill(local)
    data = local.get(f"/api/projects/{pid}/export.krk").content
    local.delete(f"/api/projects/{pid}")
    out = _ok(_import(local, data, workshop=False, local_data=False), (201,))
    assert out["project"]["id"] == pid and out["source"]["original_id"] == pid
    p = store.get(pid)
    assert p.workshop is None and not (store.project_dir(pid) / "workshop-board.json").exists()
    assert not (store.project_dir(pid) / "workshop-export-logo.png").exists()
    assert any(w["code"] == "krk_local_data_skipped" for w in out["warnings"])
    # export sans atelier ni jeux locaux
    z = zipfile.ZipFile(io.BytesIO(local.get(f"/api/projects/{pid}/export.krk?workshop=false&local_data=false").content))
    assert not any(n.startswith(("workshop/", "local-store/")) for n in z.namelist())
    assert json.loads(z.read("project.json"))["workshop"] is None


def test_old_project_without_annexes(local):
    pid = _ok(local.post("/api/projects", json={"name": "Vide"}))["id"]
    data = local.get(f"/api/projects/{pid}/export.krk").content
    out = _ok(_import(local, data), (201,))
    a, b = store.get(pid), store.get(out["project"]["id"])
    assert a.model_dump(exclude={"id"}) == b.model_dump(exclude={"id"})


# ---- garde-fous de complétude ---------------------------------------------------------------------------------------------------

def test_every_project_field_is_covered():
    """Un champ ajouté au modèle Project doit être classé dans krk.PROJECT_FIELDS (exporté ou exclu, avec la raison)."""
    assert set(Project.model_fields) == set(krk.PROJECT_FIELDS)


def test_every_project_dir_file_is_covered(local):
    """Tout ce qu'OntoForge écrit dans le dossier d'un projet bien rempli est inventorié."""
    pid = fill(local)
    from ontoforge.localstore import store as ls
    names = {x.name for x in store.project_dir(pid).iterdir()}
    names.discard("triplestore") if ls.ephemeral() else None
    unknown = names - set(krk.PROJECT_DIR_FILES)
    assert not unknown, f"fichiers du dossier projet absents de krk.PROJECT_DIR_FILES : {unknown}"


def test_annex_file_constants_are_covered():
    """Un nouveau fichier annexe déclaré par une constante (FILE = "x.json"...) doit être inventorié dans krk."""
    root = Path(__file__).resolve().parents[1] / "ontoforge"
    pat = re.compile(r'^\s*[A-Z_]*(?:FILE|SOURCES|FILENAME)\s*=\s*"([\w.\-]+\.(?:json|jsonl|ttl|md))"', re.M)
    instance = {"accounts.json", "settings.json", "standards.json", "help_map.json", "rapport-transposition.md"}   # hors dossier projet
    found = {m.group(1) for f in root.rglob("*.py") for m in pat.finditer(f.read_text(encoding="utf-8"))}
    assert found - instance - set(krk.PROJECT_DIR_FILES) == set()


def test_workshop_and_board_models_are_whole():
    """L'atelier et le tableau passent en entier (modèles complets) : aucun champ n'est choisi un par un."""
    assert set(WorkshopState.model_fields) == {"settings", "sessions", "glossary", "questions", "open_points", "rules", "data_sources",
                                               "disagreements"}   # L58 (revue scout B1)
    assert set(bd.Board.model_fields) == {"notes", "groups", "links", "dots"}


# ---- archives hostiles ----------------------------------------------------------------------------------------------------------

def _zip(entries: dict, manifest: dict | None = None, raw_manifest: bytes | None = None, compression=zipfile.ZIP_DEFLATED) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=compression) as zf:
        if raw_manifest is not None:
            zf.writestr("manifest.json", raw_manifest)
        elif manifest is not None:
            zf.writestr("manifest.json", json.dumps(manifest))
        for k, v in entries.items():
            zf.writestr(k, v)
    return buf.getvalue()


def _manifest(entries: dict, **over) -> dict:
    m = {"format": "krk", "format_version": 1, "ontoforge_version": "0.1.0", "created_at": "2026-12-06T00:00:00+00:00",
         "contents": [{"path": k, "kind": "x", "sha256": hashlib.sha256(v).hexdigest(), "size": len(v)} for k, v in entries.items()]}
    return m | over


def _project_bytes() -> bytes:
    return Project(id="hostile-1", name="H", created_at="2026-01-01T00:00:00+00:00", updated_at="2026-01-01T00:00:00+00:00").model_dump_json().encode()


def _code(c, data: bytes) -> tuple[int, str]:
    r = _import(c, data)
    return r.status_code, r.json().get("code", "")


def test_valid_minimal_archive(local):
    e = {"project.json": _project_bytes()}
    assert _import(local, _zip(e, _manifest(e))).status_code == 201


@pytest.mark.parametrize("name", ["../evil.json", "/etc/passwd", "a/../../x", "C:/x", "annex\\data.ttl", "annex//data.ttl", "./project.json"])
def test_zip_slip_refused(local, name):
    e = {"project.json": _project_bytes(), name: b"x"}
    assert _code(local, _zip(e, _manifest(e)))[1] == "krk_bad_path"
    assert not (Path(store.data_dir()) / "evil.json").exists() and not (Path(store.data_dir()).parent / "evil.json").exists()


def test_unknown_duplicate_symlink_dir(local):
    e = {"project.json": _project_bytes(), "run.sh": b"echo"}
    assert _code(local, _zip(e, _manifest(e)))[1] == "krk_unknown_file"
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("manifest.json", b"{}")
        info = zipfile.ZipInfo("annex/data.ttl")
        info.external_attr = (0o120777 << 16)   # lien symbolique
        zf.writestr(info, "/etc/passwd")
    assert _code(local, buf.getvalue())[1] == "krk_symlink"
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("manifest.json", b"{}")
        zf.writestr("project.json", b"{}")
        with pytest.warns(UserWarning):
            zf.writestr("project.json", b"{}")
    assert _code(local, buf.getvalue())[1] == "krk_duplicate"


def test_zip_bomb_refused(local, monkeypatch):
    big = b"\0" * (8 * 1024 * 1024)   # 8 Mio de zéros : ratio ~1000
    e = {"project.json": _project_bytes(), "annex/data.ttl": big}
    assert _code(local, _zip(e, _manifest(e))) == (413, "krk_ratio")
    monkeypatch.setenv("ONTOFORGE_KRK_MAX_RATIO", "100000")
    monkeypatch.setenv("ONTOFORGE_KRK_MAX_UNCOMPRESSED_MB", "4")
    assert _code(local, _zip(e, _manifest(e))) == (413, "krk_too_big")
    monkeypatch.setenv("ONTOFORGE_KRK_MAX_UNCOMPRESSED_MB", "256")
    monkeypatch.setenv("ONTOFORGE_KRK_MAX_ENTRY_MB", "2")
    assert _code(local, _zip(e, _manifest(e))) == (413, "krk_too_big")


def test_lying_header_size_refused(local):
    """En-tête qui annonce moins que le contenu réel : la lecture par blocs s'arrête (ou le CRC échoue)."""
    e = {"project.json": _project_bytes()}
    data = bytearray(_zip(e, _manifest(e), compression=zipfile.ZIP_STORED))
    zf = zipfile.ZipFile(io.BytesIO(bytes(data)))
    info = zf.getinfo("project.json")
    # taille décompressée du répertoire central divisée par deux
    i = data.find(b"project.json", data.find(b"PK\x01\x02"))
    hdr = i - 46
    size_off = hdr + 24
    data[size_off:size_off + 4] = (info.file_size // 2).to_bytes(4, "little")
    status, code = _code(local, bytes(data))
    assert status in (413, 422) and code in ("krk_too_big", "krk_corrupt", "krk_checksum")


def test_too_many_files_and_size(local, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_KRK_MAX_FILES", "2")
    e = {"project.json": _project_bytes(), "annex/data.ttl": b"", "annex/queries.json": b"[]"}
    assert _code(local, _zip(e, _manifest(e))) == (413, "krk_too_many_files")
    monkeypatch.setenv("ONTOFORGE_KRK_MAX_FILES", "300")
    monkeypatch.setenv("ONTOFORGE_KRK_MAX_MB", "1")
    assert _code(local, b"PK" + b"\0" * (1024 * 1024 + 10)) == (413, "krk_too_big")


def test_checksum_manifest_version(local):
    e = {"project.json": _project_bytes()}
    m = _manifest(e)
    m["contents"][0]["sha256"] = "0" * 64
    assert _code(local, _zip(e, m))[1] == "krk_checksum"
    tampered = {"project.json": _project_bytes().replace(b'"H"', b'"Z"')}
    assert _code(local, _zip(tampered, _manifest(e)))[1] == "krk_checksum"
    assert _code(local, _zip(e))[1] == "krk_no_manifest"
    assert _code(local, _zip(e, raw_manifest=b"{not json"))[1] == "krk_bad_manifest"
    assert _code(local, _zip(e, _manifest(e, format="zip")))[1] == "krk_bad_manifest"
    r = _import(local, _zip(e, _manifest(e, format_version=99, ontoforge_version="9.0.0")))
    assert r.status_code == 422 and r.json()["code"] == "krk_future_version" and "99" in r.json()["detail"] and "jour" in r.json()["detail"]
    assert _code(local, _zip(e, _manifest(e, format_version="1")))[1] == "krk_bad_version"
    assert _code(local, _zip(e, _manifest(e, format_version=0)))[1] == "krk_bad_version"
    extra = {"project.json": _project_bytes(), "annex/data.ttl": b"<a:b> <a:c> <a:d> ."}
    assert _code(local, _zip(extra, _manifest(e)))[1] == "krk_contents"
    assert _code(local, b"not a zip at all")[1] == "krk_not_zip"


def test_models_validate_each_file(local):
    def bad(path, content):
        e = {"project.json": _project_bytes(), path: content}
        return _code(local, _zip(e, _manifest(e)))
    assert bad("annex/queries.json", b'[{"name": ""}]')[1] == "krk_invalid"
    assert bad("annex/ops-history.json", b'{"undo": [{"id": "1", "ts": "t", "label": "x", "snapshot": {"evil": 1}}]}')[1] == "krk_invalid"
    assert bad("annex/editor-sources.json", json.dumps({"onto.ttl": {"text": "@prefix : <", "canon_etag": "0" * 16}}).encode())[1] == "krk_invalid"
    assert bad("annex/editor-sources.json", json.dumps({"../x": {"text": "", "canon_etag": "0" * 16}}).encode())[1] == "krk_invalid"
    assert bad("annex/data.ttl", b"<<< not turtle")[1] == "krk_invalid"
    assert bad("annex/releases.json", b'[{"version": "1.0", "at": "x", "snapshot": {}}]')[1] == "krk_invalid"
    assert bad("workshop/inbox.json", b'{"items": [{"id": "c1", "kind": "vote", "author": "a", "created_at": "x", "status": "counted", "x": 1}]}')[1] == "krk_invalid"
    assert bad("workshop/board.json", b'{"notes": [{"id": 1}]}')[1] == "krk_invalid"
    assert bad("workshop/export-logo.png", b"<svg onload='x'><script>alert(1)</script></svg>")[1] == "krk_invalid"
    assert bad("workshop/export-logo.png", b"\x89PNG\r\n\x1a\n" + b"\0" * 64)[1] == "krk_invalid"
    assert bad("workshop/export-logo.png", b"\x89PNG\r\n\x1a\n" + os.urandom(600 * 1024))[1] == "krk_invalid"
    assert bad("workshop/export-template.json", b'{"primary": "red"}')[1] == "krk_invalid"
    assert bad("workshop/export-template.json", b'{"script": "x"}')[1] == "krk_invalid"
    assert bad("local-store/data/000.nt", b"<a:b> <a:c> <a:d> .")[1] == "krk_contents"
    # textes de l'atelier : caractères de bidirectionnalité refusés (mêmes interdits qu'à la saisie)
    p = Project.model_validate_json(_project_bytes())
    p.workshop = WorkshopState()
    from ontoforge.workshop.model import OpenPoint
    p.workshop.open_points.append(OpenPoint(id="o1", text="a\u202eb", created_at="x", updated_at="x"))
    e = {"project.json": p.model_dump_json().encode()}
    assert _code(local, _zip(e, _manifest(e)))[1] == "krk_invalid"
    e = {"project.json": b'{"id": "x"}'}
    assert _code(local, _zip(e, _manifest(e)))[1] == "krk_invalid"
    # un import refusé ne laisse aucun dossier de projet
    assert {d.name for d in store.projects_dir().iterdir()} == set() if store.projects_dir().is_dir() else True


def test_failed_local_data_rolls_back(local, monkeypatch):
    pid = fill(local)
    data = local.get(f"/api/projects/{pid}/export.krk").content
    before = {d.name for d in store.projects_dir().iterdir()}
    monkeypatch.setenv("ONTOFORGE_LOCAL_STORE_MAX_TRIPLES", "1")
    r = _import(local, data)
    assert r.status_code in (413, 422) and r.json()["code"] == "krk_local_data"
    assert {d.name for d in store.projects_dir().iterdir()} == before   # tout ou rien


def test_migration_chain(monkeypatch):
    """Une ancienne version de format passe par la table des migrations (n -> n+1)."""
    seen = []

    def v0_to_v1(m, files):
        seen.append(m["format_version"])
        files = {("project.json" if k == "projet.json" else k): v for k, v in files.items()}
        m["contents"] = [{**c, "path": "project.json" if c["path"] == "projet.json" else c["path"]} for c in m["contents"]]
        return m, files

    monkeypatch.setitem(krk.MIGRATIONS, 0, v0_to_v1)
    m, files = krk.migrate({"format": "krk", "format_version": 0, "contents": [{"path": "projet.json"}]}, {"projet.json": b"{}"})
    assert seen == [0] and m["format_version"] == 1 and set(files) == {"project.json"}


# ---- droits ---------------------------------------------------------------------------------------------------------------------

def test_rights_reader_scope_and_ownership():
    from tests.test_collab import ENV, PW  # noqa: F401
    import os
    mp = pytest.MonkeyPatch()
    import tempfile
    tmp = tempfile.mkdtemp()
    mp.setenv("ONTOFORGE_DATA", tmp)
    mp.setenv("ONTOFORGE_LOCAL_STORE_DIR", os.path.join(tmp, "ls"))
    for k in ("ONTOFORGE_PUBLIC", "ONTOFORGE_AUTH_USERS_FILE", "ONTOFORGE_AUTH_ADMINS"):
        mp.delenv(k, raising=False)
    for k, v in ENV.items():
        mp.setenv(k, v)
    limiter.reset()
    try:
        from ontoforge.main import create_app
        from tests.test_collab import User
        app = create_app()
        alice, bob, carol = User(app, "alice"), User(app, "bob"), User(app, "carol")
        pid = alice.post("/api/projects", json={"name": "Parc", "sample": "automaint"}).json()["id"]
        url = f"/api/projects/{pid}/export.krk"
        # projet d'autrui : introuvable
        assert bob.get(url).status_code == 404
        # atelier avec un post-it en attente et une proposition
        h = {"X-CSRF-Token": alice.csrf, "If-Match": "*"}
        s = Scribe(alice.c, pid, h)
        assert s.take().status_code == 200
        sid = s.post("/sessions", {"title": "S"}).json()["id"]
        s.post("/board/notes", {"session_id": sid, "text": "Camion"})
        s.post("/board/notes", {"session_id": sid, "text": "Camion"})   # doublon : Krakie le signale au bac du scribe
        s.post("/glossary", {"term": "Véhicule"})
        assert alice.post(f"/api/projects/{pid}/workshop/inbox", json={"kind": "term", "text": "Immobilisation"}).status_code == 201
        s.post("/krakie/opinion", {"session_id": sid})
        alice.post(f"/api/projects/{pid}/access/members", json={"login": "bob", "role": "reader"})
        rb = bob.get(url)
        assert rb.status_code == 200
        z = zipfile.ZipFile(io.BytesIO(rb.content))
        assert json.loads(z.read("manifest.json"))["exporter"]["scope"] == "reader"
        assert "workshop/inbox.json" not in z.namelist()
        b = bd.Board.model_validate_json(z.read("workshop/board.json"))
        assert b.notes and all(n.status == "wall" for n in b.notes)
        assert "alice" not in json.dumps(json.loads(z.read("manifest.json")))   # aucun compte dans le manifeste
        # bob importe : nouveau projet, à lui ; l'original reste à alice, inchangé
        before = (store.project_dir(pid) / "project.json").read_bytes()
        r = bob.c.post("/api/projects/import-krk", files={"file": ("p.krk", rb.content)}, headers={"X-CSRF-Token": bob.csrf})
        assert r.status_code == 201, r.text
        new = r.json()["project"]["id"]
        assert new != pid and (store.project_dir(pid) / "project.json").read_bytes() == before
        from ontoforge.collab import access
        assert access.read(new)["owner"] == "bob" and access.read(new)["members"] == {}
        assert new in bob.ids() and new not in carol.ids()   # alice, premier administrateur, voit tout projet (L42)
        assert access.read(pid)["owner"] == "alice"
        # alice exporte en propriétaire : tout, file comprise
        za = zipfile.ZipFile(io.BytesIO(alice.get(url).content))
        assert "workshop/inbox.json" in za.namelist()
        assert json.loads(za.read("manifest.json"))["exporter"]["scope"] == "full"
        assert any(n.status == "pending" for n in bd.Board.model_validate_json(za.read("workshop/board.json")).notes)
        # sans session : 401
        anon = TestClient(app, base_url="https://testserver")
        assert anon.get(url).status_code == 401
        assert anon.post("/api/projects/import-krk", files={"file": ("p.krk", rb.content)}).status_code in (401, 403)
    finally:
        mp.undo()


def test_import_rate_limited(local, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_KRK_PER_MINUTE", "2")
    limiter.reset()
    assert [_code(local, b"x")[1] for _ in range(3)] == ["krk_not_zip", "krk_not_zip", "krk_rate"]


def test_routes_classified():
    from ontoforge.collab.routes import NO_PROJECT, ROUTES, P
    assert ROUTES[("GET", P + "/export.krk")][0] == "read"
    assert ("POST", "/api/projects/import-krk") in NO_PROJECT
