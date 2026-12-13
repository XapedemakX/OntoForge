"""L57 : ajouts de l'API d'atelier pour les écrans (D-L57-01, CONTRACTS.md §21).

- prénoms des votants sur le poste du scribe (``votes[…].names``), totaux seuls sur la vue projetée et dans les événements ;
- propositions en attente sur la vue projetée (texte seul, sans auteur) ;
- carte des choses et des liens nés de l'atelier sur la vue projetée (vocabulaire métier, aucune IRI) ;
- votes et propositions du compte dans la file (``mine_votes``, ``my_proposals``), pour le bouton +1 à bascule et le suivi.
"""
from __future__ import annotations

import json

from ontoforge.workshop import events as bus

from test_l56_workshop import AM, Scribe, _new, local  # noqa: F401  (fixture réutilisée)


def _setup(local):
    s = Scribe(local, _new(local, "automaint"))
    assert s.take().status_code == 200
    # L63 (D-L63-01) : vue élargie (comportement L62) : les termes saisis ici n'ont pas de séance d'origine
    sid = s.post("/sessions", {"title": "Ordres de réparation", "strict_scope": False}).json()["id"]
    return s, sid


def _contains_iri(obj) -> bool:
    return "http://" in json.dumps(obj) or "https://" in json.dumps(obj)


def test_voter_names_for_scribe_totals_only_on_projection(local):
    s, sid = _setup(local)
    t = s.post("/glossary", {"term": "Ordre de réparation"}).json()
    last = s.get().json()["last_event_id"]
    s.post("/inbox", {"kind": "vote", "target": {"kind": "term", "id": t["id"]}, "name": "Léa", "session_id": sid})
    s.post("/inbox", {"kind": "reaction", "reaction": "unclear", "target": {"kind": "term", "id": t["id"]}, "name": "Léa"})
    w = s.get().json()
    assert w["votes"][t["id"]]["names"] == {"votes": ["Léa (local)"], "agree": [], "disagree": [], "unclear": ["Léa (local)"], "important": []}
    proj = s.get(f"/sessions/{sid}/projection").json()
    assert proj["glossary"][0]["votes"] == 1
    assert "Léa" not in json.dumps(proj)
    # les événements de vote ne portent que les totaux
    evs = [e for e in bus.poll(s.pid, last)["events"] if e["type"] == "votes.changed"]
    assert evs and all("names" not in (e["data"].get("tally") or {}) for e in evs)


def test_projection_pending_proposals_without_author(local):
    s, sid = _setup(local)
    s.post("/inbox", {"kind": "term", "text": "Bon de travaux", "detail": "ce qu'on imprime", "name": "Karim", "session_id": sid})
    proj = s.get(f"/sessions/{sid}/projection").json()
    assert [(x["kind"], x["text"]) for x in proj["pending"]] == [("term", "Bon de travaux")]
    assert set(proj["pending"][0]) == {"id", "kind", "text"}
    assert "Karim" not in json.dumps(proj["pending"])


def test_projection_focus_carries_totals(local):
    s, sid = _setup(local)
    t = s.post("/glossary", {"term": "Véhicule"}).json()
    s.put(f"/sessions/{sid}", {"focus": {"kind": "term", "id": t["id"]}})
    s.post("/inbox", {"kind": "vote", "target": {"kind": "term", "id": t["id"]}, "name": "Léa"})
    f = s.get(f"/sessions/{sid}/projection").json()["focus"]
    assert f["text"] == "Véhicule" and f["votes"] == 1 and "reactions" not in f   # D-L57-04 : option éteinte par défaut


def test_concept_map_builds_from_promotions_without_iri(local):
    s, sid = _setup(local)
    # rien n'est promu : la carte est vide, même si l'ontologie automaint est pleine
    assert s.get(f"/sessions/{sid}/projection").json()["map"] == {"nodes": [], "edges": []}
    a = s.post("/glossary", {"term": "Ordre de travail", "status": "validated"}).json()
    b = s.post("/glossary", {"term": "Atelier mobile"}).json()
    assert s.post(f"/glossary/{a['id']}/promote", {"kind": "class"}).status_code == 200
    assert s.post(f"/glossary/{b['id']}/promote", {"kind": "class"}).status_code == 200
    r = s.post("/glossary", {"term": "est réalisé par", "status": "validated"}).json()
    ia, ib = AM + "OrdreDeTravail", AM + "AtelierMobile"
    res = s.post(f"/glossary/{r['id']}/promote", {"kind": "relation", "domain": ia, "range": ib})
    assert res.status_code == 200, res.text
    # un lien vers une classe existante d'automaint fait entrer cette classe sur la carte
    v = s.post("/glossary", {"term": "Véhicule"}).json()
    assert s.post(f"/glossary/{v['id']}/promote", {"kind": "link", "iri": AM + "Vehicle"}).status_code == 200
    s.put(f"/sessions/{sid}", {"focus": {"kind": "term", "id": a["id"]}})
    m = s.get(f"/sessions/{sid}/projection").json()["map"]
    labels = {n["label"]: n for n in m["nodes"]}
    assert {"Ordre de travail", "Atelier mobile", "Véhicule"} <= set(labels)
    assert labels["Ordre de travail"]["status"] == "validated" and labels["Ordre de travail"]["focus"] is True
    assert labels["Atelier mobile"]["status"] == "heard"
    e = [x for x in m["edges"] if x["label"] == "est réalisé par"]
    assert len(e) == 1 and e[0]["from"] == labels["Ordre de travail"]["id"] and e[0]["to"] == labels["Atelier mobile"]["id"]
    assert not _contains_iri(m)


def test_inbox_lists_my_votes_and_proposals(local):
    s, sid = _setup(local)
    t = s.post("/glossary", {"term": "Pièce"}).json()
    v = s.post("/inbox", {"kind": "vote", "target": {"kind": "term", "id": t["id"]}, "name": "Léa"}).json()
    p = s.post("/inbox", {"kind": "question", "text": "Qui a posé la pièce ?", "name": "Léa"}).json()
    s.post(f"/inbox/{p['id']}/reject", {"reason": "déjà posée"})
    box = s.get("/inbox").json()
    assert box["mine_votes"] == [{"id": v["id"], "kind": "vote", "target": {"kind": "term", "id": t["id"]}}]
    assert [(x["id"], x["status"], x["reason"]) for x in box["my_proposals"]] == [(p["id"], "rejected", "déjà posée")]
    # retrait du vote : le compteur redescend
    assert s.delete(f"/inbox/{v['id']}").status_code == 200
    assert s.get("/inbox").json()["mine_votes"] == []


# ---- correction it1 (revues secu et scout) --------------------------------------------------------------------------------

def test_voter_names_only_for_the_scribe(local):
    """SEC-L57-01 : les prénoms des votants ne sortent que pour l'onglet qui tient la saisie."""
    s, sid = _setup(local)
    t = s.post("/glossary", {"term": "Pièce"}).json()
    s.post("/inbox", {"kind": "vote", "target": {"kind": "term", "id": t["id"]}, "name": "Léa"})
    assert "names" in s.get().json()["votes"][t["id"]]
    assert "names" in s.get("/inbox").json()["tallies"][t["id"]]
    seat, s.seat = s.seat, None   # même compte, sans le siège : comme un lecteur ou un autre onglet
    assert "names" not in s.get().json()["votes"][t["id"]]
    assert "names" not in s.get("/inbox").json()["tallies"][t["id"]]
    assert s.get().json()["votes"][t["id"]]["votes"] == 1
    s.seat = seat


def test_vote_names_carry_the_calling_account(local):
    """SEC-L57-03 : un prénom saisi ne peut pas attribuer un vote à quelqu'un d'autre : le compte appelant figure toujours."""
    s, sid = _setup(local)
    t = s.post("/glossary", {"term": "Garage"}).json()
    s.post("/inbox", {"kind": "vote", "target": {"kind": "term", "id": t["id"]}, "name": "Sophie"})
    s.post("/inbox", {"kind": "reaction", "reaction": "agree", "target": {"kind": "term", "id": t["id"]}})
    n = s.get().json()["votes"][t["id"]]["names"]
    assert n["votes"] == ["Sophie (local)"] and n["agree"] == ["local"]


def test_krakie_first_name_reserved(local):
    """SEC-L57-03 : « Krakie » (toute casse) est refusé comme prénom de participant ou de contributeur."""
    s, sid = _setup(local)
    for name in ("Krakie", "KRAKIE", " krakie "):
        r = s.post("/inbox", {"kind": "term", "text": "Dossier", "name": name}, ok=False)
        assert r.status_code == 422 and r.json()["code"] == "bad_first_name"
    r = s.put(f"/sessions/{sid}", {"participants": [{"first_name": "Krakie", "role": "collègue"}]})
    assert r.status_code == 422 and r.json()["code"] == "bad_first_name"
    assert s.post("/inbox", {"kind": "term", "text": "Dossier", "name": "Karim"}).status_code == 201


def test_krakie_login_reserved():
    """SEC-L57-02 : l'identifiant « krakie » est réservé, dans le magasin de comptes comme dans la configuration."""
    import pytest
    from ontoforge.auth import accounts, config
    assert "krakie" in accounts.RESERVED
    with pytest.raises(config.AuthConfigError):
        config.parse_users("krakie:$argon2id$v=19$m=65536,t=3,p=4$x$y")


def test_concept_map_never_shows_a_quasi_iri(local):
    """SEC-L57-04 : une classe sans libellé dont l'IRI finit par « / » n'affiche pas « //hôte/… » mais un libellé de repli."""
    from ontoforge.core.onto_model import OntClass
    from ontoforge.projects import store
    from ontoforge.workshop import service
    s, sid = _setup(local)
    a = s.post("/glossary", {"term": "Ordre de travail"}).json()
    s.post(f"/glossary/{a['id']}/promote", {"kind": "class"})
    r = s.post("/glossary", {"term": "vise"}).json()
    p = store.get(s.pid)
    p.onto.classes["http://ex.org/"] = OntClass(iri="http://ex.org/", labels={}, comments={}, annotations=[], deprecated=False)
    store.save(p)
    s.post(f"/glossary/{r['id']}/promote", {"kind": "relation", "domain": AM + "OrdreDeTravail", "range": "http://ex.org/"})
    m = service.concept_map(store.get(s.pid))
    labels = [n["label"] for n in m["nodes"]]
    assert "élément sans libellé" in labels and not any("/" in x or ":" in x for x in labels)


def test_counter_example_and_rule_about(local):
    """Scout it1 : contre-exemple par terme (phase Exemples) ; règle liée à un terme ou à une question (phase Règles)."""
    s, sid = _setup(local)
    t = s.post("/glossary", {"term": "Ordre de travail", "example": "l'ordre 2026-114", "counter_example": "un devis non accepté"}).json()
    assert t["counter_example"] == "un devis non accepté"
    assert s.put(f"/glossary/{t['id']}", {"counter_example": ""}).json()["counter_example"] == ""
    q = s.post("/questions", {"text": "Qui a clôturé l'ordre ?"}).json()
    r = s.post("/rules", {"text": "Un ordre clôturé a au moins une pièce posée", "about": {"kind": "term", "id": t["id"]}}).json()
    assert r["about"] == {"kind": "term", "id": t["id"]}
    assert s.put(f"/rules/{r['id']}", {"about": {"kind": "question", "id": q["id"]}}).json()["about"]["kind"] == "question"
    bad = s.put(f"/rules/{r['id']}", {"about": {"kind": "term", "id": "t-inconnu"}})
    assert bad.status_code == 404
    assert s.put(f"/rules/{r['id']}", {"about": None}).json()["about"] is None


def test_reaction_totals_scribe_only_unless_session_option(local):
    """D-L57-04 : les totaux de réactions vont au scribe ; aux autres (et à l'écran projeté) seulement si le BA active l'option
    de la séance, éteinte par défaut. Les +1 restent visibles de tous ; les événements ne portent jamais les réactions."""
    s, sid = _setup(local)
    t = s.post("/glossary", {"term": "Devis"}).json()
    s.put(f"/sessions/{sid}", {"focus": {"kind": "term", "id": t["id"]}})
    last = s.get().json()["last_event_id"]
    s.post("/inbox", {"kind": "reaction", "reaction": "disagree", "target": {"kind": "term", "id": t["id"]}})
    s.post("/inbox", {"kind": "vote", "target": {"kind": "term", "id": t["id"]}})
    assert s.get().json()["sessions"][0]["show_reactions"] is False
    assert s.get().json()["votes"][t["id"]]["reactions"]["disagree"] == 1          # scribe
    seat, s.seat = s.seat, None                                                      # comme un participant
    assert "reactions" not in s.get().json()["votes"][t["id"]]
    assert "reactions" not in s.get("/inbox").json()["tallies"][t["id"]]
    assert s.get().json()["votes"][t["id"]]["votes"] == 1
    assert "reactions" not in s.get(f"/sessions/{sid}/projection").json()["focus"]
    s.seat = seat
    assert s.put(f"/sessions/{sid}", {"show_reactions": "oui"}).status_code == 422
    assert s.put(f"/sessions/{sid}", {"show_reactions": True}).json()["show_reactions"] is True
    s.seat = None
    assert s.get().json()["votes"][t["id"]]["reactions"]["disagree"] == 1
    assert s.get("/inbox").json()["tallies"][t["id"]]["reactions"]["disagree"] == 1
    assert s.get(f"/sessions/{sid}/projection").json()["focus"]["reactions"]["disagree"] == 1
    s.seat = seat
    evs = [e for e in bus.poll(s.pid, last)["events"] if e["type"] == "votes.changed"]
    assert evs and all(set(e["data"]["tally"]) == {"votes"} for e in evs)
