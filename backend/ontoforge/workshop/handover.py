"""From the whiteboard to the workshop and the model (L58, CONTRACTS.md §22).

Always an explicit action of the scribe, never automatic:
- group -> glossary term (or attached to an existing term), with the notes of the group kept as provenance (``sources``);
- link between two groups -> relation candidate (a glossary term carrying ``candidate``), promoted on request as an object
  property between the two classes through ``service.promote``, that is ``editing.ops.apply_ops`` (all-or-nothing OWL 2
  checks, undo history, ``dcterms:source``);
- note -> competency question, open point, business rule or term (by nature, or as asked).
The workshop items are created through the workshop service (same checks, same limits). Nothing here writes OWL directly.
"""
from __future__ import annotations

from typing import Any, Optional

from ..core.project import Project
from . import board as bd
from . import service
from .model import Candidate, SourceRef
from .service import WorkshopError, body_dict, choice, find, iso, user

NATURE_TO_ITEM = {"question": "question", "irritant": "open_point", "rule": "rule", "thing": "term", "event": "term"}
ITEMS = ("term", "question", "open_point", "rule")


def _krakie(n: bd.Note) -> str:
    return "Krakie (IA)" if n.ai_role else "Krakie"   # L58 (§22.2) : proposition d'un rôle avec IA


def _author(n: bd.Note) -> str:
    return _krakie(n) if n.author.kind == "krakie" else n.author.name


def _note_ref(n: bd.Note) -> SourceRef:
    return SourceRef(kind="note", id=n.id, text=n.text, author=_author(n),
                     accepted_by=n.decided_by if n.author.kind == "krakie" else None)


def _origin_author(notes: list[bd.Note]) -> str:
    """Origin author: the first names on the notes; Krakie's notes read « Krakie (accepté par <scribe>) »."""
    out: list[str] = []
    for n in notes:
        a = f"{_krakie(n)} (accepté par {n.decided_by})" if n.author.kind == "krakie" else n.author.name
        if a and a not in out:
            out.append(a)
    return ", ".join(out)[:80]


def _active_term(ws, res: Optional[bd.Result]):
    if res is None or res.kind != "term":
        return None
    return next((t for t in ws.glossary if t.id == res.id), None)


def _alive(ws, res: Optional[bd.Result]) -> bool:
    if res is None:
        return False
    items = {"term": ws.glossary, "question": ws.questions, "open_point": ws.open_points, "rule": ws.rules}[res.kind]
    return any(x.id == res.id for x in items)


def group_to_term(pid: str, p: Project, gid: str, body: Any) -> dict:
    """A named group becomes a glossary term (``term`` defaults to the group name), or joins an existing term (``term_id``)."""
    body = body_dict(body if body is not None else {}, {"term", "definition", "status", "term_id"})
    ws = service.state(p)
    with bd.lock():
        b = bd.load(pid)
        g = bd._group(b, gid)
        bd._writable(p.workshop, g.session_id, True)   # L60 : séance close en lecture seule
        if _active_term(ws, g.result) is not None:
            raise WorkshopError(409, "already_handed_over", id=gid)
        notes = [n for n in b.notes if n.group_id == gid and n.status == "wall"]
        refs = [SourceRef(kind="group", id=g.id, text=g.name)] + [_note_ref(n) for n in notes]
        if body.get("term_id") is not None:
            t = find(ws.glossary, body["term_id"], "term_not_found")
            if set(body) - {"term_id"}:
                raise WorkshopError(422, "unknown_field", field=sorted(set(body) - {"term_id"})[0])
        else:
            fields = {"term": body.get("term", g.name),
                      "origin": {"session_id": g.session_id, "phase": g.phase, "author": _origin_author(notes)}}
            for k in ("definition", "status"):
                if k in body:
                    fields[k] = body[k]
            t = service.create_term(ws, fields)
        known = {(r.kind, r.id) for r in t.sources}
        t.sources += [r for r in refs if (r.kind, r.id) not in known]
        t.updated_at = iso()
        res = bd.Result(kind="term", id=t.id, at=iso(), by=user())
        g.result = res
        for n in notes:
            n.result = res
        from ..projects import store
        store.save(p)
        bd.save(pid, b)
    return {"term": service.term_view(p, t), "group": g.model_dump(mode="json"), "notes": [n.id for n in notes]}


def link_to_relation(pid: str, p: Project, lid: str, body: Any) -> dict:
    """A link whose two ends (groups or notes) were already turned into terms becomes a relation candidate (a term carrying
    ``candidate``); otherwise 409 ``link_ends_not_terms`` lists the cards to turn into terms first (the link stays on the wall).
    With ``promote: true`` and both ends promoted as classes, the candidate is promoted as an object property (apply_ops)."""
    body = body_dict(body if body is not None else {}, {"term", "definition", "promote", "name", "label", "lang"})
    ws = service.state(p)
    promote = body.get("promote", False)
    if not isinstance(promote, bool):
        raise WorkshopError(422, "bad_type", field="promote", expected="booléen" if service.lang() == "fr" else "boolean")
    with bd.lock():
        b = bd.load(pid)
        ln = find(b.links, lid, "link_not_found")
        bd._writable(p.workshop, ln.session_id, True)   # L60 : séance close en lecture seule
        if _active_term(ws, ln.result) is not None:
            raise WorkshopError(409, "already_handed_over", id=lid)
        ends = [(k, bd._group(b, eid) if k == "group" else bd._note(b, eid)) for k, eid in
                ((ln.source_kind, ln.source), (ln.target_kind, ln.target))]
        ta, tz = (_active_term(ws, e.result) for _, e in ends)
        if ta is None or tz is None:   # L58 : le lien reste au mur ; on dit quelles cartes promouvoir d'abord
            pending = [{"kind": k, "id": e.id, "text": e.name if k == "group" else e.text}
                       for k, e in ends if _active_term(ws, e.result) is None]
            raise WorkshopError(409, "link_ends_not_terms", id=lid, pending=pending,
                                cards=", ".join(f"« {x['text']} »" for x in pending))
        name = body.get("term", ln.label)
        if not (isinstance(name, str) and name.strip()):
            raise WorkshopError(422, "link_needs_label")   # signal « flèche sans verbe » du framework
        fields = {"term": name, "origin": {"session_id": ln.session_id, "author": ""}}
        if "definition" in body:
            fields["definition"] = body["definition"]
        t = service.create_term(ws, fields)
        t.candidate = Candidate(domain_term=ta.id, range_term=tz.id)
        t.sources = [SourceRef(kind="link", id=ln.id, text=ln.label)]
        ln.result = bd.Result(kind="term", id=t.id, at=iso(), by=user())
        from ..projects import store
        store.save(p)
        bd.save(pid, b)
    out: dict[str, Any] = {"term": service.term_view(p, t), "link": ln.model_dump(mode="json"), "promotion": None}
    if promote:
        out["promotion"] = promote_candidate(pid, p, t.id, {k: body[k] for k in ("name", "label", "lang") if k in body})
        out["term"] = out["promotion"]["term"]
    return out


def promote_candidate(pid: str, p: Project, tid: str, extra: dict) -> dict:
    """Relation candidate -> object property between the classes of its two terms (``service.promote``, apply_ops)."""
    ws = service.state(p)
    t = find(ws.glossary, tid, "term_not_found")
    if t.candidate is None:
        raise WorkshopError(422, "not_a_candidate", id=tid)
    ends = []
    for end in (t.candidate.domain_term, t.candidate.range_term):
        e = find(ws.glossary, end, "term_not_found")
        if not (e.promoted and service.promotion_state(p.onto, e.promoted) == "active" and e.promoted.iri in p.onto.classes):
            raise WorkshopError(409, "candidate_ends_not_classes", term=e.term)
        ends.append(e.promoted.iri)
    return service.promote(pid, p, tid, {"kind": "relation", "domain": ends[0], "range": ends[1], **extra})


def note_to_item(pid: str, p: Project, nid: str, body: Any) -> dict:
    """A wall note becomes a question, an open point, a rule or a term (``as`` defaults by nature: question -> question,
    irritant -> open point, rule -> rule, thing or event -> term). A rule is attached to the term of the note's group."""
    body = body_dict(body if body is not None else {}, {"as", "text"})
    ws = service.state(p)
    with bd.lock():
        b = bd.load(pid)
        n = bd._note(b, nid)
        bd._writable(p.workshop, n.session_id, True)   # L60 : séance close en lecture seule
        if n.status != "wall":
            raise WorkshopError(409, "note_not_on_wall", id=nid)
        if _alive(ws, n.result):   # déjà transformé et l'élément existe encore (supprimé : la transformation peut être refaite)
            raise WorkshopError(409, "already_handed_over", id=nid)
        kind = choice(body.get("as", NATURE_TO_ITEM[n.nature]), "as", ITEMS)
        text = body.get("text", n.text)
        org = {"session_id": n.session_id, "phase": n.phase, "author": _origin_author([n])}
        if kind == "term":
            x = service.create_term(ws, {"term": text, "origin": org})
        elif kind == "question":
            x = service.create_question(ws, {"text": text, "origin": org})
        elif kind == "open_point":
            x = service.create_open_point(ws, {"text": text, "origin": org})
        else:
            fields: dict[str, Any] = {"text": text, "origin": org}
            g = next((gg for gg in b.groups if gg.id == n.group_id), None)
            gt = _active_term(ws, g.result) if g else None
            if gt is not None:
                fields["about"] = {"kind": "term", "id": gt.id}
                fields["related_terms"] = [gt.id]   # L58 : fiche de règle rattachée au terme du groupe
            x = service.create_rule(ws, fields)
        x.sources = [_note_ref(n)]
        n.result = bd.Result(kind=kind, id=x.id, at=iso(), by=user())
        from ..projects import store
        store.save(p)
        bd.save(pid, b)
    item = service.term_view(p, x) if kind == "term" else service.rule_view(ws, x) if kind == "rule" else x.model_dump(mode="json")
    return {"kind": kind, "item": item, "note": n.model_dump(mode="json")}
