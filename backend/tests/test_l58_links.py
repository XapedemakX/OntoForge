"""L58 : liens nommés entre cartes du tableau (post-it ↔ post-it, post-it ↔ groupe, groupe ↔ groupe ; CONTRACTS.md §22).

Type d'extrémité, migration des liens anciens (groupes), nom de 80 caractères au plus, sens et inversion, doublon exact,
lien vers soi-même, limites par séance, effacement en cascade, événements, droits (lecteur comme pour ses post-it), passage
au modèle par le scribe seulement, signal « flèche sans verbe », validation au chargement (fichier, `.krk`).
Exemples neutres (automaint).
"""
from __future__ import annotations

import json

from ontoforge.workshop import board

from tests.test_l56_workshop import Scribe
from tests.test_l58_board import _login, auth_app, local, note, ws  # noqa: F401  (fixtures)


def link(s, source, target, label="", ok=False):
    return s.post("/board/links", {"session_id": s.sid, "source": source, "target": target, "label": label}, ok=ok)


def N(i):
    return {"kind": "note", "id": i}


def G(i):
    return {"kind": "group", "id": i}


def events(s, last):
    return [(e["type"], e["data"]) for e in s.get(f"/events?poll=1&after={last}").json()["events"]]


def test_all_end_kinds_and_fields(ws):  # noqa: F811
    a, b = note(ws, "Véhicule").json()["id"], note(ws, "Atelier").json()["id"]
    g = ws.post("/board/groups", {"session_id": ws.sid, "name": "Pièce"}).json()["id"]
    h = ws.post("/board/groups", {"session_id": ws.sid, "name": "Fournisseur"}).json()["id"]
    last = ws.get().json()["last_event_id"]
    r = link(ws, N(a), N(b), "est réparé dans")
    assert r.status_code == 201, r.text
    x = r.json()
    assert (x["source"], x["source_kind"], x["target"], x["target_kind"], x["label"]) == (a, "note", b, "note", "est réparé dans")
    assert x["created_by"] == "local" and x["result"] is None
    assert link(ws, N(a), G(g), "contient").json()["target_kind"] == "group"
    assert link(ws, G(g), G(h), "est livrée par").json()["source_kind"] == "group"
    assert link(ws, g, h, "vient de").json()["source_kind"] == "group"   # compatibilité : chaîne = groupe
    assert events(ws, last)[0] == ("link.added", {"id": x["id"], "source": a, "source_kind": "note", "target": b,
                                                  "target_kind": "note", "label": "est réparé dans"})
    v = ws.get(f"/board?session_id={ws.sid}").json()
    assert len(v["links"]) == 4
    proj = ws.get(f"/sessions/{ws.sid}/projection").json()["board"]["links"]
    assert proj[0] == {"id": x["id"], "source": a, "source_kind": "note", "target": b, "target_kind": "note", "label": "est réparé dans"}


def test_input_checks(ws):  # noqa: F811
    a, b = note(ws, "Véhicule").json()["id"], note(ws, "Atelier").json()["id"]
    g = ws.post("/board/groups", {"session_id": ws.sid, "name": "Pièce"}).json()["id"]
    assert link(ws, N(a), N(a)).json()["code"] == "link_self"
    assert link(ws, G(g), G(g)).json()["code"] == "link_same_group"
    assert link(ws, N(a), N(b), "x" * 81).json()["code"] == "too_long"
    assert link(ws, N(a), N(b), "x" * 80).status_code == 201
    assert link(ws, N(a), N(b), "a‮b").json()["code"] == "bad_chars"
    assert link(ws, {"kind": "term", "id": a}, N(b)).json()["code"] == "bad_value"
    assert link(ws, {"kind": "note", "id": a, "x": 1}, N(b)).json()["code"] == "unknown_field"
    assert link(ws, N("n-00000000"), N(b)).status_code == 404
    assert ws.post("/board/links", {"session_id": ws.sid, "source": N(a), "target": N(b), "created_by": "krakie"},
                   ok=False).json()["code"] == "unknown_field"
    # doublon exact (même sens, même nom sans casse) ; l'autre sens ou un autre nom passent
    assert link(ws, N(a), N(b), "répare").status_code == 201
    assert link(ws, N(a), N(b), "RÉPARE").json()["code"] == "duplicate_link"
    assert link(ws, N(b), N(a), "répare").status_code == 201
    # post-it du bac de Krakie : pas au mur
    from ontoforge.projects import store
    k = board.add_note(ws.pid, store.get(ws.pid).workshop, {"session_id": ws.sid, "text": "Pièce ou article ?"}, krakie=True)
    assert link(ws, N(k.id), N(a)).json()["code"] == "note_not_on_wall"
    # autre séance
    s2 = ws.post("/sessions", {"title": "Autre"}).json()["id"]
    c = ws.post("/board/notes", {"session_id": s2, "text": "Client"}).json()["id"]
    assert link(ws, N(a), N(c)).json()["code"] == "board_other_session"


def test_rename_reverse_and_duplicates(ws):  # noqa: F811
    a, b = note(ws, "Véhicule").json()["id"], note(ws, "Atelier").json()["id"]
    x = link(ws, N(a), N(b), "va dans").json()
    y = link(ws, N(b), N(a), "accueille").json()
    r = ws.put(f"/board/links/{x['id']}", {"reverse": True}).json()
    assert (r["source"], r["target"]) == (b, a) and r["label"] == "va dans"
    assert ws.put(f"/board/links/{x['id']}", {"label": "accueille"}).json()["code"] == "duplicate_link"   # même sens que y
    assert ws.put(f"/board/links/{y['id']}", {"reverse": False}).json()["code"] == "bad_value"
    assert ws.put(f"/board/links/{y['id']}", {"label": ""}).json()["label"] == ""


def test_cascade_on_card_removal(ws):  # noqa: F811
    a, b, c = (note(ws, t).json()["id"] for t in ("Véhicule", "Atelier", "Pièce"))
    g = ws.post("/board/groups", {"session_id": ws.sid, "name": "Stock", "note_ids": [c]}).json()["id"]
    l1 = link(ws, N(a), N(b), "va dans").json()["id"]
    l2 = link(ws, N(a), G(g), "consomme").json()["id"]
    l3 = link(ws, N(b), N(c), "commande").json()["id"]   # post-it regroupé : garde ses liens
    last = ws.get().json()["last_event_id"]
    ws.delete(f"/board/notes/{a}")
    assert events(ws, last) == [("note.deleted", {"id": a}), ("link.deleted", {"id": l1, "cascade": True}),
                                ("link.deleted", {"id": l2, "cascade": True})]
    assert [x.id for x in board.load(ws.pid).links] == [l3]
    ws.delete(f"/board/groups/{g}")
    assert [x.id for x in board.load(ws.pid).links] == [l3]   # le post-it dégroupé reste relié
    ws.delete(f"/board/notes/{c}")
    assert board.load(ws.pid).links == []


def test_limits_per_session(ws, monkeypatch):  # noqa: F811
    monkeypatch.setitem(board.LIMITS, "links_per_session", 2)
    a, b, c = (note(ws, t).json()["id"] for t in ("Véhicule", "Atelier", "Pièce"))
    link(ws, N(a), N(b), ok=True)
    link(ws, N(b), N(c), ok=True)
    assert link(ws, N(a), N(c)).json()["code"] == "board_limit"


def test_arrow_without_verb_signal_and_handover(ws):  # noqa: F811
    a, b = note(ws, "Véhicule").json()["id"], note(ws, "Atelier").json()["id"]
    x = link(ws, N(a), N(b)).json()
    codes = [f["code"] for f in ws.post("/krakie/opinion", {"session_id": ws.sid, "propose": False}).json()["findings"]]
    assert "arrow_without_verb" in codes
    ws.put(f"/board/links/{x['id']}", {"label": "est réparé dans"})
    # post-it pas encore termes : le lien reste au mur et dit quoi promouvoir d'abord
    r = ws.post(f"/board/links/{x['id']}/to-relation", {}, ok=False)
    assert r.status_code == 409 and r.json()["code"] == "link_ends_not_terms"
    assert r.json()["pending"] == [{"kind": "note", "id": a, "text": "Véhicule"}, {"kind": "note", "id": b, "text": "Atelier"}]
    assert "Véhicule" in r.json()["detail"]
    ws.post(f"/board/notes/{a}/to-item", {"as": "term"})
    r = ws.post(f"/board/links/{x['id']}/to-relation", {}, ok=False).json()
    assert r["pending"] == [{"kind": "note", "id": b, "text": "Atelier"}]
    ws.post(f"/board/notes/{b}/to-item", {"as": "term"})
    out = ws.post(f"/board/links/{x['id']}/to-relation", {}).json()
    terms = {t["term"]: t["id"] for t in ws.get().json()["glossary"]}
    assert out["term"]["candidate"] == {"kind": "relation", "domain_term": terms["Véhicule"], "range_term": terms["Atelier"]}
    assert out["link"]["result"]["kind"] == "term"
    # sans nom : signal « flèche sans verbe »
    y = link(ws, N(b), N(a)).json()
    assert ws.post(f"/board/links/{y['id']}/to-relation", {}, ok=False).json()["code"] == "link_needs_label"
    # le modèle n'a pas bougé (promotion seulement sur demande, par apply_ops)
    assert out["promotion"] is None


def test_note_and_group_ends_handover(ws):  # noqa: F811
    a = note(ws, "Véhicule").json()["id"]
    g = ws.post("/board/groups", {"session_id": ws.sid, "name": "Atelier"}).json()["id"]
    x = link(ws, N(a), G(g), "est réparé dans").json()
    ws.post(f"/board/groups/{g}/to-term", {})
    assert ws.post(f"/board/links/{x['id']}/to-relation", {}, ok=False).json()["pending"] == [{"kind": "note", "id": a, "text": "Véhicule"}]
    ws.post(f"/board/notes/{a}/to-item", {"as": "term"})
    assert ws.post(f"/board/links/{x['id']}/to-relation", {}).json()["term"]["candidate"]["kind"] == "relation"


def test_legacy_links_load_as_groups_and_unsound_links_dropped(ws):  # noqa: F811
    from ontoforge.projects import store
    g1 = ws.post("/board/groups", {"session_id": ws.sid, "name": "Véhicule"}).json()["id"]
    g2 = ws.post("/board/groups", {"session_id": ws.sid, "name": "Atelier"}).json()["id"]
    raw = json.loads(store.read_file(ws.pid, board.FILE))
    raw["links"] = [{"id": "l-old", "session_id": ws.sid, "source": g1, "target": g2, "label": "x" * 120,
                     "created_at": "2026-12-01T00:00:00+00:00", "updated_at": "2026-12-01T00:00:00+00:00"},
                    {"id": "l-dangling", "session_id": ws.sid, "source": g1, "target": "g-gone", "label": "",
                     "created_at": "2026-12-01T00:00:00+00:00", "updated_at": "2026-12-01T00:00:00+00:00"},
                    {"id": "l-self", "session_id": ws.sid, "source": g1, "target": g1, "source_kind": "group", "target_kind": "group",
                     "label": "", "created_at": "2026-12-01T00:00:00+00:00", "updated_at": "2026-12-01T00:00:00+00:00"}]
    store.write_file(ws.pid, board.FILE, json.dumps(raw))
    b = board.load(ws.pid)
    assert [(x.id, x.source_kind, x.target_kind, len(x.label)) for x in b.links] == [("l-old", "group", "group", 120)]
    assert b.groups and len(b.groups) == 2   # le reste du tableau est intact
    # aller-retour (export .krk : model_dump_json puis model_validate_json) sans perte
    again = board.Board.model_validate_json(b.model_dump_json())
    assert again == b
    # un type d'extrémité inconnu est refusé (import .krk : krk_invalid)
    import pytest
    from pydantic import ValidationError
    bad = json.loads(b.model_dump_json())
    bad["links"][0]["source_kind"] = "term"
    with pytest.raises(ValidationError):
        board.Board.model_validate(bad)
    assert board.link_problems(board.Board.model_construct(notes=[], groups=[], links=[board.Link.model_construct(
        id="l", session_id="s", source="n-1", target="n-2", source_kind="note", target_kind="note")], dots=[])) == {"l": "dangling"}


def test_reader_draws_links_like_notes(auth_app):  # noqa: F811
    from ontoforge.auth import limiter
    limiter.reset()
    (ca, ha), (cb, hb), (cd, hd) = (_login(auth_app, u) for u in ("alice", "bob", "dave"))
    pid = ca.post("/api/projects", json={"name": "Garage liens"}, headers=ha).json()["id"]
    assert ca.post(f"/api/projects/{pid}/access/members", json={"login": "bob", "role": "reader"}, headers=ha).status_code == 200
    alice, bob, dave = Scribe(ca, pid, ha), Scribe(cb, pid, hb), Scribe(cd, pid, hd)
    alice.take()
    sid = alice.post("/sessions", {"title": "Atelier"}).json()["id"]
    a = bob.post("/board/notes", {"session_id": sid, "text": "Pièce"}).json()["id"]
    b = alice.post("/board/notes", {"session_id": sid, "text": "Fournisseur"}).json()["id"]
    r = bob.post("/board/links", {"session_id": sid, "source": N(a), "target": N(b), "label": "vient de"}, ok=False)
    assert r.status_code == 201 and r.json()["created_by"] == "bob"
    lid = r.json()["id"]
    assert bob.put(f"/board/links/{lid}", {"label": "est livrée par"}).status_code == 200      # le sien
    mine = alice.post("/board/links", {"session_id": sid, "source": N(b), "target": N(a), "label": "livre"}).json()["id"]
    assert bob.put(f"/board/links/{mine}", {"label": "x"}).status_code == 403                  # pas celui des autres
    assert bob.delete(f"/board/links/{mine}").status_code == 403
    assert bob.post(f"/board/links/{lid}/to-relation", {}, ok=False).status_code == 403        # passage au modèle : scribe
    assert dave.post("/board/links", {"session_id": sid, "source": N(a), "target": N(b)}, ok=False).status_code == 404
    assert alice.delete(f"/board/links/{lid}").status_code == 200                              # le scribe modère
