"""L56 : atelier métier, modèle et API (CONTRACTS.md §21, D-L56-01).

Modèle et rétrocompatibilité, entrées hostiles, scribe unique (409), droits du partage, promotion par les opérations validées
(OWL 2 DL, dcterms:source), couverture des questions (logique L25), vue projetée sans IRI, parité des messages fr / en,
et le parcours de bout en bout sur l'exemple automaint.
"""
from __future__ import annotations

import hashlib
import re
import string

import pytest
from fastapi.testclient import TestClient

from ontoforge.auth import limiter, passwords
from ontoforge.conformance import practices
from ontoforge.conformance.profiles import check_conformance
from ontoforge.core.onto_model import OntologyMeta, OntoModel
from ontoforge.core.project import Project
from ontoforge.editing.ops import apply_ops
from ontoforge.io.rdf_export import serialize
from ontoforge.io.rdf_import import parse_ontology
from ontoforge.workshop import messages, service

AM = "https://w3id.org/ontoforge/automaint#"
SRC = practices.DCT + "source"
SEAT = "X-Workshop-Seat"


# ---- outils ---------------------------------------------------------------------------------------------------------------

@pytest.fixture
def local(tmp_path, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_DATA", str(tmp_path))
    for k in ("ONTOFORGE_AUTH", "ONTOFORGE_PUBLIC"):
        monkeypatch.delenv(k, raising=False)
    from ontoforge.main import create_app
    return TestClient(create_app())


class Scribe:
    """Client d'atelier : garde le jeton de place et l'ajoute aux écritures."""

    def __init__(self, client, pid, headers=None):
        self.c, self.pid, self.h = client, pid, dict(headers or {})
        self.seat = None

    def url(self, path=""):
        return f"/api/projects/{self.pid}/workshop{path}"

    def take(self, force=False):
        r = self.c.post(self.url("/scribe"), json={"force": force}, headers=self._h())
        if r.status_code == 200:
            self.seat = r.json()["seat"]
        return r

    def _h(self):
        return {**self.h, **({SEAT: self.seat} if self.seat else {})}

    def post(self, path, body, ok=True):
        r = self.c.post(self.url(path), json=body, headers=self._h())
        if ok:
            assert r.status_code in (200, 201), r.text
        return r

    def put(self, path, body):
        return self.c.put(self.url(path), json=body, headers=self._h())

    def delete(self, path):
        return self.c.delete(self.url(path), headers=self._h())

    def get(self, path=""):
        return self.c.get(self.url(path), headers=self._h())


def _new(local, sample=None):
    body = {"name": "Atelier"} | ({"sample": sample} if sample else {})
    return local.post("/api/projects", json=body).json()["id"]


@pytest.fixture
def ws(local):
    s = Scribe(local, _new(local))
    assert s.take().status_code == 200
    return s


# ---- 1. modèle et rétrocompatibilité --------------------------------------------------------------------------------------

def test_old_project_loads_unchanged(local, tmp_path):
    """Un project.json écrit avant L56 (sans clé workshop) se charge, se relit et se réécrit à l'identique."""
    pid = _new(local, "automaint")
    from ontoforge.projects import store
    path = store.project_dir(pid) / "project.json"
    p = store.get(pid)
    old = p.model_dump_json(by_alias=True, indent=2, exclude={"workshop"})
    assert '"workshop"' not in old
    path.write_text(old, encoding="utf-8")
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    q = Project.model_validate_json(old)
    assert q.workshop is None
    assert q.model_dump(by_alias=True, exclude={"workshop"}) == p.model_dump(by_alias=True, exclude={"workshop"})
    # lectures (projet, atelier, couverture) : aucun changement sur disque
    assert local.get(f"/api/projects/{pid}").json()["workshop"] is None
    w = local.get(f"/api/projects/{pid}/workshop").json()
    assert w["sessions"] == w["glossary"] == w["questions"] == w["open_points"] == w["rules"] == [] and w["scribe"] is None
    assert local.get(f"/api/projects/{pid}/workshop/coverage").json()["summary"]["total"] == 0
    assert hashlib.sha256(path.read_bytes()).hexdigest() == digest
    # un PUT du projet complet (front d'avant L56) ne change rien d'autre que ce qu'il envoie
    body = local.get(f"/api/projects/{pid}").json()
    body.pop("workshop")
    assert local.put(f"/api/projects/{pid}", json=body).status_code == 200
    assert store.get(pid).model_dump(by_alias=True, exclude={"workshop", "updated_at"}) == p.model_dump(by_alias=True, exclude={"workshop", "updated_at"})


def test_put_project_cannot_overwrite_workshop(ws):
    ws.post("/glossary", {"term": "Véhicule"})
    body = ws.c.get(f"/api/projects/{ws.pid}").json()
    body["workshop"] = {"glossary": []}
    assert ws.c.put(f"/api/projects/{ws.pid}", json=body).status_code == 200
    assert [t["term"] for t in ws.get().json()["glossary"]] == ["Véhicule"]


def test_crud_all_collections(ws):
    s = ws.post("/sessions", {"title": "Maintenance parc", "objective": "Planifier les immobilisations", "date": "2026-12-03",
                              "participants": [{"first_name": "Lina", "role": "responsable atelier"}, {"first_name": "Marc", "role": "planificateur"}]}).json()
    assert s["phase"] == "framing" and s["timer"]["count"] == 6 and len(s["participants"]) == 2
    assert set(s["participants"][0]) == {"id", "first_name", "role", "framework_role"}   # prénom et rôle seulement (L58 : rôle du framework)
    t = ws.post("/glossary", {"term": "Ordre de réparation", "definition": "Demande d'intervention sur un véhicule",
                              "synonyms": ["bon de travaux", "bon de travaux"], "origin": {"session_id": s["id"], "author": "Lina"}}).json()
    assert t["status"] == "defined" and t["synonyms"] == ["bon de travaux"] and t["origin"]["phase"] == "framing"
    assert ws.put(f"/glossary/{t['id']}", {"status": "validated"}).json()["status"] == "validated"
    q = ws.post("/questions", {"text": "Quels véhicules ont plus de 2 ordres ce mois ?", "sample_answer": "AB-123", "priority": "must"}).json()
    assert q["priority"] == "must" and "covered" in q
    o = ws.post("/open-points", {"text": "Un devis accepté devient-il un ordre ?", "owner": "Lina"}).json()
    assert ws.put(f"/open-points/{o['id']}", {"status": "resolved", "resolution": "Non"}).json()["status"] == "resolved"
    r = ws.post("/rules", {"text": "Un ordre clôturé a au moins une pièce posée", "category": "mandatory"}).json()
    assert r["category"] == "mandatory"
    full = ws.get().json()
    assert [len(full[k]) for k in ("sessions", "glossary", "questions", "open_points", "rules")] == [1, 1, 1, 1, 1]
    for seg, x in (("glossary", t), ("questions", q), ("open-points", o), ("rules", r)):
        assert ws.delete(f"/{seg}/{x['id']}").status_code == 200
        assert ws.delete(f"/{seg}/{x['id']}").status_code == 404
    assert ws.delete(f"/sessions/{s['id']}").status_code == 200
    assert ws.put("/sessions/s-00000000", {"title": "x"}).status_code == 404


def test_phases_and_timer(ws, monkeypatch):
    import datetime as dt
    t0 = dt.datetime(2026, 12, 3, 9, 0, tzinfo=dt.timezone.utc)
    clock = {"t": t0}
    monkeypatch.setattr(service, "now", lambda: clock["t"])
    s = ws.post("/sessions", {"title": "S", "phase_minutes": {"glossary": 30}}).json()
    sid = s["id"]
    # L58 : l'ancienne phase « glossary » est acceptée en entrée et rangée dans « discovery » (Data Therapy, phase 1)
    assert s["timer"]["phases"]["discovery"]["planned_min"] == 30
    ws.put(f"/sessions/{sid}", {"timer": "start"})
    clock["t"] = t0 + dt.timedelta(minutes=10)
    s = ws.put(f"/sessions/{sid}", {"phase": "glossary"}).json()
    assert s["phase"] == "discovery" and s["timer"]["running"] and s["timer"]["phases"]["framing"]["elapsed_s"] == 600
    clock["t"] = t0 + dt.timedelta(minutes=15)
    s = ws.put(f"/sessions/{sid}", {"timer": "pause"}).json()
    assert not s["timer"]["running"] and s["timer"]["phases"]["discovery"]["elapsed_s"] == 300
    assert s["timer"]["phases"]["discovery"]["remaining_s"] == 30 * 60 - 300
    assert ws.put(f"/sessions/{sid}", {"phase": "phase9"}).status_code == 422
    assert ws.put(f"/sessions/{sid}", {"phase_minutes": {"glossary": 0}}).status_code == 422


# ---- 2. entrées hostiles ------------------------------------------------------------------------------------------------

@pytest.mark.parametrize("bad, code", [
    ({"term": "x" * 121}, "too_long"),
    ({"term": "Ordre‮eludom"}, "bad_chars"),          # inversion de sens d'écriture (Trojan Source)
    ({"term": "Ordre\x00"}, "bad_chars"),
    ({"term": "Ordre\nde réparation"}, "bad_chars"),       # champ sur une ligne
    ({"term": "Ordre", "definition": "a\x1b[31mb"}, "bad_chars"),
    ({"term": ""}, "required"),
    ({"term": 12}, "bad_type"),
    ({"term": "Ordre", "status": "stable"}, "bad_value"),
    ({"term": "Ordre", "synonyms": ["s"] * 21}, "too_many"),
    ({"term": "Ordre", "iri": "https://x"}, "unknown_field"),
    ({"term": "Ordre", "origin": {"session_id": "s-ffffffff"}}, "session_not_found"),
])
def test_hostile_inputs_are_refused(ws, bad, code):
    r = ws.post("/glossary", bad, ok=False)
    assert r.status_code in (404, 422) and r.json()["code"] == code, r.text
    assert ws.get().json()["glossary"] == []


def test_hostile_inputs_other_collections(ws):
    assert ws.post("/questions", {"text": "q" * 501}, ok=False).json()["code"] == "too_long"
    assert ws.post("/questions", ["not", "an", "object"], ok=False).json()["code"] == "bad_body"
    assert ws.post("/sessions", {"title": "S", "date": "03/12/2026"}, ok=False).json()["code"] == "bad_date"
    assert ws.post("/sessions", {"title": "S", "participants": [{"first_name": "lina@exemple.org"}]}, ok=False).json()["code"] == "bad_first_name"
    assert ws.post("/sessions", {"title": "S", "participants": [{"first_name": "Lina", "email": "x"}]}, ok=False).json()["code"] == "unknown_field"
    assert ws.post("/rules", {"text": "r", "category": "shacl"}, ok=False).json()["code"] == "bad_value"
    # le texte HTML est gardé tel quel (c'est au front d'échapper) et ne casse pas l'export Turtle à la promotion
    t = ws.post("/glossary", {"term": "<script>alert(1)</script> \"Pièce\"", "definition": "a ; b . c"}).json()
    assert t["term"].startswith("<script>")
    r = ws.post(f"/glossary/{t['id']}/promote", {"kind": "class", "name": "Piece"}).json()
    ttl = serialize(_project(ws).onto, "turtle")
    assert parse_ontology(ttl, None, "x.ttl")[0].classes[r["iri"]]


def test_duplicate_term_and_limits(ws, monkeypatch):
    ws.post("/glossary", {"term": "Véhicule"})
    assert ws.post("/glossary", {"term": "vehicule"}, ok=False).json()["code"] == "duplicate_term"
    monkeypatch.setitem(service.LIMITS, "rules", 2)
    ws.post("/rules", {"text": "a"}), ws.post("/rules", {"text": "b"})
    assert ws.post("/rules", {"text": "c"}, ok=False).json()["code"] == "limit_reached"


# ---- 3. scribe unique ---------------------------------------------------------------------------------------------------

def test_write_without_pen_is_409(local):
    pid = _new(local)
    s = Scribe(local, pid)
    r = s.post("/glossary", {"term": "Véhicule"}, ok=False)
    assert r.status_code == 409 and r.json()["code"] == "scribe_required" and "un seul scribe" in r.json()["detail"]
    assert s.take().status_code == 200
    s.post("/glossary", {"term": "Véhicule"})


def test_second_seat_gets_clean_409_and_reads_stay_free(local):
    pid = _new(local)
    a, b = Scribe(local, pid), Scribe(local, pid)   # deux onglets, même compte (mode local)
    assert a.take().status_code == 200
    r = b.take()
    assert r.status_code == 409 and r.json()["code"] == "scribe_busy" and r.json()["scribe"] == "local"
    r = b.post("/glossary", {"term": "X"}, ok=False)
    assert r.status_code == 409 and r.json()["code"] == "scribe_busy"
    b.seat = "jeton-invente"
    assert b.post("/glossary", {"term": "X"}, ok=False).json()["code"] == "scribe_lost"
    assert b.get().status_code == 200 and b.get().json()["scribe"]["you"] is False and a.get().json()["scribe"]["you"] is True
    assert "seat" not in a.get().json()["scribe"]
    # le propriétaire peut forcer ; l'ancien scribe reçoit alors « vous n'êtes plus le scribe »
    b.seat = None
    assert b.take(force=True).status_code == 200
    r = a.post("/glossary", {"term": "Y"}, ok=False)
    assert r.status_code == 409 and r.json()["code"] == "scribe_lost"
    b.post("/glossary", {"term": "Y"})
    # rendre la main
    assert b.delete("/scribe").status_code == 200 and b.get().json()["scribe"] is None


def test_idle_pen_can_be_taken(local, monkeypatch):
    import datetime as dt
    pid = _new(local)
    a, b = Scribe(local, pid), Scribe(local, pid)
    a.take()
    later = service.now() + dt.timedelta(seconds=service.idle_seconds() + 5)
    monkeypatch.setattr(service, "now", lambda: later)
    assert b.take().status_code == 200          # bail inactif : libre
    assert a.post("/glossary", {"term": "Z"}, ok=False).json()["code"] == "scribe_lost"


def test_seat_token_never_stored_in_clear(ws):
    from ontoforge.projects import store
    raw = store.read_file(ws.pid, service.SEAT_FILE)
    assert ws.seat not in raw and hashlib.sha256(ws.seat.encode()).hexdigest() in raw
    assert ws.seat not in (store.project_dir(ws.pid) / "project.json").read_text()


# ---- 4. droits (partage L40) --------------------------------------------------------------------------------------------

PW = "-".join(["atelier", "metier", "essai"])   # secret de test assemblé à l'exécution


@pytest.fixture(scope="module")
def auth_app(tmp_path_factory):
    mp = pytest.MonkeyPatch()
    tmp = tmp_path_factory.mktemp("l56")
    mp.setenv("ONTOFORGE_DATA", str(tmp))
    for k in ("ONTOFORGE_PUBLIC", "ONTOFORGE_AUTH_USERS_FILE", "ONTOFORGE_AUTH_ADMINS"):
        mp.delenv(k, raising=False)
    h = passwords.hash_password(PW)
    mp.setenv("ONTOFORGE_AUTH", "password")
    mp.setenv("ONTOFORGE_SECRET_KEY", "".join(string.ascii_letters[:24]) * 2)
    mp.setenv("ONTOFORGE_AUTH_USERS", ";".join(f"{u}:{h}" for u in ("alice", "bob", "carol", "dave")))
    limiter.reset()
    from ontoforge.main import create_app
    yield create_app()
    mp.undo()


def _login(app, name):
    c = TestClient(app, base_url="https://testserver")
    r = c.post("/api/auth/login", json={"username": name, "password": PW})
    assert r.status_code == 200, r.text
    return c, {"X-CSRF-Token": r.json()["csrf"], "If-Match": "*"}


def test_rights_follow_sharing(auth_app):
    limiter.reset()
    (ca, ha), (cb, hb), (cc, hc), (cd, hd) = (_login(auth_app, u) for u in ("alice", "bob", "carol", "dave"))
    pid = ca.post("/api/projects", json={"name": "Garage"}, headers=ha).json()["id"]
    for who, role in (("bob", "reader"), ("carol", "editor")):
        assert ca.post(f"/api/projects/{pid}/access/members", json={"login": who, "role": role}, headers=ha).status_code == 200
    alice, bob, carol, dave = Scribe(ca, pid, ha), Scribe(cb, pid, hb), Scribe(cc, pid, hc), Scribe(cd, pid, hd)
    assert dave.get().status_code == 404 and dave.take().status_code == 404          # étranger : projet « introuvable »
    assert bob.take().status_code == 403 and bob.take().json()["code"] == "read_only"  # lecteur : pas de stylo
    assert carol.take().status_code == 200                                             # éditeur : scribe
    s = carol.post("/sessions", {"title": "Atelier"}).json()
    carol.post("/glossary", {"term": "Véhicule"})
    assert bob.get().status_code == 200 and bob.get(f"/sessions/{s['id']}/projection").status_code == 200   # lecture libre
    assert bob.post("/glossary", {"term": "X"}, ok=False).status_code == 403
    r = alice.post("/glossary", {"term": "X"}, ok=False)                                # propriétaire sans la main : 409
    assert r.status_code == 409 and r.json()["code"] == "scribe_busy" and r.json()["scribe"] == "carol"
    assert alice.take().status_code == 409                                              # pas de prise sans forcer
    alice.h["If-Match"] = ca.get(f"/api/projects/{pid}", headers=ha).headers["etag"]   # L63 : version précise exigée pour forcer
    assert alice.take(force=True).status_code == 200                                    # le propriétaire force
    assert carol.post("/glossary", {"term": "Y"}, ok=False).json()["code"] == "scribe_lost"
    assert carol.delete("/scribe").status_code == 403                                   # carol n'est plus scribe
    # sans If-Match sur un projet partagé : 428 comme toute écriture (L40)
    r = cc.post(f"/api/projects/{pid}/workshop/glossary", json={"term": "Z"}, headers={"X-CSRF-Token": hc["X-CSRF-Token"]})
    assert r.status_code == 428
    act = ca.get(f"/api/projects/{pid}/activity", headers=ha).json()
    entries = act if isinstance(act, list) else next(v for v in act.values() if isinstance(v, list))
    assert any(e["action"] == "workshop" and e["user"] == "carol" for e in entries)   # écritures d'atelier au journal d'activité


# ---- 5. promotion -------------------------------------------------------------------------------------------------------

def _project(s: Scribe) -> Project:
    from ontoforge.projects import store
    return store.get(s.pid)


def _sources(onto: OntoModel, iri: str) -> list[str]:
    from ontoforge.editing.ops import entity
    e = entity(onto, iri)
    return [a.value for a in e.annotations if a.property == SRC] if e else []


def test_promotion_kinds_and_source(local):
    s = Scribe(local, _new(local, "automaint"))
    s.take()
    sess = s.post("/sessions", {"title": "Maintenance parc", "date": "2026-12-03"}).json()
    s.put(f"/sessions/{sess['id']}", {"phase": "entities"})
    org = {"session_id": sess["id"], "author": "Lina"}
    t1 = s.post("/glossary", {"term": "Immobilisation", "definition": "Période où un véhicule ne roule pas", "status": "validated", "origin": org}).json()
    r = s.post(f"/glossary/{t1['id']}/promote", {"kind": "class", "parent": AM + "ServiceOperation"}).json()
    assert r["iri"] == AM + "Immobilisation" and r["term"]["promotion_state"] == "active"
    p = _project(s)
    c = p.onto.classes[AM + "Immobilisation"]
    assert c.labels["fr"] == "Immobilisation" and AM + "ServiceOperation" in c.sub_class_of
    src = _sources(p.onto, r["iri"])
    assert len(src) == 1 and "Maintenance parc" in src[0] and "2 · Modélisation au brouillon" in src[0] and f"term/{t1['id']}" in src[0]
    ann = {a.property: a.value for a in c.annotations}
    assert ann[practices.SKOS_DEFINITION].startswith("Période") and ann[practices.VS_STATUS] == "testing"
    # déjà promu : 409 ; attribut sans domaine : 422 clair ; relation ; énumération ; lien vers un existant
    assert s.post(f"/glossary/{t1['id']}/promote", {"kind": "class"}, ok=False).json()["code"] == "already_promoted"
    t2 = s.post("/glossary", {"term": "Motif d'immobilisation", "origin": org}).json()
    assert s.post(f"/glossary/{t2['id']}/promote", {"kind": "attribute"}, ok=False).json()["code"] == "promotion_needs"
    a = s.post(f"/glossary/{t2['id']}/promote", {"kind": "attribute", "domain": AM + "Immobilisation"}).json()
    assert a["iri"] == AM + "motifDImmobilisation"
    t3 = s.post("/glossary", {"term": "Panne", "origin": org}).json()
    e = s.post(f"/glossary/{t3['id']}/promote", {"kind": "enum_value", "property": a["iri"]}).json()
    t4 = s.post("/glossary", {"term": "Accident", "origin": org}).json()
    s.post(f"/glossary/{t4['id']}/promote", {"kind": "enum_value", "property": a["iri"]})
    p = _project(s)
    dp = p.onto.datatype_properties[a["iri"]]
    assert [v.value for v in dp.range_expr.one_of] == ["Panne", "Accident"] and dp.range_expr.base.endswith("#string")
    assert len(_sources(p.onto, a["iri"])) == 3 and any("valeur « Panne »" in x for x in _sources(p.onto, a["iri"]))
    t5 = s.post("/glossary", {"term": "concerne", "origin": org}).json()
    rel = s.post(f"/glossary/{t5['id']}/promote", {"kind": "relation", "name": "immobilises", "domain": AM + "Immobilisation", "range": AM + "Vehicle"}).json()
    assert rel["iri"] in _project(s).onto.object_properties
    t6 = s.post("/glossary", {"term": "Véhicule", "definition": "Engin suivi par le parc", "origin": org}).json()
    lk = s.post(f"/glossary/{t6['id']}/promote", {"kind": "link", "iri": AM + "Vehicle"}).json()
    assert lk["iri"] == AM + "Vehicle" and _sources(_project(s).onto, AM + "Vehicle")
    assert check_conformance(_project(s).onto).profiles["DL"] is True


def test_promotion_refused_by_owl_checks_changes_nothing(local):
    s = Scribe(local, _new(local, "automaint"))
    s.take()
    before = _project(s).onto.model_dump()
    t = s.post("/glossary", {"term": "Vehicle"}).json()                 # IRI déjà prise
    r = s.post(f"/glossary/{t['id']}/promote", {"kind": "class"}, ok=False)
    assert r.status_code == 422 and r.json()["code"] == "promotion_refused" and "existe déjà" in r.json()["detail"]
    r = s.post(f"/glossary/{t['id']}/promote", {"kind": "relation", "name": "x1", "domain": AM + "Vehicle", "range": AM + "Inconnue"}, ok=False)
    assert r.json()["code"] == "promotion_refused"
    r = s.post(f"/glossary/{t['id']}/promote", {"kind": "enum_value", "property": AM + "modelYear", "value": "deux mille"}, ok=False)
    assert r.json()["code"] == "promotion_refused"                        # forme lexicale invalide pour la portée
    r = s.post(f"/glossary/{t['id']}/promote", {"kind": "class", "name": "1abc"}, ok=False)
    assert r.json()["code"] == "promotion_bad_name"
    r = s.post(f"/glossary/{t['id']}/promote", {"kind": "link", "iri": AM + "Nope"}, ok=False)
    assert r.json()["code"] == "unknown_entity"
    assert _project(s).onto.model_dump() == before
    assert s.get().json()["glossary"][0]["promoted"] is None


def test_promotion_undo_then_promote_again(local):
    s = Scribe(local, _new(local, "automaint"))
    s.take()
    t = s.post("/glossary", {"term": "Contre-visite"}).json()
    r = s.post(f"/glossary/{t['id']}/promote", {"kind": "class"}).json()
    assert r["can_undo"]
    assert local.post(f"/api/projects/{s.pid}/ops/undo").status_code == 200
    g = s.get().json()["glossary"][0]
    assert g["promoted"]["iri"] == r["iri"] and g["promotion_state"] == "undone"
    assert s.post(f"/glossary/{t['id']}/promote", {"kind": "class"}).json()["term"]["promotion_state"] == "active"


def test_add_enum_value_op_rules():
    o = OntoModel(meta=OntologyMeta(iri="https://ex.org/o#"))
    p = Project(id="x", name="x", created_at="t", updated_at="t", onto=o)
    assert not apply_ops(p, [{"op": "add_class", "name": "A"}, {"op": "add_datatype_property", "name": "s", "domain": ["https://ex.org/o#A"]},
                             {"op": "add_enum_value", "iri": "https://ex.org/o#s", "value": "ouvert"}]).errors
    res = apply_ops(p, [{"op": "add_enum_value", "iri": "https://ex.org/o#s", "value": "ouvert"}])
    assert res.errors and "déjà" in res.errors[0]["message"]
    assert apply_ops(p, [{"op": "add_enum_value", "iri": "https://ex.org/o#nope", "value": "x"}]).errors
    assert apply_ops(p, [{"op": "add_enum_value", "iri": "https://ex.org/o#s", "value": "  "}]).errors
    ttl = serialize(p.onto, "turtle")
    back = parse_ontology(ttl, None, "x.ttl")[0]
    assert [v.value for v in back.datatype_properties["https://ex.org/o#s"].range_expr.one_of] == ["ouvert"]
    assert check_conformance(p.onto).profiles["DL"] is True


# ---- 6. couverture et vue projetée ---------------------------------------------------------------------------------------

def test_coverage_reuses_l25_logic(local):
    from ontoforge.assistant import docdraft
    s = Scribe(local, _new(local, "automaint"))
    s.take()
    q1 = s.post("/questions", {"text": "Quels véhicules ont un ordre de réparation ouvert ?", "priority": "must"}).json()
    q2 = s.post("/questions", {"text": "Quelle est la durée d'immobilisation moyenne ?", "priority": "must"}).json()
    s.post("/glossary", {"term": "Immobilisation"})
    cov = s.get("/coverage").json()
    p = _project(s)
    ref = docdraft.coverage([q1["text"], q2["text"]], p.onto, OntoModel(meta=OntologyMeta(iri=p.onto.meta.iri)))
    assert [c["covered"] for c in cov["questions"]] == [r["covered"] for r in ref]
    assert [c["terms"] for c in cov["questions"]] == [r["terms"] for r in ref]
    by = {c["id"]: c for c in cov["questions"]}
    assert by[q2["id"]]["glossary_hints"] and by[q2["id"]]["glossary_hints"][0]["term"] == "Immobilisation"
    assert cov["summary"]["must_total"] == 2


def test_projection_has_no_iri_and_no_owl(local):
    s = Scribe(local, _new(local, "automaint"))
    s.take()
    sess = s.post("/sessions", {"title": "Maintenance parc", "participants": [{"first_name": "Lina", "role": "atelier"}]}).json()
    t = s.post("/glossary", {"term": "Immobilisation", "definition": "Arrêt du véhicule", "origin": {"session_id": sess["id"]}}).json()
    s.post(f"/glossary/{t['id']}/promote", {"kind": "class"})
    s.post("/questions", {"text": "Combien d'immobilisations ce mois ?", "origin": {"session_id": sess["id"]}})
    s.post("/open-points", {"text": "Une panne courte compte-t-elle ?", "owner": "Lina", "origin": {"session_id": sess["id"]}})
    s.put(f"/sessions/{sess['id']}", {"focus": {"kind": "term", "id": t["id"]}, "phase": "glossary"})
    v = local.get(f"/api/projects/{s.pid}/workshop/sessions/{sess['id']}/projection").json()
    text = str(v)
    assert "http" not in text and "owl" not in text.lower() and "iri" not in text.lower() and "promoted" not in text
    assert v["focus"]["text"] == "Immobilisation" and v["phase"]["index"] == 2 and v["counts"]["open_points"] == 1
    assert s.put(f"/sessions/{sess['id']}", {"focus": {"kind": "term", "id": "t-00000000"}}).json()["code"] == "focus_not_found"


# ---- 7. parité des messages fr / en ---------------------------------------------------------------------------------------

def test_messages_parity():
    ph = re.compile(r"\{(\w+)\}")
    for code, (fr, en) in messages.MESSAGES.items():
        assert fr.strip() and en.strip(), code
        assert set(ph.findall(fr)) == set(ph.findall(en)), code
    for table in (messages.PHASE_LABELS, messages.KIND_LABELS, messages.WHAT):
        assert all(len(v) == 2 and all(v) for v in table.values())
    assert set(messages.PHASE_LABELS) == set(service.PHASES)
    # chaque code levé dans le service existe dans le catalogue
    import inspect
    from ontoforge.workshop import inbox
    src = inspect.getsource(service) + inspect.getsource(inbox) + inspect.getsource(__import__("ontoforge.api.workshop", fromlist=["x"]))
    used = set(re.findall(r"WorkshopError\(\d+, \"(\w+)\"", src)) | set(re.findall(r"\"(scribe_lost)\"", src))
    assert used and used <= set(messages.MESSAGES), used - set(messages.MESSAGES)


def test_messages_in_english(local):
    pid = _new(local)
    assert local.put("/api/settings", json={"language": {"ui": "en"}}).status_code == 200
    try:
        r = local.post(f"/api/projects/{pid}/workshop/glossary", json={"term": "x"})
        assert r.status_code == 409 and r.json()["detail"].startswith("Take the pen")
        s = Scribe(local, pid)
        s.take()
        assert s.post("/glossary", {"term": "x" * 200}, ok=False).json()["detail"] == "The “term” field is longer than 120 characters."
        assert s.get().json()["phases"][0]["label"] == "Framing"
    finally:
        local.put("/api/settings", json={"language": {"ui": "fr"}})


# ---- 8. parcours de bout en bout sur automaint ---------------------------------------------------------------------------

TERMS = [  # (terme, définition, promotion)
    ("Immobilisation", "Période pendant laquelle un véhicule ne peut pas rouler", ("class", {})),
    ("Contre-visite", "Visite obligatoire après un contrôle défavorable", ("class", {"parent": AM + "ServiceOperation"})),
    ("Atelier mobile", "Équipe qui intervient sur site", ("class", {"parent": AM + "Garage"})),
    ("Créneau", "Plage horaire réservée pour une intervention", ("class", {})),
    ("Motif d'arrêt", "Raison d'une immobilisation", ("attribute", {"domain": AM + "Immobilisation"})),
    ("Durée prévue", "Durée estimée de l'immobilisation en heures", ("attribute", {"domain": AM + "Immobilisation", "range": "http://www.w3.org/2001/XMLSchema#decimal"})),
    ("Immobilise", "Une immobilisation porte sur un véhicule", ("relation", {"name": "immobilises", "domain": AM + "Immobilisation", "range": AM + "Vehicle"})),
    ("Réservé pour", "Un créneau est réservé pour un ordre de réparation", ("relation", {"name": "bookedFor", "domain": AM + "Creneau", "range": AM + "RepairOrder"})),
    ("Panne", "Arrêt dû à une défaillance", ("enum_value", {"property": AM + "motifDArret"})),
    ("Accident", "Arrêt dû à un sinistre", ("enum_value", {"property": AM + "motifDArret"})),
] + [(f"Terme {i}", f"Définition du terme {i}", None) for i in range(10)]

QUESTIONS = [
    ("Quels véhicules sont en immobilisation cette semaine ?", "AB-123", "must"),
    ("Quelle est la durée prévue d'une immobilisation ?", "4 h", "must"),
    ("Quels créneaux sont réservés pour un ordre de réparation ?", "lundi 9 h", "must"),
    ("Quel est le motif d'arrêt le plus fréquent ?", "Panne", "should"),
    ("Quelles contre-visites sont à planifier ?", "CV-12", "should"),
    ("Quel atelier mobile intervient sur un véhicule ?", "Équipe Sud", "should"),
    ("Quel est le coût d'immobilisation d'un véhicule ?", "inconnue", "later"),
    ("Qui valide la clôture d'un ordre ?", "le chef d'atelier", "later"),
]


def test_end_to_end_automaint(local):
    s = Scribe(local, _new(local, "automaint"))
    assert s.take().status_code == 200
    sess = s.post("/sessions", {"title": "Maintenance parc", "objective": "Planifier les immobilisations du parc", "date": "2026-12-03",
                                "participants": [{"first_name": "Lina", "role": "responsable atelier"}, {"first_name": "Marc", "role": "planificateur"},
                                                 {"first_name": "Zoé", "role": "architecte"}]}).json()
    sid = sess["id"]
    s.put(f"/sessions/{sid}", {"phase": "glossary", "timer": "start"})
    ids = []
    for term, definition, _ in TERMS:
        ids.append(s.post("/glossary", {"term": term, "definition": definition, "status": "validated",
                                        "origin": {"session_id": sid, "author": "Lina"}}).json()["id"])
    assert len(s.get().json()["glossary"]) == 20
    s.put(f"/sessions/{sid}", {"phase": "use_cases"})
    for text, answer, prio in QUESTIONS:
        s.post("/questions", {"text": text, "sample_answer": answer, "priority": prio, "origin": {"session_id": sid}})
    s.put(f"/sessions/{sid}", {"phase": "entities"})
    promoted = []
    for tid, (term, _, promo) in zip(ids, TERMS):
        if promo:
            r = s.post(f"/glossary/{tid}/promote", {"kind": promo[0], **promo[1]}).json()
            promoted.append((promo[0], r["iri"], term))
    assert len(promoted) == 10
    cov = s.get("/coverage").json()
    assert cov["summary"]["total"] == 8 and cov["summary"]["must_total"] == 3 and cov["summary"]["must_covered"] == 3
    s.put(f"/sessions/{sid}", {"phase": "prioritization"})
    for text, owner in (("Une panne courte compte-t-elle comme immobilisation ?", "Lina"), ("Qui paie l'atelier mobile ?", "Marc"),
                        ("Créneau ou rendez-vous : même chose ?", "Zoé")):
        s.post("/open-points", {"text": text, "owner": owner, "origin": {"session_id": sid}})
    w = s.get().json()
    assert len(w["open_points"]) == 3 and all(o["owner"] for o in w["open_points"])
    # ontologie finale : OWL 2 DL, dcterms:source sur 100 % des éléments promus, aller-retour Turtle sans perte de la source
    p = _project(s)
    assert check_conformance(p.onto).profiles["DL"] is True
    back = parse_ontology(serialize(p.onto, "turtle"), None, "x.ttl")[0]
    assert check_conformance(back).profiles["DL"] is True
    for kind, iri, term in promoted:
        for onto in (p.onto, back):
            src = _sources(onto, iri)
            assert src and any("Maintenance parc" in x and f"« {term} »" in x for x in src), (kind, iri)
        if kind == "enum_value":
            assert term in [v.value for v in back.datatype_properties[iri].range_expr.one_of]
    assert all(t["promotion_state"] == "active" for t in w["glossary"] if t["promoted"])
    # l'analyse property graph s'enchaîne sans erreur (atelier neutre vis-à-vis de la cible)
    for target in ("curiosity", "neo4j"):
        assert local.post(f"/api/projects/{s.pid}/analyze?target={target}").status_code == 200
    v = local.get(f"/api/projects/{s.pid}/workshop/sessions/{sid}/projection").json()
    assert "http" not in str(v) and v["counts"] == {"terms": 20, "validated": 20, "questions": 8, "open_points": 3, "rules": 0}


# ---- 9. ajout du 28/11 : flux d'événements (SSE et sondage court) ----------------------------------------------------------

def _poll(s: Scribe, after=None):
    q = f"?after={after}" if after else ""
    r = s.c.get(s.url("/events") + q)
    assert r.status_code == 200, r.text
    return r.json()


def test_events_poll_typed_and_resumable(ws):
    start = ws.get().json()["last_event_id"]
    sess = ws.post("/sessions", {"title": "S"}).json()
    t = ws.post("/glossary", {"term": "Immobilisation"}).json()
    ws.put(f"/sessions/{sess['id']}", {"phase": "glossary", "timer": "start"})
    ws.put(f"/sessions/{sess['id']}", {"focus": {"kind": "term", "id": t["id"]}})
    ws.post(f"/glossary/{t['id']}/promote", {"kind": "class"})
    got = _poll(ws, start)
    types = [e["type"] for e in got["events"]]
    assert types == ["session.created", "term.added", "coverage.changed", "phase.changed", "focus.changed", "term.promoted", "coverage.changed"]
    assert not got["reset"] and got["poll_ms"] == 2000 and "http" not in str(got["events"])   # données métier seulement, aucune IRI
    ph = next(e for e in got["events"] if e["type"] == "phase.changed")
    assert ph["data"]["timer"]["running"] and ph["data"]["timer"]["server_time"] and ph["session_id"] == sess["id"]
    # reprise : seulement ce qui suit
    ws.put(f"/sessions/{sess['id']}", {"timer": "pause"})
    nxt = _poll(ws, got["last_id"])
    assert [e["type"] for e in nxt["events"]] == ["timer.changed"]
    assert _poll(ws, nxt["last_id"])["events"] == []
    # identifiant d'un autre démarrage du serveur, ou dans le futur : tout recharger
    assert _poll(ws, "deadbeef-3")["reset"] is True
    assert _poll(ws, nxt["last_id"].split("-")[0] + "-999999")["reset"] is True
    assert _poll(ws, "nimportequoi")["reset"] is True
    # un refus (409, 422) ne publie rien
    ws.post("/glossary", {"term": ""}, ok=False)
    assert _poll(ws, nxt["last_id"])["events"] == []


def test_events_buffer_overflow_gives_reset(ws, monkeypatch):
    from ontoforge.workshop import events as bus
    start = ws.get().json()["last_event_id"]
    for i in range(bus.BUFFER + 5):
        bus.publish(ws.pid, "rule.added", {"id": str(i)})
    assert _poll(ws, start)["reset"] is True


def test_sse_stream(ws, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_WORKSHOP_STREAM_SECONDS", "1")
    monkeypatch.setenv("ONTOFORGE_WORKSHOP_HEARTBEAT_SECONDS", "1")
    start = ws.get().json()["last_event_id"]
    ws.post("/glossary", {"term": "Pièce"})
    with ws.c.stream("GET", ws.url("/events"), headers={"Accept": "text/event-stream", "Last-Event-ID": start}) as r:
        assert r.status_code == 200 and r.headers["content-type"].startswith("text/event-stream")
        assert r.headers["cache-control"] == "no-store" and r.headers["x-accel-buffering"] == "no"
        body = "".join(r.iter_text())
    assert body.startswith("retry: 2000")
    assert "event: term.added" in body and "event: coverage.changed" in body and "event: tick" in body and "event: bye" in body
    assert '"max_duration"' in body
    ids = re.findall(r"^id: (\S+)$", body, re.M)
    assert ids and ids[0].startswith(start.split("-")[0])
    from ontoforge.workshop import events as bus
    assert bus.streams(ws.pid) == 0                                        # place libérée en fin de flux


def test_sse_connection_limit(ws, monkeypatch):
    from ontoforge.workshop import events as bus
    monkeypatch.setenv("ONTOFORGE_WORKSHOP_STREAMS_PER_PROJECT", "1")
    bus.acquire(ws.pid)
    try:
        r = ws.c.get(ws.url("/events"), headers={"Accept": "text/event-stream"})
        assert r.status_code == 429 and r.json()["code"] == "too_many_streams" and r.json()["poll_ms"] == 2000 and r.headers["retry-after"]
        assert ws.c.get(ws.url("/events")).status_code == 200            # le sondage court reste ouvert
    finally:
        bus.release(ws.pid)


def test_sse_stops_when_access_is_lost(monkeypatch):
    import asyncio
    from ontoforge.workshop import events as bus
    monkeypatch.setenv("ONTOFORGE_WORKSHOP_STREAM_SECONDS", "30")
    monkeypatch.setenv("ONTOFORGE_WORKSHOP_HEARTBEAT_SECONDS", "1")
    bus.acquire("projet-x")

    async def run():
        return [chunk async for chunk in bus.stream("projet-x", None, lambda: False)]
    out = "".join(asyncio.run(run()))
    assert '"access_lost"' in out and bus.streams("projet-x") == 0


# ---- 10. ajout du 28/11 : contributions des participants -----------------------------------------------------------------

def test_contributions_queue(auth_app, monkeypatch):
    limiter.reset()
    limiter.reset_hits()
    (ca, ha), (cb, hb), (cc, hc) = (_login(auth_app, u) for u in ("alice", "bob", "carol"))
    pid = ca.post("/api/projects", json={"name": "Garage"}, headers=ha).json()["id"]
    ca.post(f"/api/projects/{pid}/access/members", json={"login": "bob", "role": "reader"}, headers=ha)
    scribe, bob, carol = Scribe(ca, pid, ha), Scribe(cb, pid, hb), Scribe(cc, pid, hc)
    scribe.take()
    sess = scribe.post("/sessions", {"title": "Atelier"}).json()
    t = scribe.post("/glossary", {"term": "Véhicule", "origin": {"session_id": sess["id"]}}).json()
    ev0 = scribe.get().json()["last_event_id"]
    from ontoforge.projects import store
    pj = store.project_dir(pid) / "project.json"
    digest = hashlib.sha256(pj.read_bytes()).hexdigest()
    # le lecteur (expert métier) propose, vote et réagit sans être scribe et sans If-Match ; project.json ne bouge pas
    h = {"X-CSRF-Token": hb["X-CSRF-Token"]}
    prop = cb.post(f"/api/projects/{pid}/workshop/inbox", json={"kind": "term", "text": "Immobilisation", "detail": "Arrêt",
                                                                "name": "Lina", "session_id": sess["id"]}, headers=h)
    assert prop.status_code == 201, prop.text
    prop = prop.json()
    assert prop["status"] == "pending" and prop["author"] == "bob"
    v = cb.post(f"/api/projects/{pid}/workshop/inbox", json={"kind": "vote", "target": {"kind": "term", "id": t["id"]}}, headers=h)
    assert v.status_code == 201
    again = cb.post(f"/api/projects/{pid}/workshop/inbox", json={"kind": "vote", "target": {"kind": "term", "id": t["id"]}}, headers=h)
    assert again.status_code == 409 and again.json()["code"] == "already_voted"
    assert cb.post(f"/api/projects/{pid}/workshop/inbox", json={"kind": "reaction", "reaction": "unclear", "target": {"kind": "term", "id": t["id"]}},
                   headers=h).status_code == 201
    assert cb.post(f"/api/projects/{pid}/workshop/inbox", json={"kind": "vote", "target": {"kind": "term", "id": "t-00000000"}},
                   headers=h).json()["code"] == "target_not_found"
    assert cb.post(f"/api/projects/{pid}/workshop/inbox", json={"kind": "term", "text": "x‮y"}, headers=h).json()["code"] == "bad_chars"
    assert hashlib.sha256(pj.read_bytes()).hexdigest() == digest
    box = scribe.get("/inbox").json()
    assert [x["id"] for x in box["pending"]] == [prop["id"]] and box["tallies"][t["id"]]["votes"] == 1
    assert box["tallies"][t["id"]]["reactions"]["unclear"] == 1
    proj = scribe.get(f"/sessions/{sess['id']}/projection").json()
    assert next(g for g in proj["glossary"] if g["id"] == t["id"])["votes"] == 1
    # le lecteur ne décide pas ; le scribe accepte : le terme est créé avec le prénom en origine
    assert cb.post(f"/api/projects/{pid}/workshop/inbox/{prop['id']}/accept", json={}, headers={**h, "If-Match": "*"}).status_code == 403
    acc = scribe.post(f"/inbox/{prop['id']}/accept", {"definition": "Arrêt du véhicule", "status": "defined"}).json()
    assert acc["contribution"]["status"] == "accepted" and acc["created"]["term"] == "Immobilisation"
    assert acc["created"]["origin"]["author"] == "Lina" and acc["created"]["origin"]["session_id"] == sess["id"]
    assert scribe.post(f"/inbox/{prop['id']}/reject", {}, ok=False).json()["code"] == "contribution_decided"
    # question proposée puis rejetée ; retrait par l'auteur ; pas de retrait de la contribution d'un autre
    q = cb.post(f"/api/projects/{pid}/workshop/inbox", json={"kind": "question", "text": "Combien d'arrêts ?"}, headers=h).json()
    assert scribe.post(f"/inbox/{q['id']}/reject", {"reason": "Hors périmètre"}).json()["contribution"]["reason"] == "Hors périmètre"
    mine = cb.post(f"/api/projects/{pid}/workshop/inbox", json={"kind": "question", "text": "Qui répare ?"}, headers=h).json()
    ca.post(f"/api/projects/{pid}/access/members", json={"login": "carol", "role": "reader"}, headers=ha)
    hc2 = {"X-CSRF-Token": hc["X-CSRF-Token"]}
    assert cc.delete(f"/api/projects/{pid}/workshop/inbox/{mine['id']}", headers=hc2).json()["code"] == "not_author"
    assert cb.delete(f"/api/projects/{pid}/workshop/inbox/{mine['id']}", headers=h).status_code == 200
    assert cb.delete(f"/api/projects/{pid}/workshop/inbox/{v.json()['id']}", headers=h).status_code == 200   # retirer son vote
    assert scribe.get("/inbox").json()["tallies"][t["id"]]["votes"] == 0
    # débit : 429 propre
    from ontoforge.workshop import inbox
    monkeypatch.setitem(inbox.LIMITS, "per_minute", 1)
    limiter.reset_hits()
    assert cb.post(f"/api/projects/{pid}/workshop/inbox", json={"kind": "question", "text": "A ?"}, headers=h).status_code == 201
    r = cb.post(f"/api/projects/{pid}/workshop/inbox", json={"kind": "question", "text": "B ?"}, headers=h)
    assert r.status_code == 429 and r.json()["code"] == "contribution_rate"
    # événements typés côté flux
    types = {e["type"] for e in _poll(scribe, ev0)["events"]}
    assert {"contribution.added", "votes.changed", "contribution.decided", "contribution.withdrawn", "term.added"} <= types


# ---- 11. correctif it1 ---------------------------------------------------------------------------------------------------

def _literals(onto: OntoModel, iri: str):
    from ontoforge.editing.ops import entity
    e = entity(onto, iri)
    return [(v, k) for k, v in e.labels.items()] + [(a.value, a.lang) for a in e.annotations if a.lang]


def test_it1_promotion_keeps_workshop_language(local):
    """w3c it1 : le terme et sa définition restent @fr ; ``lang`` n'étiquette qu'un libellé fourni (RDF 1.1 Concepts §3.3)."""
    s = Scribe(local, _new(local, "automaint"))
    s.take()
    t = s.post("/glossary", {"term": "Contre-visite", "definition": "Visite obligatoire après un contrôle défavorable"}).json()
    r = s.post(f"/glossary/{t['id']}/promote", {"kind": "class", "lang": "en"}, ok=False)
    assert r.status_code == 422 and r.json()["code"] == "promotion_needs" and r.json()["field"] == "label"
    r = s.post(f"/glossary/{t['id']}/promote", {"kind": "class", "lang": "en", "label": "Follow-up inspection"}).json()
    lits = _literals(_project(s).onto, r["iri"])
    assert ("Contre-visite", "fr") in lits and ("Follow-up inspection", "en") in lits
    assert ("Visite obligatoire après un contrôle défavorable", "fr") in lits
    assert not [v for v, lg in lits if lg == "en" and v != "Follow-up inspection"]   # aucun littéral français étiqueté @en
    t2 = s.post("/glossary", {"term": "Rappel usine", "definition": "Campagne du constructeur"}).json()
    r2 = s.post(f"/glossary/{t2['id']}/promote", {"kind": "class", "name": "FactoryRecall"}).json()
    assert {lg for _, lg in _literals(_project(s).onto, r2["iri"])} == {"fr"}


def test_it1_synonyms_as_alt_labels(local):
    from ontoforge.conformance.practices import SKOS
    s = Scribe(local, _new(local, "automaint"))
    s.take()
    t = s.post("/glossary", {"term": "Ordre d'intervention", "synonyms": ["bon de travaux", "Bon de travaux", "ordre d'intervention"]}).json()
    r = s.post(f"/glossary/{t['id']}/promote", {"kind": "class"}).json()
    e = _project(s).onto.classes[r["iri"]]
    assert [(a.value, a.lang) for a in e.annotations if a.property == SKOS + "altLabel"] == [("bon de travaux", "fr")]   # sans doublon ni libellé
    v = s.post("/glossary", {"term": "Voiture", "synonyms": ["auto"]}).json()
    s.post(f"/glossary/{v['id']}/promote", {"kind": "link", "iri": AM + "Vehicle"})
    veh = _project(s).onto.classes[AM + "Vehicle"]
    assert {a.value for a in veh.annotations if a.property == SKOS + "altLabel"} == {"Voiture", "auto"}
    back = parse_ontology(serialize(_project(s).onto, "turtle"), None, "x.ttl")[0]
    assert {a.value for a in back.classes[AM + "Vehicle"].annotations if a.property == SKOS + "altLabel"} == {"Voiture", "auto"}
    assert check_conformance(back).profiles["DL"] is True


def test_it1_enum_value_closing_open_range(local):
    from ontoforge.core.onto_model import Fact, Individual
    o = OntoModel(meta=OntologyMeta(iri="https://ex.org/o#"))
    p = Project(id="x", name="x", created_at="t", updated_at="t", onto=o)
    assert not apply_ops(p, [{"op": "add_class", "name": "A"}, {"op": "add_datatype_property", "name": "nom", "domain": ["https://ex.org/o#A"]}]).errors
    res = apply_ops(p, [{"op": "add_enum_value", "iri": "https://ex.org/o#nom", "value": "Rouge"}])
    assert not res.errors and any("devient une liste fermée" in w for w in res.warnings)
    res = apply_ops(p, [{"op": "add_enum_value", "iri": "https://ex.org/o#nom", "value": "Vert"}])
    assert not res.errors and not res.warnings                                     # liste déjà fermée : pas de nouvel avertissement
    # créée et fermée dans le même lot : pas d'avertissement (rien n'existait avant)
    res = apply_ops(p, [{"op": "add_datatype_property", "name": "prio", "domain": ["https://ex.org/o#A"]},
                        {"op": "add_enum_value", "iri": "https://ex.org/o#prio", "value": "Haute"}])
    assert not res.errors and not res.warnings
    # un fait existant hors de la liste : refus
    assert not apply_ops(p, [{"op": "add_datatype_property", "name": "etiquette", "domain": ["https://ex.org/o#A"]}]).errors
    p.onto.individuals["https://ex.org/o#a1"] = Individual(iri="https://ex.org/o#a1", types=["https://ex.org/o#A"],
                                                           facts=[Fact(property="https://ex.org/o#etiquette", value="Dupont")])
    res = apply_ops(p, [{"op": "add_enum_value", "iri": "https://ex.org/o#etiquette", "value": "Rouge"}])
    assert res.errors and "incohérente" in res.errors[0]["message"] and p.onto.datatype_properties["https://ex.org/o#etiquette"].range_expr is None
    assert not apply_ops(p, [{"op": "add_enum_value", "iri": "https://ex.org/o#etiquette", "value": "Dupont"}]).errors
    # par l'atelier : l'avertissement remonte dans la réponse, la définition va en skos:scopeNote de la propriété
    s = Scribe(local, _new(local, "automaint"))
    s.take()
    t = s.post("/glossary", {"term": "Diesel", "definition": "Moteur à gazole"}).json()
    r = s.post(f"/glossary/{t['id']}/promote", {"kind": "enum_value", "property": AM + "displayName"}).json()
    assert any("liste fermée" in w for w in r["warnings"])
    dp = _project(s).onto.datatype_properties[AM + "displayName"]
    assert any(a.property.endswith("#scopeNote") and a.value == "Diesel : Moteur à gazole" and a.lang == "fr" for a in dp.annotations)


def test_it1_stop_words_normalized_and_levels(local):
    s = Scribe(local, _new(local, "automaint"))
    s.take()
    q1 = s.post("/questions", {"text": "Combien de pannes ce mois ?", "priority": "must"}).json()
    q2 = s.post("/questions", {"text": "Quel est le nom du responsable de la main d'oeuvre ?"}).json()
    q3 = s.post("/questions", {"text": "Quels ordres de réparation sont affectés à un technicien ?", "priority": "must"}).json()
    s.post("/glossary", {"term": "Responsable"})
    cov = {c["id"]: c for c in s.get("/coverage").json()["questions"]}
    assert cov[q1["id"]]["covered"] is False and cov[q1["id"]]["level"] == "none"     # « mois » est un mot vide (revue query)
    assert cov[q2["id"]]["level"] == "partial"                                         # seulement « nom », mot générique
    assert cov[q3["id"]]["level"] == "full"
    summ = s.get("/coverage").json()["summary"]
    assert summ["must_full"] == 1 and summ["must_covered"] == 1
    from ontoforge.assistant import docdraft, docheur
    assert {"moi", "dan", "san", "plu", "tou"} <= docdraft.STOP_Q and all(docheur.nkey(w) in docdraft.STOP_Q for w in ("mois", "dans", "vous"))


def test_it1_enum_values_not_unused_and_count_for_level(local):
    s = Scribe(local, _new(local, "automaint"))
    s.take()
    a = s.post("/glossary", {"term": "Motif d'arrêt"}).json()
    s.post(f"/glossary/{a['id']}/promote", {"kind": "attribute", "domain": AM + "RepairOrder"})
    v = s.post("/glossary", {"term": "Panne"}).json()
    s.post(f"/glossary/{v['id']}/promote", {"kind": "enum_value", "property": AM + "motifDArret"})
    q = s.post("/questions", {"text": "Combien de pannes ce mois ?"}).json()
    cov = s.get("/coverage").json()
    assert {c["id"]: c for c in cov["questions"]}[q["id"]]["level"] == "partial"     # valeur de liste : couverture partielle
    assert all(u["term"] != "Panne" for u in cov["unused_terms"])


def test_it1_stream_cap_per_account(ws, monkeypatch):
    from ontoforge.workshop import events as bus
    monkeypatch.setenv("ONTOFORGE_WORKSHOP_STREAMS_PER_ACCOUNT", "2")
    bus.acquire("p1", "local"), bus.acquire("p2", "local")
    try:
        r = ws.c.get(ws.url("/events"), headers={"Accept": "text/event-stream"})
        assert r.status_code == 429 and r.json()["code"] == "too_many_streams"
        bus.acquire("p3", "autre")                                             # un autre compte garde sa place
        bus.release("p3", "autre")
    finally:
        bus.release("p1", "local"), bus.release("p2", "local")
    assert bus.streams() == 0


def test_it1_events_refused_without_access_context(ws):
    from ontoforge.api import workshop as api_ws
    from ontoforge.collab import access
    from fastapi import HTTPException
    tok = access.set_ctx(None)
    try:
        with pytest.raises(HTTPException) as e:
            api_ws.get_events(ws.pid, request=None, after=None, poll=True, last_event_id=None)
        assert e.value.status_code == 403 and e.value.payload["code"] == "access_context_missing"
    finally:
        access.reset_ctx(tok)


def test_it1_deleting_project_forgets_events(local):
    from ontoforge.workshop import events as bus
    s = Scribe(local, _new(local))
    s.take()
    s.post("/glossary", {"term": "X"})
    assert bus.last_id(s.pid).endswith("-2") or int(bus.last_id(s.pid).split("-")[1]) > 0
    assert local.delete(f"/api/projects/{s.pid}").status_code == 200
    assert bus.last_id(s.pid).endswith("-0")


def test_it1_inbox_cap_all_kinds_and_purge(local, monkeypatch):
    from ontoforge.workshop import inbox
    s = Scribe(local, _new(local))
    s.take()
    t = s.post("/glossary", {"term": "Véhicule"}).json()
    u = s.post("/glossary", {"term": "Pièce"}).json()
    ib = f"/api/projects/{s.pid}/workshop/inbox"
    assert local.post(ib, json={"kind": "vote", "target": {"kind": "term", "id": t["id"]}}).status_code == 201
    for r in ("agree", "unclear"):
        assert local.post(ib, json={"kind": "reaction", "reaction": r, "target": {"kind": "term", "id": t["id"]}}).status_code == 201
    monkeypatch.setitem(inbox.LIMITS, "total", 3)
    r = local.post(ib, json={"kind": "vote", "target": {"kind": "term", "id": u["id"]}})
    assert r.status_code == 429 and r.json()["code"] == "contribution_queue_full"   # votes et réactions comptent dans le plafond
    monkeypatch.setitem(inbox.LIMITS, "total", 3000)
    assert s.delete(f"/glossary/{t['id']}").status_code == 200
    assert s.get("/inbox").json()["tallies"] == {}                                  # votes de l'élément supprimé purgés
    assert local.post(ib, json={"kind": "term", "text": "Pneu", "name": "Lina 0612"}).json()["code"] == "bad_first_name"


def test_it1_withdraw_does_not_renew_pen(ws):
    from ontoforge.projects import store
    before = store.read_file(ws.pid, service.SEAT_FILE)
    c = ws.c.post(ws.url("/inbox"), json={"kind": "question", "text": "Qui ?"}).json()
    assert ws.delete(f"/inbox/{c['id']}").status_code == 200                       # le scribe modère sans renouveler le bail
    assert store.read_file(ws.pid, service.SEAT_FILE) == before


# ---- 12. finitions (relectures it2) --------------------------------------------------------------------------------------

def test_it2_term_kept_as_alt_label_and_link_label_warns(local):
    from ontoforge.conformance.practices import SKOS
    s = Scribe(local, _new(local, "automaint"))
    s.take()
    t = s.post("/glossary", {"term": "Bon de travaux"}).json()
    r = s.post(f"/glossary/{t['id']}/promote", {"kind": "class", "label": "Ordre d'intervention", "name": "WorkOrder"}).json()
    c = _project(s).onto.classes[r["iri"]]
    assert c.labels["fr"] == "Ordre d'intervention"
    assert [(a.value, a.lang) for a in c.annotations if a.property == SKOS + "altLabel"] == [("Bon de travaux", "fr")]
    v = s.post("/glossary", {"term": "Voiture"}).json()
    r = s.post(f"/glossary/{v['id']}/promote", {"kind": "link", "iri": AM + "Vehicle", "label": "Car", "lang": "en"}).json()
    assert any("Car" in w and "ignoré" in w for w in r["warnings"])
    assert _project(s).onto.classes[AM + "Vehicle"].labels.get("en") == "Vehicle"


def test_it2_generic_words_normalized_and_existing_label_counts(local):
    from ontoforge.assistant import docheur
    assert {docheur.nkey(w) for w in ("dates", "numéros", "statuts", "types")} <= service.GENERIC
    s = Scribe(local, _new(local, "automaint"))
    s.take()
    q = s.post("/questions", {"text": "Liste des véhicules"}).json()
    g = s.post("/questions", {"text": "Quelles dates et quels numéros ?"}).json()
    s.post("/glossary", {"term": "Véhicule"})
    cov = {c["id"]: c for c in s.get("/coverage").json()["questions"]}
    assert cov[q["id"]]["level"] == "full"
    assert cov[q["id"]]["glossary_hints"][0]["suggest"] == {"kind": "link", "iri": AM + "Vehicle"}
    assert cov[g["id"]]["level"] in ("partial", "none")
