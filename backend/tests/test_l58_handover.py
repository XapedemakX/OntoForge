"""L58 : passage du tableau blanc au modèle (CONTRACTS.md §22) : groupe → terme, trait → relation candidate (promue par
apply_ops), post-it → question, point ouvert, règle ou terme ; provenance gardée. Exemples neutres (automaint)."""
from __future__ import annotations

from ontoforge.conformance import practices
from ontoforge.editing.ops import entity
from ontoforge.projects import store
from ontoforge.workshop import board

from tests.test_l58_board import local, note, ws  # noqa: F401  (fixtures)


def _group(s, name, *texts):
    ids = [note(s, t, name="Lina").json()["id"] for t in texts]
    return s.post("/board/groups", {"session_id": s.sid, "name": name, "note_ids": ids}).json()


def test_group_to_term_keeps_the_notes_as_provenance(ws):  # noqa: F811
    g = _group(ws, "Véhicule", "Camion", "Utilitaire")
    r = ws.post(f"/board/groups/{g['id']}/to-term", {"definition": "Engin du parc suivi en maintenance"}).json()
    t = r["term"]
    assert t["term"] == "Véhicule" and t["status"] == "defined" and t["origin"]["session_id"] == ws.sid and t["origin"]["author"] == "Lina"
    assert [(x["kind"], x["text"]) for x in t["sources"]] == [("group", "Véhicule"), ("note", "Camion"), ("note", "Utilitaire")]
    assert all(x["author"] == "Lina" for x in t["sources"] if x["kind"] == "note")
    b = ws.get(f"/board?session_id={ws.sid}").json()
    assert b["groups"][0]["result"]["id"] == t["id"] and all(n["result"]["id"] == t["id"] for n in b["notes"])
    assert ws.post(f"/board/groups/{g['id']}/to-term", {}, ok=False).json()["code"] == "already_handed_over"
    # un autre groupe peut rejoindre un terme existant
    g2 = _group(ws, "Engin", "Poids lourd")
    t2 = ws.post(f"/board/groups/{g2['id']}/to-term", {"term_id": t["id"]}).json()["term"]
    assert t2["id"] == t["id"] and [x["text"] for x in t2["sources"]][-2:] == ["Engin", "Poids lourd"]
    # nom déjà au glossaire : refus clair
    g3 = _group(ws, "véhicule", "Bus")
    assert ws.post(f"/board/groups/{g3['id']}/to-term", {}, ok=False).json()["code"] == "duplicate_term"


def test_link_to_relation_candidate_then_apply_ops(ws):  # noqa: F811
    ga, gz = _group(ws, "Véhicule", "Camion"), _group(ws, "Atelier", "Garage central")
    ln = ws.post("/board/links", {"session_id": ws.sid, "source": ga["id"], "target": gz["id"], "label": ""}).json()
    assert ws.post(f"/board/links/{ln['id']}/to-relation", {}, ok=False).json()["code"] == "link_ends_not_terms"
    ta = ws.post(f"/board/groups/{ga['id']}/to-term", {}).json()["term"]
    tz = ws.post(f"/board/groups/{gz['id']}/to-term", {}).json()["term"]
    assert ws.post(f"/board/links/{ln['id']}/to-relation", {}, ok=False).json()["code"] == "link_needs_label"   # flèche sans verbe
    ws.put(f"/board/links/{ln['id']}", {"label": "est réparé dans"})
    # extrémités pas encore promues en classes : la promotion est refusée, rien n'est écrit dans l'ontologie
    before = store.get(ws.pid).onto.model_dump()
    r = ws.post(f"/board/links/{ln['id']}/to-relation", {"promote": True}, ok=False)
    assert r.json()["code"] == "candidate_ends_not_classes"
    assert store.get(ws.pid).onto.model_dump() == before
    cand = next(t for t in ws.get().json()["glossary"] if t["term"] == "est réparé dans")
    assert cand["candidate"] == {"kind": "relation", "domain_term": ta["id"], "range_term": tz["id"]}
    assert cand["sources"][0]["kind"] == "link"
    for t in (ta, tz):
        assert ws.post(f"/glossary/{t['id']}/promote", {"kind": "class"}, ok=False).status_code == 200
    r = ws.post(f"/glossary/{cand['id']}/promote-candidate", {}).json()
    assert r["term"]["promoted"]["kind"] == "relation" and r["can_undo"]
    p = store.get(ws.pid)
    op = p.onto.object_properties[r["iri"]]
    assert op.domain == [next(t for t in p.workshop.glossary if t.id == ta["id"]).promoted.iri]
    src = [a.value for a in entity(p.onto, r["iri"]).annotations if a.property == practices.DCT + "source"]
    assert len(src) == 1 and "est réparé dans" in src[0]
    # annuler retire la propriété : l'état de promotion le reflète
    assert ws.c.post(f"/api/projects/{ws.pid}/ops/undo").status_code == 200
    assert next(t for t in ws.get().json()["glossary"] if t["id"] == cand["id"])["promotion_state"] == "undone"


def test_link_to_relation_with_promote_in_one_step(ws):  # noqa: F811
    ga, gz = _group(ws, "Véhicule", "Camion"), _group(ws, "Pièce", "Filtre")
    for g in (ga, gz):
        t = ws.post(f"/board/groups/{g['id']}/to-term", {}).json()["term"]
        ws.post(f"/glossary/{t['id']}/promote", {"kind": "class"})
    ln = ws.post("/board/links", {"session_id": ws.sid, "source": ga["id"], "target": gz["id"], "label": "contient"}).json()
    r = ws.post(f"/board/links/{ln['id']}/to-relation", {"promote": True}).json()
    assert r["promotion"]["iri"].endswith("contient") and r["term"]["promoted"]["kind"] == "relation"
    assert ws.post(f"/board/links/{ln['id']}/to-relation", {}, ok=False).json()["code"] == "already_handed_over"


def test_note_to_item_by_nature(ws):  # noqa: F811
    g = _group(ws, "Véhicule", "Camion")
    t = ws.post(f"/board/groups/{g['id']}/to-term", {}).json()["term"]
    q = note(ws, "Quels véhicules sont immobilisés ?", "question").json()
    i = note(ws, "Les ordres arrivent par courriel", "irritant").json()
    r = note(ws, "Un véhicule immobilisé n'est pas planifié", "rule").json()
    ws.put(f"/board/notes/{r['id']}", {"group_id": g["id"]})
    e = note(ws, "Panne déclarée", "event").json()
    out = {n["id"]: ws.post(f"/board/notes/{n['id']}/to-item", {}).json() for n in (q, i, r, e)}
    assert [out[n["id"]]["kind"] for n in (q, i, r, e)] == ["question", "open_point", "rule", "term"]
    assert out[r["id"]]["item"]["about"] == {"kind": "term", "id": t["id"]}
    assert out[q["id"]]["item"]["sources"][0] == {"kind": "note", "id": q["id"], "text": q["text"], "author": "", "accepted_by": None}
    w = ws.get().json()
    assert any(x["text"] == q["text"] for x in w["questions"]) and any(x["text"] == i["text"] for x in w["open_points"])
    assert ws.post(f"/board/notes/{q['id']}/to-item", {}, ok=False).json()["code"] == "already_handed_over"
    # question → point ouvert, au choix du scribe
    q2 = note(ws, "Qui valide un devis ?", "question").json()
    assert ws.post(f"/board/notes/{q2['id']}/to-item", {"as": "open_point"}).json()["kind"] == "open_point"
    # supprimé ensuite : la transformation peut être refaite
    qid = out[q["id"]]["item"]["id"]
    ws.delete(f"/questions/{qid}")
    assert ws.post(f"/board/notes/{q['id']}/to-item", {}, ok=False).status_code == 200


def test_krakie_note_provenance_names_the_scribe(ws):  # noqa: F811
    p = store.get(ws.pid)
    k = board.add_note(ws.pid, p.workshop, {"session_id": ws.sid, "text": "Qui déclare une panne ?", "nature": "question"}, krakie=True)
    assert ws.post(f"/board/notes/{k.id}/to-item", {}, ok=False).json()["code"] == "note_not_on_wall"   # pas depuis le bac
    ws.post(f"/board/notes/{k.id}/accept", {})
    item = ws.post(f"/board/notes/{k.id}/to-item", {}).json()["item"]
    assert item["origin"]["author"] == "Krakie (accepté par local)"
    assert item["sources"][0]["author"] == "Krakie" and item["sources"][0]["accepted_by"] == "local"


def test_reader_cannot_hand_over(ws):  # noqa: F811
    g = _group(ws, "Véhicule", "Camion")
    r = ws.c.post(ws.url(f"/board/groups/{g['id']}/to-term"), json={})   # sans jeton de scribe
    assert r.status_code == 409 and r.json()["code"] == "scribe_busy"
