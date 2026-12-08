"""Krakie, virtual colleague of the Data Therapy workshop (L58, D-L57-02, D-L57-03, CONTRACTS.md §22).

Deterministic roles only (no language model): duplicates, coverage, disagreements (two words for the same thing), time,
some warning signals of the framework that a rule can spot (arrow without a verb, catch-all object, phantom entity,
technical jargon, spreadsheet syndrome, the « how » instead of the « what »), and, when the BA turns it on, the
facilitator role (silent participant, round table, pace).

Rules shared with humans (D-L57-02): Krakie proposes, the scribe decides. Its notes go to the scribe's bin
(``board.add_note(krakie=True)``); Krakie never writes the workshop nor the model.

AI roles: only if ``WorkshopState.settings.ai_enabled`` is true for the project, and only on request through
``workshop.krakie_ai`` (``POST …/krakie/ai``). This module never imports ``assistant.providers``: « ton avis ? » stays
deterministic and sends nothing, whatever the setting. Facilitator tips of the framework: ``workshop.tips``.
"""
from __future__ import annotations

import re
import unicodedata
from typing import Any, Optional

from ..core.project import Project
from . import board as bd
from . import messages, service
from .model import Session, WorkshopState
from .service import WorkshopError, body_dict, find

MAX_FINDINGS = 30
MAX_NOTES = 5           # Krakie notes added to the bin by one « ton avis ? »
MAX_BUBBLES = 3         # bubbles broadcast in active mode
CATCH_ALL_NOTES = 8
EVERYTHING_CRITICAL_MIN = 3   # L58 : « tout est critique » à partir de 3 fiches notées, toutes critiques
CATCH_ALL_NAMES = {"info", "infos", "information", "informations", "donnee", "donnees", "divers", "autre", "autres", "objet",
                   "element", "elements", "data", "misc", "other", "stuff", "truc", "chose"}
JARGON = {"table", "tables", "colonne", "colonnes", "champ", "champs", "id", "fk", "pk", "varchar", "json", "api", "sql", "null",
          "booleen", "boolean", "flag", "cle etrangere", "foreign key", "primary key", "index", "schema", "uuid"}
SPREADSHEET = {"onglet", "feuille", "cellule", "excel", "tableur", "classeur", "ligne", "spreadsheet", "sheet", "cell", "tab"}
HOW_VERBS = {"cliquer", "cliquez", "saisir", "saisissez", "ouvrir", "ouvrez", "exporter", "importer", "copier", "coller",
             "lancer", "remplir", "click", "open", "type", "export", "copy", "paste"}


def _norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def _stem(s: str) -> str:
    """Plural-insensitive key (« Véhicules » = « véhicule »)."""
    return " ".join(w[:-1] if len(w) > 3 and w.endswith(("s", "x")) else w for w in _norm(s).split())


def _words(s: str) -> set[str]:
    n = _norm(s)
    return set(n.split()) | {n}


def _f(code: str, role: str, targets: list[dict], note: Optional[dict] = None, signal: bool = False, **params: Any) -> dict:
    fr, en = messages.KRAKIE[code]
    tpl = en if service.lang() == "en" else fr
    return {"code": code, "role": role, "signal": signal, "message": tpl.format(**params), "targets": targets,
            **({"note": note} if note else {})}


def findings(pid: str, p: Project, s: Session) -> list[dict]:
    """Every deterministic remark of Krakie on the session (no side effect)."""
    ws = p.workshop or WorkshopState()
    b = bd.load(pid)
    notes = [n for n in b.notes if n.session_id == s.id and n.status == "wall"]
    groups = [g for g in b.groups if g.session_id == s.id]
    links = [x for x in b.links if x.session_id == s.id]
    out: list[dict] = []
    fr = service.lang() != "en"

    # duplicates: glossary terms, then notes of the session
    seen: dict[str, Any] = {}
    for t in ws.glossary:
        k = _stem(t.term)
        if k and k in seen:
            o = seen[k]
            out.append(_f("dup_terms", "duplicates", [{"kind": "term", "id": o.id}, {"kind": "term", "id": t.id}], a=o.term, b=t.term))
        seen.setdefault(k, t)
    seen = {}
    for n in notes:
        k = _stem(n.text)
        if k and k in seen and not (n.group_id and seen[k].group_id == n.group_id):   # déjà regroupés : rien à dire
            o = seen[k]
            q = (f"« {o.text} » et « {n.text} » : même chose ?" if fr else f"“{o.text}” and “{n.text}”: the same thing?")[:200]
            out.append(_f("dup_notes", "duplicates", [{"kind": "note", "id": o.id}, {"kind": "note", "id": n.id}],
                          note={"nature": "question", "text": q}, a=o.text, b=n.text))
        seen.setdefault(k, n)

    # disagreements: two words for the same thing (a synonym of one term is another term)
    by_name = {_stem(t.term): t for t in ws.glossary}
    for t in ws.glossary:
        for syn in t.synonyms:
            o = by_name.get(_stem(syn))
            if o is not None and o.id != t.id:
                q = (f"« {t.term} » et « {o.term} » : deux mots pour la même chose ?" if fr
                     else f"“{t.term}” and “{o.term}”: two words for the same thing?")[:200]
                out.append(_f("two_words", "disagreements", [{"kind": "term", "id": t.id}, {"kind": "term", "id": o.id}],
                              note={"nature": "question", "text": q}, a=t.term, b=o.term))

    # coverage
    if ws.questions:
        cov = service.coverage(p)["questions"]
        none = [c for c in cov if c["level"] == "none"]
        if none:
            out.append(_f("uncovered", "coverage", [{"kind": "question", "id": c["id"]} for c in none[:10]], n=len(none)))
    open_groups = [g for g in groups if g.result is None]
    if s.builtin_of() in ("draft_modeling", "source_mapping", "rules_capture", "wrap_up") and open_groups:
        out.append(_f("groups_not_terms", "coverage", [{"kind": "group", "id": g.id} for g in open_groups[:10]], n=len(open_groups)))

    # time
    tv = service.timer_view(s)
    cur = tv["phases"][s.phase]   # L60 : toute phase de l'agenda, intégrée ou personnalisée
    if tv["running"] and cur["remaining_s"] < 0:
        out.append(_f("overrun", "time", [], min=(-cur["remaining_s"]) // 60 + 1))
    if tv["break"]["due"]:
        out.append(_f("break", "time", [], every=tv["break"]["every_min"], minutes=tv["break"]["minutes"]))

    # warning signals of the framework that a rule can spot
    for x in links:
        if not x.label.strip():
            out.append(_f("arrow_without_verb", "signals", [{"kind": "link", "id": x.id}], signal=True))
    count = {g.id: sum(n.group_id == g.id for n in notes) for g in groups}
    for g in groups:
        if count[g.id] >= CATCH_ALL_NOTES or _norm(g.name) in CATCH_ALL_NAMES:
            out.append(_f("catch_all_object", "signals", [{"kind": "group", "id": g.id}], signal=True, name=g.name, n=count[g.id]))
    # L60 (D-L60-01) : entité fantôme du framework = terme promu en classe (ou relié à une classe) sans cycle de vie ;
    # seulement quand l'option cycle de vie est active sur la séance
    if s.lifecycle_enabled:
        for t in ws.glossary:
            if (t.promoted and t.promoted.kind in ("class", "link") and t.promoted.iri in p.onto.classes
                    and service.promotion_state(p.onto, t.promoted) == "active" and not (t.lifecycle and t.lifecycle.states)):
                out.append(_f("phantom_entity", "signals", [{"kind": "term", "id": t.id}], signal=True, name=t.term))
    texts = [("note", n.id, n.text) for n in notes] + [("group", g.id, g.name) for g in groups] + [("term", t.id, t.term) for t in ws.glossary]
    jargon = [(k, i, tx) for k, i, tx in texts if _words(tx) & JARGON]
    if jargon:
        out.append(_f("technical_jargon", "signals", [{"kind": k, "id": i} for k, i, _ in jargon[:10]], signal=True, example=jargon[0][2][:60]))
    sheet = [(k, i, tx) for k, i, tx in texts if _words(tx) & SPREADSHEET]
    if sheet:
        out.append(_f("spreadsheet_syndrome", "signals", [{"kind": k, "id": i} for k, i, _ in sheet[:10]], signal=True, example=sheet[0][2][:60]))
    how = [n for n in notes if (_norm(n.text).split() or [""])[0] in HOW_VERBS]
    if how:
        out.append(_f("how_not_what", "signals", [{"kind": "note", "id": n.id} for n in how[:10]], signal=True, example=how[0].text[:60]))

    # L58 : signaux qui attendaient la matrice des sources et la fiche de règle
    from . import rulecard
    gaps = [r for r in ws.rules if rulecard.data_gap(ws, r)]
    no_pivot = [d for d in ws.data_sources if not d.pivot_id]
    if gaps or no_pivot:
        out.append(_f("missing_pivot", "signals", [{"kind": "rule", "id": r.id} for r in gaps[:10]] +
                      [{"kind": "data_source", "id": d.id} for d in no_pivot[:10]], signal=True, rules=len(gaps), sources=len(no_pivot)))
    rated = [r for r in ws.rules if r.severity]
    if len(rated) >= EVERYTHING_CRITICAL_MIN and all(r.severity == "critical" for r in rated):
        out.append(_f("everything_critical", "signals", [{"kind": "rule", "id": r.id} for r in rated[:10]], signal=True, n=len(rated)))

    # facilitator (D-L57-03), only when the BA turned it on
    if s.krakie.facilitator:
        names = {_norm(n.author.name) for n in notes if n.author.kind == "human" and n.phase == s.phase}
        silent = [x for x in s.participants if _norm(x.first_name) not in names]
        if silent and len(silent) < len(s.participants):
            out.append(_f("relaunch", "facilitator", [], name=silent[0].first_name))
        in_phase = sum(n.phase == s.phase for n in notes)
        if in_phase == 0 and cur["elapsed_s"] >= 300:
            out.append(_f("round_table", "facilitator", []))
        if tv["running"] and 0 <= cur["remaining_s"] < 300:
            out.append(_f("pace", "facilitator", [], min=max(1, cur["remaining_s"] // 60)))
    return out[:MAX_FINDINGS]


def opinion(pid: str, p: Project, body: Any) -> dict:
    """« Krakie, ton avis ? » (the BA's button). Returns the remarks; puts at most ``MAX_NOTES`` Krakie notes in the bin
    (``propose``, default true; never in silent mode). The caller broadcasts bubbles in active mode only."""
    body = body_dict(body if body is not None else {}, {"session_id", "propose"})
    ws = service.state(p)
    s = find(ws.sessions, body.get("session_id"), "session_not_found")
    service.check_writable(s, True)   # L60 : séance close en lecture seule
    propose = body.get("propose", True)
    if not isinstance(propose, bool):
        raise WorkshopError(422, "bad_type", field="propose", expected="booléen" if service.lang() == "fr" else "boolean")
    fs = findings(pid, p, s)
    created: list[bd.Note] = []
    if propose and s.krakie.volume != "silent":
        b = bd.load(pid)
        known = {_stem(n.text) for n in b.notes if n.session_id == s.id and n.status in ("wall", "pending", "rejected")}
        for f in fs:
            if len(created) >= MAX_NOTES or "note" not in f or _stem(f["note"]["text"]) in known:
                continue
            known.add(_stem(f["note"]["text"]))
            created.append(bd.add_note(pid, ws, {"session_id": s.id, **f["note"]}, krakie=True))
    ai = {"enabled": ws.settings.ai_enabled, "used": False}
    if ws.settings.ai_enabled:
        from .krakie_ai import ROLES
        ai.update(reason="ai_on_request", roles=list(ROLES))   # l'IA ne part que par POST …/krakie/ai (krakie_ai.py)
    return {"session_id": s.id, "volume": s.krakie.volume, "facilitator": s.krakie.facilitator, "findings": fs,
            "proposed": [n.model_dump(mode="json") for n in created], "ai": ai,
            "bubbles": [f["message"] for f in fs][:MAX_BUBBLES] if s.krakie.volume == "active" else []}


def update_settings(ws: WorkshopState, body: Any) -> dict:
    body = body_dict(body, {"ai_enabled", "classification_levels", "ai_excluded_levels"})
    if "ai_enabled" in body and not isinstance(body["ai_enabled"], bool):
        raise WorkshopError(422, "bad_type", field="ai_enabled", expected="booléen" if service.lang() == "fr" else "boolean")
    if "classification_levels" in body:   # L58 : niveaux de classification des données, par projet
        service.update_classification_levels(ws, body["classification_levels"])
    if "ai_excluded_levels" in body:   # SEC-L59-04 : ce qui ne part jamais chez le fournisseur d'IA
        raw = body["ai_excluded_levels"]
        known = [x.id for x in ws.settings.classification_levels]
        if not isinstance(raw, list) or not all(isinstance(x, str) for x in raw):
            raise WorkshopError(422, "bad_type", field="ai_excluded_levels", expected="liste" if service.lang() == "fr" else "list")
        bad = next((x for x in raw if x not in known), None)
        if bad is not None:
            raise WorkshopError(422, "bad_value", field="ai_excluded_levels", value=bad[:40], allowed=", ".join(known))
        ws.settings.ai_excluded_levels = list(dict.fromkeys(raw))
    if "ai_enabled" in body:
        ws.settings.ai_enabled = body["ai_enabled"]
    return ws.settings.model_dump(mode="json")
