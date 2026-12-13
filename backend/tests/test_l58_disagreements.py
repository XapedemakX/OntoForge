"""L58 (revue scout B1, M4, M5) : désaccords signalés enregistrés sur le serveur (CONTRACTS.md §22.1).

Création (deux mots ou un seul), auteur posé par le serveur, contrôles et limites, doublon ouvert, mise à jour, issue,
rattachement à la route de résolution existante, cascade quand un terme disparaît (fusion comprise), droits (scribe en
écriture, tout membre en lecture), événements, « Demander au groupe » à deux mots, responsable non imposé, compte rendu.
Exemples neutres (automaint).
"""
from __future__ import annotations

from ontoforge.workshop import disagreements as dz

from tests.test_l58_board import local, ws  # noqa: F401  (fixtures)


def two_terms(s):
    a = s.post("/glossary", {"term": "Véhicule", "definition": "Engin du parc"}).json()
    b = s.post("/glossary", {"term": "Engin", "definition": "Machine roulante"}).json()
    return a, b


def report(s, **kw):
    return s.post("/disagreements", {"session_id": s.sid, **kw}, ok=False)


def events(s, last):
    # L60 : « markers.changed » (marqueurs ≠) suit chaque changement ; vérifié dans tests/test_l60_workshop.py
    return [(e["type"], e["data"]) for e in s.get(f"/events?poll=1&after={last}").json()["events"] if e["type"] != "markers.changed"]


def test_report_both_kinds_and_read(ws):  # noqa: F811
    a, b = two_terms(ws)
    last = ws.get().json()["last_event_id"]
    r = report(ws, kind="two_words", term_id=a["id"], other_term_id=b["id"], reason="Lina dit engin, Marc dit véhicule", said_by="Lina")
    assert r.status_code == 201, r.text
    d = r.json()
    assert (d["kind"], d["term_text"], d["other_term_text"], d["status"], d["outcome"], d["created_by"]) == \
        ("two_words", "Véhicule", "Engin", "open", None, "local")
    assert d["said_by"] == "Lina" and d["definition"] == ""
    s = report(ws, kind="same_word", term_id=a["id"], definition="Tout engin, même loué").json()
    assert s["other_term_id"] is None and s["definition"] == "Tout engin, même loué"
    assert [x["id"] for x in ws.get().json()["disagreements"]] == [d["id"], s["id"]]
    assert [x["id"] for x in ws.get("/disagreements").json()["disagreements"]] == [d["id"], s["id"]]
    ev = events(ws, last)
    assert ev[0] == ("disagreement.added", {"id": d["id"], "session_id": ws.sid, "kind": "two_words", "term_id": a["id"],
                                            "other_term_id": b["id"], "status": "open", "outcome": None})   # ni motif ni prénom


def test_input_checks_and_limits(ws, monkeypatch):  # noqa: F811
    a, b = two_terms(ws)
    assert report(ws, kind="two_words", term_id=a["id"]).json()["code"] == "bad_value"
    assert report(ws, kind="two_words", term_id=a["id"], other_term_id=a["id"]).json()["code"] == "bad_value"
    assert report(ws, kind="same_word", term_id=a["id"], other_term_id=b["id"], definition="x").json()["code"] == "bad_value"
    assert report(ws, kind="same_word", term_id=a["id"]).json()["code"] == "required"
    assert report(ws, kind="opinion", term_id=a["id"]).json()["code"] == "bad_value"
    assert report(ws, kind="same_word", term_id="t-00000000", definition="x").status_code == 404
    assert report(ws, kind="same_word", term_id=a["id"], definition="x", reason="r" * 201).json()["code"] == "too_long"
    assert report(ws, kind="same_word", term_id=a["id"], definition="a‮b").json()["code"] == "bad_chars"
    assert report(ws, kind="same_word", term_id=a["id"], definition="x", said_by="Krakie").json()["code"] == "bad_first_name"
    assert report(ws, kind="same_word", term_id=a["id"], definition="x", created_by="bob").json()["code"] == "unknown_field"
    assert report(ws, kind="same_word", term_id=a["id"], definition="x", status="resolved").json()["code"] == "unknown_field"
    d = report(ws, kind="two_words", term_id=a["id"], other_term_id=b["id"]).json()
    r = report(ws, kind="two_words", term_id=b["id"], other_term_id=a["id"])   # même paire dans l'autre ordre
    assert r.status_code == 409 and r.json()["code"] == "duplicate_disagreement" and r.json()["id"] == d["id"]
    monkeypatch.setattr(dz, "MAX", 1)
    assert report(ws, kind="same_word", term_id=a["id"], definition="x").json()["code"] == "limit_reached"


def test_update_resolve_reopen_delete(ws):  # noqa: F811
    a, b = two_terms(ws)
    d = report(ws, kind="two_words", term_id=a["id"], other_term_id=b["id"]).json()
    u = ws.put(f"/disagreements/{d['id']}", {"reason": "à trancher", "said_by": "Marc"}).json()
    assert (u["reason"], u["said_by"]) == ("à trancher", "Marc")
    assert ws.put(f"/disagreements/{d['id']}", {"status": "resolved"}).json()["code"] == "bad_value"
    assert ws.put(f"/disagreements/{d['id']}", {"outcome": "merge"}).json()["code"] == "required"
    assert ws.put(f"/disagreements/{d['id']}", {"term_id": b["id"]}).json()["code"] == "unknown_field"
    r = ws.put(f"/disagreements/{d['id']}", {"status": "resolved", "outcome": "keep_both"}).json()
    assert r["status"] == "resolved" and r["outcome"] == "keep_both" and r["resolved_by"] == "local" and r["resolved_at"]
    assert report(ws, kind="two_words", term_id=a["id"], other_term_id=b["id"]).status_code == 201   # le premier est tranché
    assert ws.put(f"/disagreements/{d['id']}", {"status": "open"}).json()["code"] == "duplicate_disagreement"
    last = ws.get().json()["last_event_id"]
    assert ws.delete(f"/disagreements/{d['id']}").json()["deleted"] == d["id"]   # L63 : + markers
    assert events(ws, last) == [("disagreement.deleted", {"id": d["id"]})]
    assert ws.delete(f"/disagreements/{d['id']}").status_code == 404


def test_resolution_route_settles_the_report(ws):  # noqa: F811
    a, b = two_terms(ws)
    d = report(ws, kind="two_words", term_id=a["id"], other_term_id=b["id"]).json()
    s = report(ws, kind="same_word", term_id=a["id"], definition="Tout engin, même loué").json()
    bad = ws.post(f"/glossary/{a['id']}/disagreement", {"kind": "same_word", "outcome": "open_point", "disagreement_id": d["id"]}, ok=False)
    assert bad.json()["code"] == "disagreement_mismatch"
    r = ws.post(f"/glossary/{a['id']}/disagreement", {"kind": "same_word", "outcome": "open_point", "disagreement_id": s["id"],
                                                     "definition": "Tout engin, même loué", "session_id": ws.sid}).json()
    assert r["disagreement"]["status"] == "resolved" and r["disagreement"]["outcome"] == "open_point"
    assert r["disagreement"]["open_point_id"] == r["open_point"]["id"]
    assert r["open_point"]["owner"] == ""   # M5 : aucun responsable imposé par le serveur
    # deux mots fondus : le désaccord tranché reste, avec ses libellés
    last = ws.get().json()["last_event_id"]
    r = ws.post(f"/glossary/{a['id']}/disagreement", {"kind": "two_words", "other_term_id": b["id"], "outcome": "merge",
                                                     "disagreement_id": d["id"]}).json()
    assert r["deleted"] == b["id"] and r["disagreement"]["status"] == "resolved"
    kept = next(x for x in ws.get().json()["disagreements"] if x["id"] == d["id"])
    assert kept["term_id"] == a["id"] and kept["other_term_id"] is None and kept["other_term_text"] == "Engin"
    assert any(t == "disagreement.updated" and e["id"] == d["id"] and e["status"] == "resolved" for t, e in events(ws, last))


def test_cascade_when_a_term_disappears(ws):  # noqa: F811
    a, b = two_terms(ws)
    c = ws.post("/glossary", {"term": "Camion"}).json()
    open_ = report(ws, kind="two_words", term_id=a["id"], other_term_id=b["id"]).json()
    other = report(ws, kind="two_words", term_id=b["id"], other_term_id=c["id"]).json()
    done = report(ws, kind="same_word", term_id=b["id"], definition="Machine de chantier").json()
    ws.put(f"/disagreements/{done['id']}", {"status": "resolved", "outcome": "keep_both"})
    last = ws.get().json()["last_event_id"]
    assert ws.delete(f"/glossary/{b['id']}").status_code == 200
    left = {x["id"]: x for x in ws.get().json()["disagreements"]}
    assert set(left) == {done["id"]} and left[done["id"]]["term_id"] is None and left[done["id"]]["term_text"] == "Engin"
    ev = events(ws, last)
    assert ("disagreement.deleted", {"id": open_["id"], "cascade": True}) in ev and ("disagreement.deleted", {"id": other["id"], "cascade": True}) in ev
    # fusion par une autre paire : un désaccord ouvert qui ne relierait plus qu'un mot à lui-même part
    d1 = report(ws, kind="two_words", term_id=a["id"], other_term_id=c["id"]).json()
    e = ws.post("/glossary", {"term": "Poids lourd"}).json()
    d2 = report(ws, kind="two_words", term_id=c["id"], other_term_id=e["id"]).json()
    ws.post(f"/glossary/{a['id']}/disagreement", {"kind": "two_words", "other_term_id": c["id"], "outcome": "merge", "disagreement_id": d1["id"]})
    left = {x["id"]: x for x in ws.get().json()["disagreements"]}
    assert left[d2["id"]]["term_id"] == a["id"] and left[d2["id"]]["other_term_id"] == e["id"]   # redirigé vers le mot gardé


def test_rights(ws):  # noqa: F811
    a, b = two_terms(ws)
    assert ws.c.post(ws.url("/disagreements"), json={"session_id": ws.sid, "kind": "same_word", "term_id": a["id"],
                                                     "definition": "x"}).status_code == 409   # sans la main
    from ontoforge.collab.routes import ROUTES, P
    assert ROUTES[("GET", P + "/workshop/disagreements")][0] == "read"
    for m in ("POST",):
        assert ROUTES[(m, P + "/workshop/disagreements")][0] == "write"
    for m in ("PUT", "DELETE"):
        assert ROUTES[(m, P + "/workshop/disagreements/{item_id}")][0] == "write"


def test_ask_the_group_shows_both_words(ws):  # noqa: F811
    a, b = two_terms(ws)
    s = ws.put(f"/sessions/{ws.sid}", {"focus": {"kind": "term", "id": a["id"], "other_id": b["id"]}}).json()
    assert s["focus"] == {"kind": "term", "id": a["id"], "other_id": b["id"]}
    f = ws.get(f"/sessions/{ws.sid}/projection").json()["focus"]
    assert f["text"] == "Véhicule / Engin" and f["terms"] == [{"id": a["id"], "term": "Véhicule", "definition": "Engin du parc"},
                                                             {"id": b["id"], "term": "Engin", "definition": "Machine roulante"}]
    d = report(ws, kind="same_word", term_id=a["id"], definition="Tout engin, même loué").json()
    ws.put(f"/sessions/{ws.sid}", {"focus": {"kind": "disagreement", "id": d["id"]}})
    f = ws.get(f"/sessions/{ws.sid}/projection").json()["focus"]
    assert f["kind"] == "disagreement" and f["disagreement_kind"] == "same_word" and f["other_definition"] == "Tout engin, même loué"
    assert f["terms"] == [{"id": a["id"], "term": "Véhicule", "definition": "Engin du parc"}]
    assert ws.put(f"/sessions/{ws.sid}", {"focus": {"kind": "term", "id": a["id"], "other_id": a["id"]}}).json()["code"] == "focus_not_found"
    assert ws.put(f"/sessions/{ws.sid}", {"focus": {"kind": "rule", "id": "x", "other_id": b["id"]}}).json()["code"] == "focus_not_found"
    ws.delete(f"/disagreements/{d['id']}")
    assert ws.get().json()["sessions"][0]["focus"] is None   # le désaccord projeté disparaît avec lui
    ws.put(f"/sessions/{ws.sid}", {"focus": {"kind": "term", "id": a["id"], "other_id": b["id"]}})
    ws.delete(f"/glossary/{b['id']}")
    assert ws.get().json()["sessions"][0]["focus"] == {"kind": "term", "id": a["id"], "other_id": None}


def test_session_report_section(ws):  # noqa: F811
    from tests.test_l59_exports import _get, docx_text
    a, b = two_terms(ws)
    report(ws, kind="two_words", term_id=a["id"], other_term_id=b["id"], reason="Deux services, deux mots")
    s = report(ws, kind="same_word", term_id=a["id"], definition="Tout engin, même loué").json()
    ws.put(f"/disagreements/{s['id']}", {"status": "resolved", "outcome": "merge"})
    r = _get(ws, f"/sessions/{ws.sid}/report", format="docx")
    assert r.status_code == 200, r.text
    t = docx_text(r.content)
    for expect in ("9. Désaccords et issues", "« Véhicule » / « Engin »", "deux mots, une chose", "Deux services, deux mots", "ouvert",
                   "même mot, deux définitions", "Tout engin, même loué", "un seul sens"):
        assert expect in t, expect
