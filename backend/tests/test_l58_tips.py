"""L58 : astuces de l'animateur proposées par Krakie (CONTRACTS.md §22.2).

Les neuf astuces du framework, déclencheurs déterministes (silence, temps, terme sans définition, trait sans verbe…),
option animateur obligatoire, rythme (intervalle, délai par astuce, astuce écartée), réponse typée, événements typés,
aucune écriture dans le modèle ni appel au modèle de langue. Exemples neutres (automaint).
"""
from __future__ import annotations

import datetime as dt

import pytest

from ontoforge.workshop import messages, tips

from tests.test_l58_board import local, note, ws  # noqa: F401  (fixtures)


@pytest.fixture(autouse=True)
def fresh(monkeypatch):
    from ontoforge.assistant import providers

    def boom(*a, **k):
        raise AssertionError("appel au modèle de langue interdit")
    monkeypatch.setattr(providers, "get_provider", boom)
    tips.reset()
    clock = {"t": 1000.0}
    monkeypatch.setattr(tips, "_clock", lambda: clock["t"])
    yield clock
    tips.reset()


def on(s, **krakie):
    # D-L60-06 : l'astuce « passeport ou tampon » n'existe qu'option cycle de vie allumée (comportement L58 inchangé)
    s.put(f"/sessions/{s.sid}", {"krakie": {"facilitator": True, **krakie}, "lifecycle_enabled": True})


def ask(s):
    return s.post("/krakie/tips", {"session_id": s.sid}, ok=False)


def phase(s, ph):
    assert s.put(f"/sessions/{s.sid}", {"phase": ph}).status_code == 200


def test_catalogue_has_the_nine_tips(ws):  # noqa: F811
    ws.put(f"/sessions/{ws.sid}", {"lifecycle_enabled": True})   # D-L60-06 : huit astuces option éteinte
    cat = ws.get().json()["framework"]["facilitator_tips"]
    assert [t["id"] for t in cat] == list(tips.TIP_IDS) and len(cat) == 10   # L61 : + « une clarification attend »
    assert all(t["title"] and t["ask"] and t["phases"] and t["triggers"] for t in cat)
    # formulées génériquement : aucun vocabulaire du domaine d'exemple du framework
    words = " ".join(fr + en for (title, ask) in messages.TIPS.values() for fr, en in (title, ask)).lower()
    for banned in ("sari", "concession", "non-conform", "aircraft", "avion", "nc "):
        assert banned not in words
    assert set(messages.TIP_TRIGGERS) == {t for c in tips.CATALOGUE.values() for t in c["triggers"]}


def test_off_by_default_and_silent(ws):  # noqa: F811
    ws.post("/glossary", {"term": "Véhicule"})
    phase(ws, "discovery")
    r = ask(ws)
    assert r.status_code == 200 and r.json() == {"session_id": ws.sid, "phase": "discovery", "enabled": False,
                                                 "reason": "facilitator_off", "tip": None, "waiting": 0, "next_in_s": 0}
    on(ws, volume="silent")
    assert ask(ws).json()["reason"] == "volume_silent"


def test_term_without_definition_newcomer_then_pace(ws, fresh):  # noqa: F811
    on(ws)
    phase(ws, "discovery")
    t = ws.post("/glossary", {"term": "Véhicule", "granularity": {"decision": "concept"}}).json()
    last = ws.get().json()["last_event_id"]
    r = ask(ws).json()
    assert r["enabled"] and r["tip"]["id"] == "newcomer" and r["tip"]["trigger"] == "term_without_definition"
    assert r["tip"]["targets"] == [{"kind": "term", "id": t["id"]}] and "Véhicule" in r["tip"]["because"]
    assert r["tip"]["ask"] == messages.TIPS["newcomer"][1][0] and r["next_in_s"] == tips.MIN_INTERVAL_S
    evs = ws.get(f"/events?poll=1&after={last}").json()["events"]
    assert [(e["type"], e["data"]) for e in evs] == [("krakie.tip", {"tip": "newcomer", "trigger": "term_without_definition", "phase": "discovery"})]
    # intervalle : rien de nouveau avant 180 s
    ws.post("/glossary", {"term": "Atelier", "definition": "Lieu de réparation.", "synonyms": ["Garage"]})
    ws.post("/glossary", {"term": "Garage", "definition": "Lieu de réparation."})
    r = ask(ws).json()
    assert r["tip"] is None and r["reason"] == "interval" and r["waiting"] >= 1 and 0 < r["next_in_s"] <= 180
    fresh["t"] += 181
    r = ask(ws).json()
    assert r["tip"]["id"] == "synonyms_30s" and r["tip"]["trigger"] == "two_words"
    # même astuce pas avant 15 min ; le terme sans définition est toujours là
    fresh["t"] += 181
    assert ask(ws).json()["tip"]["id"] == "passport"   # « Atelier » et « Garage » sans décision passeport ou tampon
    fresh["t"] += 181
    r = ask(ws).json()
    assert r["tip"] is None or r["tip"]["id"] not in ("newcomer", "synonyms_30s", "passport")
    fresh["t"] += tips.COOLDOWN_S
    assert ask(ws).json()["tip"]["id"] in ("synonyms_30s", "passport", "newcomer")
    # rien n'a été écrit
    g = ws.get().json()["glossary"]
    assert [x["definition"] for x in g] == ["", "Lieu de réparation.", "Lieu de réparation."]


def test_silent_participant_naive_question(ws):  # noqa: F811
    ws.put(f"/sessions/{ws.sid}", {"participants": [{"first_name": "Lina"}, {"first_name": "Marc"},
                                                     {"first_name": "Zoé", "framework_role": "facilitator"}]})
    on(ws)
    phase(ws, "discovery")
    note(ws, "Véhicule", name="Lina")
    r = ask(ws).json()
    assert r["tip"]["id"] == "naive_question" and r["tip"]["trigger"] == "participant_silent"
    assert "Marc" in r["tip"]["because"] and r["tip"]["targets"][0]["kind"] == "participant"   # l'animatrice ne compte pas


def test_overrun_and_break(ws, monkeypatch):  # noqa: F811
    from ontoforge.workshop import service
    t0 = dt.datetime(2026, 12, 6, 9, 0, tzinfo=dt.timezone.utc)
    clock = {"t": t0}
    monkeypatch.setattr(service, "now", lambda: clock["t"])
    on(ws)
    ws.put(f"/sessions/{ws.sid}", {"phase": "draft_modeling", "timer": "start"})
    clock["t"] = t0 + dt.timedelta(minutes=46)
    r = ask(ws).json()
    assert r["tip"]["id"] == "brain_break" and r["tip"]["trigger"] == "break_due"
    tips.reset()
    clock["t"] = t0 + dt.timedelta(minutes=55)   # pause plus due, phase (30 min) dépassée
    r = ask(ws).json()
    assert r["tip"]["id"] == "brain_break" and r["tip"]["trigger"] == "phase_overrun"


def test_draft_modeling_links(ws, fresh):  # noqa: F811
    on(ws)
    phase(ws, "draft_modeling")
    g1 = ws.post("/board/groups", {"session_id": ws.sid, "name": "Véhicule"}).json()
    g2 = ws.post("/board/groups", {"session_id": ws.sid, "name": "Atelier"}).json()
    ln = ws.post("/board/links", {"session_id": ws.sid, "source": g1["id"], "target": g2["id"]}).json()
    r = ask(ws).json()
    assert r["tip"]["id"] == "sentence_test" and r["tip"]["targets"] == [{"kind": "link", "id": ln["id"]}]
    ws.put(f"/board/links/{ln['id']}", {"label": "est réparé dans"})
    fresh["t"] += 181
    r = ask(ws).json()
    assert r["tip"]["id"] == "reverse_reading" and "est réparé dans" in r["tip"]["because"]


def test_rules_phase(ws, monkeypatch):  # noqa: F811
    from ontoforge.workshop import service
    t0 = dt.datetime(2026, 12, 6, 9, 0, tzinfo=dt.timezone.utc)
    clock = {"t": t0}
    monkeypatch.setattr(service, "now", lambda: clock["t"])
    on(ws)
    ws.put(f"/sessions/{ws.sid}", {"phase": "rules_capture", "timer": "start"})
    ws.post("/glossary", {"term": "Véhicule"})   # sans définition : ne compte pas en phase 4
    assert ask(ws).json()["reason"] == "none"
    clock["t"] = t0 + dt.timedelta(minutes=6)
    r = ask(ws).json()
    assert r["tip"]["id"] == "magic_question" and r["tip"]["trigger"] == "few_rules"
    tips.reset()
    ws.post("/rules", {"text": " ".join(["mot"] * 31)})
    r = ask(ws).json()
    assert r["tip"]["id"] == "newcomer" and r["tip"]["trigger"] == "rule_statement_long"


def test_circles_first(ws):  # noqa: F811
    on(ws)
    phase(ws, "discovery")
    for term in ("Couleur", "Kilométrage"):
        ws.post("/glossary", {"term": term, "definition": "x", "granularity": {"decision": "attribute"}})
    r = ask(ws).json()
    assert r["tip"]["id"] == "circles_first" and r["tip"]["trigger"] == "attributes_first"


def test_dismiss_until_phase_changes(ws, fresh):  # noqa: F811
    on(ws)
    phase(ws, "discovery")
    ws.post("/glossary", {"term": "Véhicule", "granularity": {"decision": "concept"}})
    last = ws.get().json()["last_event_id"]
    r = ws.post("/krakie/tips/newcomer/dismiss", {"session_id": ws.sid}).json()
    assert r == {"session_id": ws.sid, "phase": "discovery", "tip": "newcomer", "dismissed": True}
    assert [e["type"] for e in ws.get(f"/events?poll=1&after={last}").json()["events"]] == ["krakie.tip_dismissed"]
    assert ask(ws).json()["reason"] == "none"
    phase(ws, "draft_modeling")
    assert ask(ws).json()["tip"]["id"] == "newcomer"
    assert ws.post("/krakie/tips/unknown/dismiss", {"session_id": ws.sid}, ok=False).json()["code"] == "tip_not_found"


def test_scribe_rights_and_inputs(ws):  # noqa: F811
    on(ws)
    assert ws.c.post(ws.url("/krakie/tips"), json={"session_id": ws.sid}).status_code == 409   # sans la main
    assert ws.post("/krakie/tips", {"session_id": ws.sid, "x": 1}, ok=False).json()["code"] == "unknown_field"
    assert ws.post("/krakie/tips", {"session_id": "s-00000000"}, ok=False).status_code == 404
    from ontoforge.collab.routes import ROUTES, P
    assert ROUTES[("POST", P + "/workshop/krakie/tips")][0] == "contribute"   # rôle éditeur et main vérifiés par la route


def test_rate_limit(ws, monkeypatch):  # noqa: F811
    monkeypatch.setattr(tips, "RATE_PER_MIN", 3)
    on(ws)
    for _ in range(3):
        assert ask(ws).status_code == 200
    r = ask(ws)
    assert r.status_code == 429 and r.json()["code"] == "tips_rate"
