"""Rule Capture Sheet of the Data Therapy workshop (L58, CONTRACTS.md §22.1): completeness, « Data Gap ».

The sheet is generic: no domain vocabulary here, in the labels or in the examples. A rule saved before L58 (plain words only)
is an incomplete sheet. Nothing in this module writes the project.
"""
from __future__ import annotations

import re as _re
import unicodedata as _ud
from typing import Optional

from .model import LIST_OPERATORS, NO_VALUE_OPERATORS, SCOPE_CONTEXTS, SCOPE_NATURES, BusinessRule, RuleClause, WorkshopState

# Fields a sheet needs to be complete, in the order of the sheet. Remarks, AND IF conditions and related terms are optional.
REQUIRED: tuple[str, ...] = ("code", "domain", "business_analyst", "domain_expert", "abstract", "text", "logic.condition",
                             "logic.action", "because", "condition_source", "action_source", "impact", "severity", "classification")


def clause_complete(c: Optional[RuleClause]) -> bool:
    """Entity, attribute and operator given; a value (or a list of values) unless the operator needs none."""
    if c is None or not (c.entity and c.attribute and c.operator):
        return False
    if c.operator in NO_VALUE_OPERATORS:
        return True
    if c.operator in LIST_OPERATORS:
        return bool(c.values)
    return bool(c.value)


def _filled(x: BusinessRule, field: str) -> bool:
    if field == "logic.condition":
        return clause_complete(x.logic.condition)
    if field == "logic.action":
        return clause_complete(x.logic.action)
    if field in ("condition_source", "action_source"):
        return bool(getattr(x, field).strip() or getattr(x, field + "_id"))
    v = getattr(x, field)
    return bool(v.strip()) if isinstance(v, str) else v is not None


def completeness(x: BusinessRule) -> dict:
    """``{status: complete|incomplete, missing: [field], filled, total}``; an AND IF line started but not finished counts as
    missing (``logic.and_conditions[i]``)."""
    missing = [f for f in REQUIRED if not _filled(x, f)]
    missing += [f"logic.and_conditions[{i}]" for i, c in enumerate(x.logic.and_conditions) if not clause_complete(c)]
    total = len(REQUIRED) + len(x.logic.and_conditions)
    return {"status": "incomplete" if missing else "complete", "missing": missing, "filled": total - len(missing), "total": total,
            "scope": scope_status(x)}


# ---- portée d'une règle (L64, SRC-06, D-L64-02) ------------------------------------------------------------------------------
# Two axes chosen by a person; the suggestion below is deterministic (same sheet, same suggestion) and only reads the clauses and
# the sources of the sheet. It is never stored and never changes the generated connector (first version).

PRESENCE_OPERATORS = frozenset({"is_empty", "is_not_empty"})


def scope_status(x: BusinessRule) -> str:
    """``chosen`` (both axes), ``partial`` (one axis) or ``to_choose``. Not counted in ``status`` (D-L64-02, to confirm)."""
    n = (x.scope.nature is not None) + (x.scope.context is not None)
    return "chosen" if n == 2 else "partial" if n else "to_choose"


def _source_key(ws: WorkshopState, text: str, sid: Optional[str]) -> str:
    """Source system of a side of the sheet (matrix line first, typed text otherwise), case and spaces ignored; "" if unknown."""
    if sid:
        d = next((s for s in ws.data_sources if s.id == sid), None)
        if d and d.system.strip():
            return " ".join(d.system.split()).casefold()
    return " ".join(text.split()).casefold()


def suggest_scope(ws: WorkshopState, x: BusinessRule) -> dict:
    """Suggested ``{nature, context, reasons: [{axis, code}]}`` from the IF / AND IF / THEN lines and the two sources.

    Nature: ``becomes`` derives a value (business); a condition that compares a value (anything but « is empty » / « is not
    empty ») or clauses about several entities make a business rule; otherwise (presence, list, fixed value on one entity,
    what SHACL Core expresses) structural. Context: two different known sources need the graph already loaded; otherwise the
    batch in memory is enough (the generated connector checks links after the links). Incomplete logic: no suggestion."""
    act = x.logic.action
    if act is None or not clause_complete(act):
        return {"nature": None, "context": None, "reasons": [{"axis": "nature", "code": "logic_incomplete"}]}
    reasons: list[dict] = []
    conds = [c for c in (x.logic.condition, *x.logic.and_conditions) if c is not None and clause_complete(c)]   # unfinished lines ignored
    entities = {_key(c.entity) for c in (*conds, act)}
    if act.operator == "becomes":
        nature, why = "business", "derives_value"
    elif any(c.operator not in PRESENCE_OPERATORS for c in conds):
        nature, why = "business", "compares_values"
    elif len(entities) > 1:
        nature, why = "business", "several_entities"
    else:
        nature, why = "structural", "shape_only"
    reasons.append({"axis": "nature", "code": why})
    a = _source_key(ws, x.condition_source, x.condition_source_id)
    b = _source_key(ws, x.action_source, x.action_source_id)
    if a and b and a != b:
        context, why = "loaded_graph", "two_sources"
    elif a and b:
        context, why = "batch", ("links_after_link" if len(entities) > 1 else "one_source")
    else:
        context, why = "batch", "sources_unknown"
    reasons.append({"axis": "context", "code": why})
    assert nature in SCOPE_NATURES and context in SCOPE_CONTEXTS
    return {"nature": nature, "context": context, "reasons": reasons}


def scope_view(ws: WorkshopState, x: BusinessRule) -> dict:
    """Chosen scope, suggestion with its reasons (messages in the interface language), effective values (chosen first) and
    where the rule should run: ``connector`` (batch) or ``post_load_query`` (graph already loaded)."""
    from . import messages, service
    i = 1 if service.lang() == "en" else 0
    sug = suggest_scope(ws, x)
    sug["reasons"] = [{**r, "message": messages.SCOPE_REASONS[r["code"]][i]} for r in sug["reasons"]]
    nature = x.scope.nature or sug["nature"]
    context = x.scope.context or sug["context"]
    runs = None if context is None else ("connector" if context == "batch" else "post_load_query")
    return {"nature": x.scope.nature, "context": x.scope.context, "status": scope_status(x), "suggested": sug,
            "effective": {"nature": nature, "context": context,
                          "from_suggestion": [k for k, v in (("nature", x.scope.nature), ("context", x.scope.context)) if v is None and sug[k]]},
            "runs_in": runs, "runs_in_text": messages.SCOPE_RUNS_IN[runs][i] if runs else ""}


def data_gap(ws: WorkshopState, x: BusinessRule) -> bool:
    """Framework, red flag « missing pivot »: a rule whose conditions cannot be checked against any known source is a Data Gap.
    True when the condition source is neither written nor linked to the source matrix, or when the linked matrix line has no
    source system or no pivot identifier."""
    if x.condition_source_id:
        src = next((d for d in ws.data_sources if d.id == x.condition_source_id), None)
        return src is None or not (src.system and src.pivot_id)
    return not x.condition_source.strip()


# ---- export RuleCard JSON (L58, framework : « a list of RuleCard … in a text file (JSON) ») ------------------------------

CARD_FORMAT = "ontoforge.rulecard"
CARD_VERSION = 1


def _expr(c: RuleClause) -> str:
    """Readable form of a clause (``Entity.attribute operator value``), operator names as in the contract."""
    head = f"{c.entity}.{c.attribute} {c.operator}".strip()
    if c.operator in NO_VALUE_OPERATORS:
        return head
    if c.operator in LIST_OPERATORS:
        return f"{head} [{', '.join(c.values)}]"
    return f"{head} {c.value}".strip()


def _clause_card(ws: WorkshopState, c: Optional[RuleClause]) -> Optional[dict]:
    if c is None:
        return None
    t = next((x for x in ws.glossary if x.id == c.term_id), None) if c.term_id else None
    out: dict = {"entity": c.entity, "attribute": c.attribute, "operator": c.operator, "term": {"id": t.id, "term": t.term} if t else None,
                 "expression": _expr(c), "complete": clause_complete(c)}
    if c.operator in LIST_OPERATORS:
        out["values"] = list(c.values)
    elif c.operator not in NO_VALUE_OPERATORS:
        out["value"] = c.value
    return out


def _source_card(ws: WorkshopState, text: str, sid: Optional[str]) -> dict:
    d = next((x for x in ws.data_sources if x.id == sid), None) if sid else None
    return {"text": text, "matrix": {"id": d.id, "concept": d.concept, "system": d.system, "pivot_id": d.pivot_id, "owner": d.owner,
                                     "classification": d.classification} if d else None}


def card(ws: WorkshopState, x: BusinessRule) -> dict:
    """One RuleCard: the sheet in the order of the framework, readable outside OntoForge. No account login (``created_by``
    is left out); people are the first names or roles typed on the sheet."""
    from . import service
    levels = {lv["id"]: lv for lv in service.classification_levels_view(ws)}
    terms = {t.id: t.term for t in ws.glossary}
    return {
        "format": CARD_FORMAT, "version": CARD_VERSION,
        "rule_id": x.code or x.id, "internal_id": x.id,
        "domain": x.domain, "business_analyst": x.business_analyst, "domain_expert": x.domain_expert,
        "abstract": x.abstract, "statement": x.text,
        "logic": {"if": _clause_card(ws, x.logic.condition), "and_if": [_clause_card(ws, c) for c in x.logic.and_conditions],
                  "then": _clause_card(ws, x.logic.action)},
        "because": x.because,
        "data_mapping": {"condition_source": _source_card(ws, x.condition_source, x.condition_source_id),
                         "action_source": _source_card(ws, x.action_source, x.action_source_id)},
        "impact": x.impact, "severity": x.severity,
        "classification": {"id": x.classification, "label": levels[x.classification]["label"]} if x.classification in levels else None,
        "remarks": x.remarks,
        "related_terms": [{"id": t, "term": terms[t]} for t in x.related_terms if t in terms],
        "scope": scope_view(ws, x),   # L64 (SRC-06)
        "completeness": completeness(x), "data_gap": data_gap(ws, x),
        "provenance": {"session_id": x.origin.session_id, "phase": x.origin.phase, "author": x.origin.author,
                       "board": [{"kind": s.kind, "text": s.text, "author": s.author} for s in x.sources]},
        "created_at": x.created_at, "updated_at": x.updated_at,
    }


def cards(ws: WorkshopState, generated_at: str) -> dict:
    return {"format": CARD_FORMAT + "-list", "version": CARD_VERSION, "generated_at": generated_at, "count": len(ws.rules),
            "complete": sum(completeness(r)["status"] == "complete" for r in ws.rules), "cards": [card(ws, r) for r in ws.rules]}


# ---- brouillon SHACL / SPARQL « à relire » (jamais appliqué au modèle) ----------------------------------------------------
# The draft is text. Applying it is the architect's job, through the usual circuit (shapes editor or ``editing.ops.apply_ops``);
# no route of the workshop writes it into the project.


SH = "http://www.w3.org/ns/shacl#"
_SAFE_IRI = _re.compile(r"^[A-Za-z][A-Za-z0-9+.\-]*:[^\s<>\"{}|^`\\]*$")
_NUM = _re.compile(r"^-?\d+(\.\d+)?$")
SEVERITY_SHACL = {"critical": "Violation", "medium": "Warning", "low": "Info"}


def _ascii_words(s: str) -> list[str]:
    s = _ud.normalize("NFKD", s).encode("ascii", "ignore").decode("ascii")
    return [w for w in _re.split(r"[^A-Za-z0-9]+", s) if w]


def _pascal(s: str) -> str:
    out = "".join(w[:1].upper() + w[1:] for w in _ascii_words(s)) or "Thing"
    return out if out[0].isalpha() else "C" + out


def _camel(s: str) -> str:
    ws_ = _ascii_words(s)
    out = (ws_[0][:1].lower() + ws_[0][1:] + "".join(w[:1].upper() + w[1:] for w in ws_[1:])) if ws_ else "value"
    return out if out[0].isalpha() else "p" + out


def _key(s: str) -> str:
    return "".join(_ascii_words(s)).lower()


def _base(onto) -> str:
    iri = (onto.meta.iri or "").strip()
    if not iri or not _SAFE_IRI.match(iri):
        return "urn:ontoforge:draft:"
    return iri if iri.endswith(("#", "/", ":")) else iri + "#"


def _labels_match(e, iri: str, key: str) -> bool:
    from ..core.onto_model import local_name
    return key and (_key(local_name(iri)) == key or any(_key(v) == key for v in e.labels.values()))


class _Resolver:
    """Entity and attribute names of the sheet -> IRIs of the model when found, otherwise a guessed IRI (with a warning)."""

    def __init__(self, ws: WorkshopState, onto) -> None:
        self.ws, self.onto, self.base = ws, onto, _base(onto)
        self.warnings: list[dict] = []
        self.resolved: list[dict] = []

    def _warn(self, code: str, **params) -> None:
        w = {"code": code, **params}
        if w not in self.warnings:
            self.warnings.append(w)

    def entity(self, c: RuleClause) -> str:
        iri = None
        if c.term_id:
            t = next((x for x in self.ws.glossary if x.id == c.term_id), None)
            if t and t.promoted and t.promoted.iri in self.onto.classes:
                iri = t.promoted.iri
        if iri is None:
            key = _key(c.entity)
            iri = next((i for i, e in self.onto.classes.items() if _labels_match(e, i, key)), None)
        found = iri is not None and bool(_SAFE_IRI.match(iri))
        if not found:
            iri = self.base + _pascal(c.entity)
            self._warn("entity_guessed", name=c.entity, iri=iri)
        self._note("entity", c.entity, iri, found)
        return iri

    def attribute(self, c: RuleClause, cls: str) -> str:
        key = _key(c.attribute)
        cands = [(i, e) for coll in (self.onto.datatype_properties, self.onto.object_properties) for i, e in coll.items()
                 if _labels_match(e, i, key)]
        cands.sort(key=lambda ie: cls not in ie[1].domain)   # a property of the entity's class first
        iri = cands[0][0] if cands and _SAFE_IRI.match(cands[0][0]) else None
        found = iri is not None
        if not found:
            iri = self.base + _camel(c.attribute)
            self._warn("attribute_guessed", name=f"{c.entity}.{c.attribute}", iri=iri)
        self._note("attribute", f"{c.entity}.{c.attribute}", iri, found)
        return iri

    def path(self, a: str, b: str) -> Optional[tuple[str, bool]]:
        """An object property of the model between the two classes: (iri, forward a->b) or None."""
        for i, op in self.onto.object_properties.items():
            if a in op.domain and b in op.range and _SAFE_IRI.match(i):
                return i, True
            if b in op.domain and a in op.range and _SAFE_IRI.match(i):
                return i, False
        return None

    def _note(self, kind: str, text: str, iri: str, found: bool) -> None:
        r = {"kind": kind, "text": text, "iri": iri, "in_model": found}
        if r not in self.resolved:
            self.resolved.append(r)


def _lit(v: str) -> str:
    if _NUM.match(v):
        return v
    return '"' + v.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n").replace("\r", "\\r") + '"'


def _cmp_operand(var: str, v: str) -> str:
    return var if _NUM.match(v) else f"STR({var})"


def _condition(var_e: str, attr: str, c: RuleClause, n: int) -> list[str]:
    v = f"?v{n}"
    op = c.operator
    if op == "is_empty":
        return [f"FILTER NOT EXISTS {{ {var_e} <{attr}> ?any{n} }}"]
    lines = [f"{var_e} <{attr}> {v} ."]
    if op == "is_not_empty":
        return lines
    if op in ("in", "not_in"):
        neg = "NOT " if op == "not_in" else ""
        return lines + [f"FILTER(STR({v}) {neg}IN ({', '.join(_lit(x) for x in c.values)}))"]
    if op in ("contains", "not_contains"):
        neg = "!" if op == "not_contains" else ""
        return lines + [f"FILTER({neg}CONTAINS(LCASE(STR({v})), LCASE({_lit(c.value)})))"]
    sym = {"equals": "=", "not_equals": "!=", "greater_than": ">", "greater_or_equal": ">=", "less_than": "<", "less_or_equal": "<="}[op]
    return lines + [f"FILTER({_cmp_operand(v, c.value)} {sym} {_lit(c.value)})"]


def _turtle_long(s: str) -> str:
    return '"""' + s.replace("\\", "\\\\").replace('"', '\\"') + '"""'


def _turtle_str(s: str) -> str:
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n").replace("\r", "\\r") + '"'


def draft(ws: WorkshopState, onto, x: BusinessRule) -> dict:
    """SHACL (SHACL-SPARQL constraint, or SHACL-AF rule for ``becomes``) and SPARQL drafts of a sheet, marked « to review ».
    Raises ``rule_logic_incomplete`` when the IF or THEN line is not complete."""
    from . import messages, service
    missing = [f for f, c in (("logic.condition", x.logic.condition), ("logic.action", x.logic.action)) if not clause_complete(c)]
    missing += [f"logic.and_conditions[{i}]" for i, c in enumerate(x.logic.and_conditions) if not clause_complete(c)]
    if missing:
        raise service.WorkshopError(409, "rule_logic_incomplete", id=x.code or x.id, missing=missing)
    rs = _Resolver(ws, onto)
    act = x.logic.action
    target = rs.entity(act)   # type: ignore[arg-type]
    vars_: dict[str, str] = {target: "$this"}
    body: list[str] = []
    n = 0
    for c in (x.logic.condition, *x.logic.and_conditions):
        cls = rs.entity(c)   # type: ignore[arg-type]
        if cls not in vars_:
            vars_[cls] = f"?e{len(vars_)}"
            body.append(f"{vars_[cls]} a <{cls}> .")
            p = rs.path(target, cls)
            if p:
                body.append(f"$this <{p[0]}> {vars_[cls]} ." if p[1] else f"{vars_[cls]} <{p[0]}> $this .")
            else:
                body.append(f"# À RELIRE / TO REVIEW: link {vars_[cls]} to $this (no relation found in the model)")
                rs._warn("path_guessed", source=act.entity, target=c.entity)   # type: ignore[union-attr]
        n += 1
        body += _condition(vars_[cls], rs.attribute(c, cls), c, n)   # type: ignore[arg-type]
    attr = rs.attribute(act, target)   # type: ignore[arg-type]
    op = act.operator   # type: ignore[union-attr]
    kind = "inference" if op == "becomes" else "constraint"
    if kind == "inference":
        head = f"$this <{attr}> {_lit(act.value)} ."   # type: ignore[union-attr]
    elif op == "must_equal":
        body.append(f"FILTER NOT EXISTS {{ $this <{attr}> ?a . FILTER({_cmp_operand('?a', act.value)} = {_lit(act.value)}) }}")   # type: ignore[union-attr]
    elif op == "must_not_equal":
        body += [f"$this <{attr}> ?a .", f"FILTER({_cmp_operand('?a', act.value)} = {_lit(act.value)})"]   # type: ignore[union-attr]
    elif op == "must_be_in":
        body += [f"$this <{attr}> ?a .", f"FILTER(STR(?a) NOT IN ({', '.join(_lit(v) for v in act.values)}))"]   # type: ignore[union-attr]
    elif op == "must_be_empty":
        body.append(f"$this <{attr}> ?a .")
    else:   # must_not_be_empty
        body.append(f"FILTER NOT EXISTS {{ $this <{attr}> ?a }}")
    where = "\n".join("    " + b for b in body)
    code = x.code or x.id
    lang = service.lang()
    banner_fr = f"BROUILLON À RELIRE, généré par OntoForge depuis la fiche de règle {code} ; jamais appliqué au modèle."
    banner_en = f"DRAFT TO REVIEW, generated by OntoForge from rule sheet {code}; never applied to the model."
    banner = banner_en if lang == "en" else banner_fr
    if kind == "inference":
        shacl_q = f"CONSTRUCT {{ {head} }}\nWHERE {{\n{where}\n}}"
        sparql = f"# {banner}\nCONSTRUCT {{ {head.replace('$this', '?this')} }}\nWHERE {{\n    ?this a <{target}> .\n{where.replace('$this', '?this')}\n}}"
    else:
        shacl_q = f"SELECT $this\nWHERE {{\n{where}\n}}"
        sparql = f"# {banner}\nSELECT ?this\nWHERE {{\n    ?this a <{target}> .\n{where.replace('$this', '?this')}\n}}"
    if x.severity is None:
        rs._warn("severity_default")
    sev = SEVERITY_SHACL.get(x.severity or "", "Warning")
    shape = rs.base + "rule_" + ("".join(_ascii_words(code)) or "draft")
    msg = x.text or code
    lines = [f"# {banner}", "@prefix sh: <http://www.w3.org/ns/shacl#> .", "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .",
             "@prefix dcterms: <http://purl.org/dc/terms/> .", "", f"<{shape}> a sh:NodeShape ;", f"    sh:targetClass <{target}> ;",
             f"    rdfs:label {_turtle_str(code)} ;", f"    rdfs:comment {_turtle_str(x.because or x.abstract or msg)} ;",
             f"    dcterms:source {_turtle_str(('Rule sheet ' if lang == 'en' else 'Fiche de règle ') + code + (' (to review)' if lang == 'en' else ' (à relire)'))} ;"]
    if kind == "inference":
        lines += ["    sh:rule [", "        a sh:SPARQLRule ;", f"        sh:construct {_turtle_long(shacl_q)} ;", "    ] ."]
    else:
        lines += [f"    sh:severity sh:{sev} ;", "    sh:sparql [", "        a sh:SPARQLConstraint ;", f"        sh:message {_turtle_str(msg)} ;",
                  f"        sh:select {_turtle_long(shacl_q)} ;", "    ] ."]
    warn = [{**w, "message": messages.RULECARD_WARNINGS[w["code"]][1 if lang == "en" else 0].format(**w)} for w in rs.warnings]
    return {"rule_id": code, "internal_id": x.id, "status": "to_review", "applied": False, "kind": kind,
            "label": "To review" if lang == "en" else "À relire", "shacl": "\n".join(lines) + "\n", "sparql": sparql + "\n",
            "resolved": rs.resolved, "warnings": warn}
