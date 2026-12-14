"""Content of the Word / PDF exports of the workshop (L59): a neutral document model built from the project.

Two documents: the Rule Capture Sheet (one rule, or all) and the Data Therapy session report. Nothing here draws anything: the
builders return ``Doc`` objects of plain text that ``exports_docx`` and ``exports_pdf`` render. Text is plain text everywhere
(no markup, no formula, no HTML): the renderers never interpret it. Labels are generic (no domain, no client vocabulary).
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any, Optional, Union

from ..core.project import Project
from . import messages, rulecard
from . import service as svc
from .model import ACTION_OPERATORS, CONDITION_OPERATORS, SEVERITIES, BusinessRule, RuleClause, Session, WorkshopState

MAX_CELL = 4000          # characters kept per cell or paragraph (fields are already bounded to less by the workshop service)
MAX_ROWS = 3000          # rows per table in an export


def safe(v: Any, limit: int = MAX_CELL) -> str:
    """Plain text safe for XML 1.0 and for any renderer: NFC, no control character (but newline and tab), no bidi override."""
    s = unicodedata.normalize("NFC", "" if v is None else str(v)).replace("\r\n", "\n").replace("\r", "\n")
    s = "".join(c for c in s if c in "\n\t" or (unicodedata.category(c) not in ("Cc", "Cs", "Co", "Cf")
                                                or c in "‍‌") and not (0xFDD0 <= ord(c) <= 0xFDEF) and (ord(c) & 0xFFFE) != 0xFFFE)
    return s if len(s) <= limit else s[: limit - 1] + "…"


# ---- model ---------------------------------------------------------------------------------------------------------------

@dataclass
class H:
    level: int
    text: str


@dataclass
class P:
    text: str
    muted: bool = False


@dataclass
class KV:
    pairs: list[tuple[str, str]]


@dataclass
class Table:
    headers: list[str]
    rows: list[list[str]]
    widths: Optional[list[float]] = None      # relative widths
    empty: str = "—"


@dataclass
class Checks:
    label: str
    options: list[tuple[str, bool]]


@dataclass
class Note:
    kind: str       # "draft" | "info" | "warn"
    text: str


@dataclass
class Logic:
    steps: list[tuple[str, str]]   # (keyword, expression)


@dataclass
class PageBreak:
    pass


Block = Union[H, P, KV, Table, Checks, Note, Logic, PageBreak]


@dataclass
class Doc:
    kind: str                       # "rule_sheet" | "session_report"
    lang: str
    title: str
    subtitle: str = ""
    meta: list[tuple[str, str]] = field(default_factory=list)
    draft: bool = False
    blocks: list[Block] = field(default_factory=list)
    filename: str = "export"


# ---- labels --------------------------------------------------------------------------------------------------------------

def _i(lang: str) -> int:
    return 1 if lang == "en" else 0


L: dict[str, tuple[str, str]] = {
    "sheet": ("Fiche de règle", "Rule Capture Sheet"),
    "sheets": ("Fiches de règles", "Rule Capture Sheets"),
    "report": ("Compte rendu Data Therapy", "Data Therapy report"),
    "draft": ("BROUILLON", "DRAFT"),
    "draft_text": ("Fiche incomplète : champs à renseigner", "Incomplete sheet: fields to fill in"),
    "identity": ("Identité", "Identity"),
    "rule_id": ("Identifiant de la règle", "Rule ID"),
    "domain": ("Domaine", "Domain"),
    "ba": ("Analyste métier", "Business Analyst"),
    "expert": ("Expert métier / référent", "Business domain expert / referent"),
    "abstract": ("Résumé", "Abstract"),
    "statement": ("Énoncé métier (le « pourquoi »)", "Business Statement (the “Why”)"),
    "logic": ("Logique de décision (le « SI / ALORS »)", "Decision Logic (the “IF / THEN”)"),
    "if": ("SI (condition)", "IF (condition)"), "and_if": ("ET SI (facultatif)", "AND IF (optional)"), "then": ("ALORS (action)", "THEN (action)"),
    "nologic": ("Logique non renseignée.", "Decision logic not filled in."),
    "sources": ("Sources des données (le « d'où »)", "Data mapping (the “Source”)"),
    "cond_source": ("Source de la condition", "Condition source"), "act_source": ("Source de l'action", "Action source"),
    "matrix_line": ("ligne de la matrice des sources", "source matrix line"),
    "system": ("Système", "System"), "pivot": ("Identifiant pivot", "Pivot identifier"), "owner": ("Responsable des données", "Data owner"),
    "gap": ("Data Gap : les conditions de cette règle ne peuvent être vérifiées dans aucune source connue.",
            "Data Gap: the conditions of this rule cannot be checked against any known source."),
    "just": ("Justification et criticité", "Justification & Criticality"),
    "because": ("Justification métier (parce que)", "Business justification (because)"),
    "impact": ("Impact si la règle n'est pas appliquée", "Impact if not applied"),
    "severity": ("Niveau de sévérité", "Severity level"),
    "classification": ("Classification des données", "Data classification"),
    "remarks": ("Remarques et commentaires", "Remarks & comments"),
    # L64 (SRC-06, D-L64-02) : portée d'une règle
    "rule_scope": ("Portée de la règle", "Rule scope"),
    "sc_runs_in": ("Exécution conseillée", "Advised execution"), "sc_to_choose": ("à choisir", "to choose"),
    "sc_from_sug": ("{v} (suggéré, à confirmer)", "{v} (suggested, to confirm)"), "sc_col": ("Portée", "Scope"),
    "terms": ("Termes du glossaire liés", "Related glossary terms"),
    "provenance": ("Provenance", "Provenance"),
    "none": ("—", "—"),
    "sev_low": ("Faible", "Low"), "sev_medium": ("Moyenne", "Medium"), "sev_critical": ("Critique", "Critical"),
    "toc": ("Sommaire", "Contents"),
    # session report
    "session": ("Séance", "Session"), "project": ("Projet", "Project"), "date": ("Date", "Date"),
    "participants": ("Participants", "Participants"),
    "proj_scope": ("Portée de la projection", "Projection scope"),   # L63 (D-L63-01)
    "scope_strict": ("stricte (éléments de la séance seulement)", "strict (this session's items only)"),
    "scope_wide": ("élargie (avec les éléments sans séance d'origine)", "wide (with items that have no session of origin)"),
    "s_framing": ("Cadrage", "Framing"), "objective": ("Objectif", "Objective"), "scope": ("Périmètre", "Scope"),
    "out_of_scope": ("Hors périmètre", "Out of scope"), "phases": ("Déroulé", "Timeline"),
    "phase": ("Phase", "Phase"), "planned": ("Prévu (min)", "Planned (min)"), "elapsed": ("Passé (min)", "Spent (min)"),
    "first_name": ("Prénom", "First name"), "role": ("Rôle", "Role"),
    "s_glossary": ("Glossaire", "Glossary"), "term": ("Terme", "Term"), "definition": ("Définition", "Definition"),
    "synonyms": ("Synonymes", "Synonyms"), "status": ("Statut", "Status"), "decision": ("Concept ou attribut", "Concept or attribute"),
    "st_heard": ("entendu", "heard"), "st_defined": ("défini", "defined"), "st_validated": ("validé", "validated"),
    "d_concept": ("concept (passeport)", "concept (passport)"), "d_attribute": ("attribut (tampon)", "attribute (stamp)"),
    "s_model": ("Modèle esquissé", "Draft model"), "relations": ("Relations (sujet, verbe, objet)", "Relations (subject, verb, object)"),
    "subject": ("Sujet", "Subject"), "verb": ("Verbe", "Verb"), "object": ("Objet", "Object"),
    "candidates": ("Relations candidates (à confirmer)", "Candidate relations (to confirm)"),
    "concepts": ("Concepts retenus", "Concepts kept"),
    "s_sources": ("Matrice des sources et Data Gaps", "Source matrix and Data Gaps"),
    "concept": ("Concept", "Concept"), "classif": ("Classification", "Classification"), "gaps": ("Manques", "Gaps"),
    "missing_pivot": ("pivot manquant", "missing pivot"), "no_source": ("aucune source", "no source"),
    "unlinked": ("Lignes sans terme du glossaire", "Lines without a glossary term"),
    "data_gaps": ("Règles en Data Gap", "Rules flagged Data Gap"),
    "s_rules": ("Règles métier", "Business rules"), "code": ("Règle", "Rule"), "completeness": ("Complétude", "Completeness"),
    "complete": ("complète", "complete"), "incomplete": ("brouillon", "draft"),
    "responsible": ("Responsable", "Owner"),
    "s_open": ("Points ouverts", "Open points"), "point": ("Point", "Point"), "due": ("Échéance", "Due"),
    "s_decisions": ("Décisions", "Decisions"),
    "dec_resolved": ("Points ouverts résolus", "Open points resolved"), "dec_granularity": ("Arbitrages concept ou attribut", "Concept or attribute rulings"),
    "dec_promoted": ("Éléments portés au modèle", "Elements carried into the model"), "resolution": ("Résolution", "Resolution"),
    "element": ("Élément", "Element"), "kind": ("Nature", "Kind"),
    "s_coverage": ("Couverture des questions de compétence", "Competency question coverage"),
    "question": ("Question", "Question"), "priority": ("Priorité", "Priority"), "level": ("Couverture", "Coverage"),
    "p_must": ("indispensable", "must"), "p_should": ("souhaitable", "should"), "p_later": ("plus tard", "later"),
    "c_full": ("complète", "full"), "c_partial": ("partielle", "partial"), "c_none": ("aucune", "none"),
    "sum_cov": ("{a} sur {b} questions couvertes ; indispensables : {c} sur {d} couvertes en totalité.",
                "{a} of {b} questions covered; must-have: {c} of {d} fully covered."),
    "empty": ("Rien à signaler.", "Nothing to report."),
    "page": ("Page", "Page"), "of": ("sur", "of"),
    "generated": ("Généré par OntoForge", "Generated by OntoForge"),
    "open": ("ouvert", "open"), "resolved": ("résolu", "resolved"), "dropped": ("abandonné", "dropped"),
    "k_class": ("classe", "class"), "k_attribute": ("attribut", "attribute"), "k_relation": ("relation", "relation"),
    "k_enum_value": ("valeur de liste", "list value"), "k_link": ("lien", "link"),
    # L58 (revue scout B1) : désaccords signalés
    "s_disagreements": ("Désaccords et issues", "Disagreements and outcomes"),
    "disagreement": ("Désaccord", "Disagreement"), "reason": ("Motif", "Reason"), "outcome": ("Issue", "Outcome"),
    "dk_same_word": ("même mot, deux définitions", "same word, two definitions"),
    "dk_two_words": ("deux mots, une chose", "two words, one thing"),
    "o_keep_both": ("deux choses distinctes", "two distinct things"), "o_merge": ("un seul sens", "one meaning"),
    "o_open_point": ("point ouvert", "open point"), "other_def": ("autre définition", "other definition"),
    # L60 : déroulé souple, statut de séance, cycle de vie, instantanés
    "disabled": ("désactivée", "disabled"), "instruction": ("Consigne", "Instruction"), "s_status": ("Statut de la séance", "Session status"),
    "closed_on": ("close le {d}", "closed on {d}"), "lifecycle": ("Cycle de vie", "Life cycle"),
    "s_snapshots": ("Instantanés", "Snapshots"), "snap_kind": ("Type", "Type"), "snap_label": ("Libellé", "Label"),
    "snap_at": ("Pris le", "Taken on"), "snap_counts": ("Contenu", "Content"),
    "sk_manual": ("manuel", "manual"), "sk_closing": ("clôture", "closing"),
    # L61 : demandes des participants (jamais de prénom ni de compte)
    "s_requests": ("Demandes des participants", "Participants' requests"), "rq_kind": ("Type", "Type"), "rq_target": ("Sujet", "Subject"),
    "rq_text": ("Texte", "Text"), "rq_at": ("Heure", "Time"),
    "rk_pause": ("pause", "break"), "rk_resume": ("reprise", "resume"), "rk_clarification": ("clarification", "clarification"),
    "rk_raise_hand": ("main levée", "raised hand"),
    "rs_open": ("en attente", "waiting"), "rs_acknowledged": ("prise en compte", "acknowledged"), "rs_done": ("traitée", "done"),
    "rs_dismissed": ("écartée", "dismissed"), "rs_cancelled": ("annulée par son auteur", "cancelled by its author"),
    "rt_term": ("terme", "term"), "rt_note": ("post-it", "sticky note"), "rt_group": ("groupe", "group"), "rt_rule": ("règle", "rule"),
    "rq_free": ("sujet libre", "free subject"),
    "rq_sum": ("{n} demande(s) : {k}. Statuts : {st}.", "{n} request(s): {k}. Statuses: {st}."),
    "snap_counts_v": ("{n} post-it, {g} groupes, {l} liens, {t} termes, {r} règles", "{n} notes, {g} groups, {l} links, {t} terms, {r} rules"),
}

OPS: dict[str, tuple[str, str]] = {
    "equals": ("égale", "equals"), "not_equals": ("est différent de", "does not equal"), "contains": ("contient", "contains"),
    "not_contains": ("ne contient pas", "does not contain"), "in": ("est dans", "is in"), "not_in": ("n'est pas dans", "is not in"),
    "greater_than": ("est supérieur à", "is greater than"), "greater_or_equal": ("est supérieur ou égal à", "is greater than or equal to"),
    "less_than": ("est inférieur à", "is less than"), "less_or_equal": ("est inférieur ou égal à", "is less than or equal to"),
    "is_empty": ("est vide", "is empty"), "is_not_empty": ("n'est pas vide", "is not empty"),
    "becomes": ("devient", "becomes"), "must_equal": ("doit égaler", "must equal"), "must_not_equal": ("ne doit pas égaler", "must not equal"),
    "must_be_in": ("doit être dans", "must be in"), "must_be_empty": ("doit être vide", "must be empty"),
    "must_not_be_empty": ("ne doit pas être vide", "must not be empty"),
}


def t(lang: str, key: str, **kw: Any) -> str:
    s = L[key][_i(lang)]
    return s.format(**kw) if kw else s


def _clause_text(lang: str, c: Optional[RuleClause]) -> str:
    """``Entity . attribute — operator — value`` as on the sheet; empty clause gives an empty string."""
    if c is None or not (c.entity or c.attribute or c.operator):
        return ""
    op = OPS.get(c.operator, (c.operator, c.operator))[_i(lang)]
    head = f"{c.entity} . {c.attribute}".strip(" .")
    if c.operator in rulecard.NO_VALUE_OPERATORS:
        tail = ""
    elif c.operator in rulecard.LIST_OPERATORS:
        tail = "[" + ", ".join(c.values) + "]"
    else:
        tail = c.value
    return safe(" — ".join(x for x in (head, op, tail) if x))


def _levels(ws: WorkshopState, lang: str) -> list[tuple[str, str]]:
    i = _i(lang)
    return [(lv.id, lv.label or messages.CLASSIFICATION_LABELS.get(lv.id, (lv.id, lv.id))[i]) for lv in ws.settings.classification_levels]


def _missing_labels(lang: str, missing: list[str]) -> list[str]:
    names = {"code": "rule_id", "domain": "domain", "business_analyst": "ba", "domain_expert": "expert", "abstract": "abstract",
             "text": "statement", "logic.condition": "if", "logic.action": "then", "because": "because",
             "condition_source": "cond_source", "action_source": "act_source", "impact": "impact", "severity": "severity",
             "classification": "classification"}
    out = []
    for m in missing:
        if m.startswith("logic.and_conditions"):
            out.append(t(lang, "and_if"))
        else:
            out.append(re.sub(r"\s*\(.*$", "", t(lang, names[m])) if m in names else m)
    return out


def _source_block(ws: WorkshopState, lang: str, label: str, text: str, sid: Optional[str]) -> list[tuple[str, str]]:
    pairs = [(label, safe(text) or t(lang, "none"))]
    d = next((x for x in ws.data_sources if x.id == sid), None) if sid else None
    if d:
        bits = [f"{t(lang, 'concept')} : {d.concept}", f"{t(lang, 'system')} : {d.system or '—'}", f"{t(lang, 'pivot')} : {d.pivot_id or '—'}"]
        if d.owner:
            bits.append(f"{t(lang, 'owner')} : {d.owner}")
        pairs.append((t(lang, "matrix_line"), safe(" ; ".join(bits))))
    return pairs


# ---- Rule Capture Sheet ---------------------------------------------------------------------------------------------------

def rule_blocks(ws: WorkshopState, x: BusinessRule, lang: str, level: int = 1, heading: bool = True) -> tuple[list[Block], bool]:
    """Blocks of one sheet and whether it is a draft. ``level``: heading level of the sheet title (1 alone, 2 in a bundle)."""
    comp = rulecard.completeness(x)
    draft = comp["status"] == "incomplete"
    ident = safe(x.code or x.id)
    blocks: list[Block] = [H(level, f"{t(lang, 'sheet')} · {ident}")] if heading else []
    if draft:
        blocks.append(Note("draft", f"{t(lang, 'draft')} — {t(lang, 'draft_text')} : " + ", ".join(_missing_labels(lang, comp["missing"]))))
    blocks.append(KV([(t(lang, "rule_id"), ident), (t(lang, "domain"), safe(x.domain) or "—"), (t(lang, "ba"), safe(x.business_analyst) or "—"),
                      (t(lang, "expert"), safe(x.domain_expert) or "—")]))
    blocks += [H(level + 1, t(lang, "abstract")), P(safe(x.abstract) or "—")]
    blocks += [H(level + 1, t(lang, "statement")), P(safe(x.text) or "—")]
    blocks.append(H(level + 1, t(lang, "logic")))
    steps: list[tuple[str, str]] = []
    if x.logic.condition:
        steps.append((t(lang, "if"), _clause_text(lang, x.logic.condition)))
    steps += [(t(lang, "and_if"), _clause_text(lang, c)) for c in x.logic.and_conditions]
    if x.logic.action:
        steps.append((t(lang, "then"), _clause_text(lang, x.logic.action)))
    blocks.append(Logic([(k, v or "…") for k, v in steps]) if steps else P(t(lang, "nologic"), muted=True))
    blocks.append(H(level + 1, t(lang, "sources")))
    pairs = _source_block(ws, lang, t(lang, "cond_source"), x.condition_source, x.condition_source_id)
    pairs += _source_block(ws, lang, t(lang, "act_source"), x.action_source, x.action_source_id)
    blocks.append(KV(pairs))
    if rulecard.data_gap(ws, x):
        blocks.append(Note("warn", t(lang, "gap")))
    blocks.append(H(level + 1, t(lang, "just")))
    blocks.append(KV([(t(lang, "because"), safe(x.because) or "—"), (t(lang, "impact"), safe(x.impact) or "—")]))
    sev = {"low": t(lang, "sev_low"), "medium": t(lang, "sev_medium"), "critical": t(lang, "sev_critical")}
    blocks.append(Checks(t(lang, "severity"), [(sev[s], x.severity == s) for s in SEVERITIES]))
    blocks.append(Checks(t(lang, "classification"), [(lab, x.classification == lid) for lid, lab in _levels(ws, lang)]))
    blocks += _scope_blocks(ws, x, lang, level)
    blocks += [H(level + 1, t(lang, "remarks")), P(safe(x.remarks) or "—")]
    terms = {g.id: g.term for g in ws.glossary}
    related = [terms[i] for i in x.related_terms if i in terms]
    if related:
        blocks.append(KV([(t(lang, "terms"), safe(", ".join(related)))]))
    return blocks, draft


def _scope_word(lang: str, v: Optional[str]) -> str:
    return messages.SCOPE_LABELS[v][_i(lang)] if v else t(lang, "sc_to_choose")


def scope_text(ws: WorkshopState, x: BusinessRule, lang: str) -> str:
    """Short form for a table cell: « nature ; data needed », a value left unchosen shown as suggested."""
    sug = rulecard.suggest_scope(ws, x)
    out = []
    for k in ("nature", "context"):
        v = getattr(x.scope, k)
        out.append(_scope_word(lang, v) if v else (t(lang, "sc_from_sug", v=_scope_word(lang, sug[k])) if sug[k] else t(lang, "sc_to_choose")))
    return " ; ".join(out)


def _scope_blocks(ws: WorkshopState, x: BusinessRule, lang: str, level: int) -> list[Block]:
    """L64 (SRC-06): one compact table (a complete sheet still fits on one page): the two axes (the person's choice, or the
    suggestion marked « to confirm ») and where the rule should run. The reasons of the suggestion stay in the RuleCard JSON."""
    i = _i(lang)
    sug = rulecard.suggest_scope(ws, x)
    context = x.scope.context or sug["context"]
    runs = "—" if context is None else messages.SCOPE_RUNS_IN_SHORT["connector" if context == "batch" else "post_load_query"][i]
    return [KV([(t(lang, "rule_scope"), safe(scope_text(ws, x, lang))), (t(lang, "sc_runs_in"), runs)])]


def rule_sheet(p: Project, rule_id: Optional[str], lang: str) -> Doc:
    """One sheet (``rule_id``) or all of them (None: one after the other, a page break between)."""
    ws = p.workshop or WorkshopState()
    if rule_id is not None:
        x = svc.find(ws.rules, rule_id, "rule_not_found")
        blocks, draft = rule_blocks(ws, x, lang, heading=False)
        return Doc("rule_sheet", lang, t(lang, "sheet"), safe(x.code or x.id), [(t(lang, "project"), safe(p.name))], draft, blocks,
                   filename=f"{t(lang, 'sheet')}-{x.code or x.id}")
    rules = ws.rules[:MAX_ROWS]
    blocks = []
    any_draft = False
    rows = []
    for r in rules:
        c = rulecard.completeness(r)
        rows.append([safe(r.code or r.id), safe(r.text, 200), t(lang, "complete" if c["status"] == "complete" else "incomplete")])
        any_draft = any_draft or c["status"] == "incomplete"
    blocks.append(H(1, t(lang, "sheets")))
    blocks.append(Table([t(lang, "code"), t(lang, "statement").split(" (")[0], t(lang, "completeness")], rows, [1, 5, 1.5]))
    for r in rules:
        blocks.append(PageBreak())
        b, _ = rule_blocks(ws, r, lang, level=1)
        blocks += b
    return Doc("rule_sheet", lang, t(lang, "sheets"), safe(p.name), [(t(lang, "project"), safe(p.name))], any_draft, blocks,
               filename=f"{t(lang, 'sheets')}-{p.name}")


# ---- session report -------------------------------------------------------------------------------------------------------

def _mine(item_session: Optional[str], sid: str, scope: str, strict: bool = False) -> bool:
    """L63 (D-L63-01): a strict session reports its own items only; otherwise items without a session are included (L62)."""
    return scope == "project" or item_session == sid or (not strict and item_session in (None, ""))


def session_report(p: Project, sid: str, lang: str, scope: str = "session") -> Doc:
    ws = p.workshop or WorkshopState()
    s: Session = svc.find(ws.sessions, sid, "session_not_found")
    i = _i(lang)
    strict = s.strict_scope
    sel = lambda items: [x for x in items if _mine(x.origin.session_id, sid, scope, strict)][:MAX_ROWS]   # noqa: E731
    terms = sel(ws.glossary)
    questions = sel(ws.questions)
    opens = sel(ws.open_points)
    rules = sel(ws.rules)
    by_id = {g.id: g.term for g in ws.glossary}
    b: list[Block] = []
    roles = {r: messages.FRAMEWORK_ROLE_LABELS[r][i] for r in messages.FRAMEWORK_ROLE_LABELS}

    # 1 framing
    b.append(H(1, f"1. {t(lang, 's_framing')}"))
    b.append(KV([(t(lang, "objective"), safe(s.objective) or "—"), (t(lang, "scope"), safe(s.scope) or "—"),
                 (t(lang, "out_of_scope"), safe(s.out_of_scope) or "—")]))
    if s.participants:
        b.append(H(2, t(lang, "participants")))
        b.append(Table([t(lang, "first_name"), t(lang, "role")],
                       [[safe(x.first_name), safe(" · ".join(v for v in (x.role, roles.get(x.framework_role or "", "")) if v)) or "—"]
                        for x in s.participants], [2, 4]))
    st = messages.SESSION_STATUS_LABELS[s.status][i]
    if s.status == "closed" and s.closed_at:
        st = t(lang, "closed_on", d=s.closed_at[:10])
    b.append(KV([(t(lang, "s_status"), st), (t(lang, "proj_scope"), t(lang, "scope_strict" if strict else "scope_wide"))]))   # L63
    if s.agenda:   # L60 : le déroulé suit l'agenda de la séance (ordre, libellés, phases désactivées, consignes)
        b.append(H(2, t(lang, "phases")))
        rows = []
        for a in s.agenda:
            tm = s.timers.get(a.id)
            name = safe(svc.phase_label(s, a.id, lang)) + ("" if a.enabled else f" ({t(lang, 'disabled')})")
            if a.instruction:
                name += f" · {t(lang, 'instruction')} : {safe(a.instruction, 300)}"
            rows.append([name, str(a.planned_min), str(round((tm.elapsed_s if tm else 0) / 60))])
        b.append(Table([t(lang, "phase"), t(lang, "planned"), t(lang, "elapsed")], rows, [4, 1.5, 1.5]))

    # 2 glossary
    b.append(H(1, f"2. {t(lang, 's_glossary')}"))
    rows = []
    lc = s.lifecycle_enabled   # L60 : colonne « Cycle de vie » seulement si l'option de la séance est active
    for g in terms:
        dec = g.granularity.decision if g.granularity else None
        row = [safe(g.term), safe(g.definition) or "—", safe(", ".join(g.synonyms)) or "—", t(lang, f"st_{g.status}"),
               t(lang, f"d_{dec}") if dec else "—"]
        if lc:
            row.append(safe(" → ".join(x.label for x in g.lifecycle.states), 300) if g.lifecycle and g.lifecycle.states else "—")
        rows.append(row)
    head = [t(lang, "term"), t(lang, "definition"), t(lang, "synonyms"), t(lang, "status"), t(lang, "decision")]
    b.append(Table(head + ([t(lang, "lifecycle")] if lc else []), rows, [1.6, 4, 1.6, 1.1, 1.6] + ([2] if lc else [])))

    # 3 draft model
    b.append(H(1, f"3. {t(lang, 's_model')}"))
    cmap = svc.concept_map(p, s, only_session=strict and scope != "project")   # L63 : séance stricte, ses termes seulement
    names = {n["id"]: n["label"] for n in cmap["nodes"]}
    if cmap["nodes"]:
        b.append(P(f"{t(lang, 'concepts')} : " + safe(", ".join(n["label"] for n in cmap["nodes"]))))
    b.append(H(2, t(lang, "relations")))
    b.append(Table([t(lang, "subject"), t(lang, "verb"), t(lang, "object")],
                   [[safe(names.get(e["from"], "")), safe(e["label"]), safe(names.get(e["to"], ""))] for e in cmap["edges"]], [3, 3, 3]))
    cand = [g for g in ws.glossary if g.candidate and (scope == "project" or _mine(g.origin.session_id, sid, scope, strict))]
    if cand:
        b.append(H(2, t(lang, "candidates")))
        b.append(Table([t(lang, "subject"), t(lang, "verb"), t(lang, "object")],
                       [[safe(by_id.get(g.candidate.domain_term, "")), safe(g.term), safe(by_id.get(g.candidate.range_term, ""))] for g in cand],
                       [3, 3, 3]))

    # 4 sources and Data Gaps
    b.append(H(1, f"4. {t(lang, 's_sources')}"))
    mx = svc.source_matrix(p)
    lv = dict(_levels(ws, lang))
    rows = []
    for r in mx["rows"]:
        if not r["sources"]:
            rows.append([safe(r["concept"]), "—", "—", "—", "—", t(lang, "no_source")])
        for d in r["sources"]:
            gaps = [t(lang, "missing_pivot")] if not d["pivot_id"] else []
            rows.append([safe(r["concept"]), safe(d["system"]) or "—", safe(d["pivot_id"]) or "—", safe(d["owner"]) or "—",
                         lv.get(d["classification"] or "", "—"), safe(", ".join(gaps)) or "—"])
    b.append(Table([t(lang, "concept"), t(lang, "system"), t(lang, "pivot"), t(lang, "owner"), t(lang, "classif"), t(lang, "gaps")], rows,
                   [2, 1.6, 1.6, 1.6, 1.4, 1.6]))
    if mx["unlinked"]:
        b.append(H(2, t(lang, "unlinked")))
        b.append(Table([t(lang, "concept"), t(lang, "system"), t(lang, "pivot")],
                       [[safe(d["concept"]), safe(d["system"]) or "—", safe(d["pivot_id"]) or "—"] for d in mx["unlinked"]], [3, 3, 3]))
    b.append(H(2, t(lang, "data_gaps")))
    b.append(Table([t(lang, "code"), t(lang, "statement").split(" (")[0]], [[safe(g["rule_id"]), safe(g["text"], 300)] for g in mx["data_gaps"]], [1.2, 6]))

    # 5 rules
    b.append(H(1, f"5. {t(lang, 's_rules')}"))
    rows = []
    for r in rules:
        c = rulecard.completeness(r)
        rows.append([safe(r.code or r.id), safe(r.text, 400), safe(_clause_text(lang, r.logic.condition)) or "—",
                     safe(_clause_text(lang, r.logic.action)) or "—", safe(scope_text(ws, r, lang)),
                     t(lang, "complete" if c["status"] == "complete" else "incomplete")])
    b.append(Table([t(lang, "code"), t(lang, "statement").split(" (")[0], t(lang, "if"), t(lang, "then"), t(lang, "sc_col"), t(lang, "completeness")],
                   rows, [1, 2.6, 2.2, 2.2, 2, 1.6]))

    # 6 open points
    b.append(H(1, f"6. {t(lang, 's_open')}"))
    b.append(Table([t(lang, "point"), t(lang, "responsible"),
                    t(lang, "status"), t(lang, "due")],
                   [[safe(o.text), safe(o.owner) or "—", t(lang, o.status), safe(o.due) or "—"] for o in opens if o.status == "open"], [5, 2, 1.2, 1.6]))

    # 7 decisions
    b.append(H(1, f"7. {t(lang, 's_decisions')}"))
    b.append(H(2, t(lang, "dec_resolved")))
    b.append(Table([t(lang, "point"), t(lang, "resolution")],
                   [[safe(o.text), safe(o.resolution) or "—"] for o in opens if o.status == "resolved"], [4, 5]))
    b.append(H(2, t(lang, "dec_granularity")))
    b.append(Table([t(lang, "term"), t(lang, "decision")],
                   [[safe(g.term), t(lang, f"d_{g.granularity.decision}") + (f" → {safe(by_id.get(g.granularity.attribute_of or '', ''))}"
                                                                          if g.granularity.decision == "attribute" and g.granularity.attribute_of in by_id else "")]
                    for g in terms if g.granularity and g.granularity.decision], [4, 5]))
    b.append(H(2, t(lang, "dec_promoted")))
    prom = [g for g in terms if g.promoted and svc.promotion_state(p.onto, g.promoted) == "active"]
    b.append(Table([t(lang, "term"), t(lang, "kind")], [[safe(g.term), t(lang, f"k_{g.promoted.kind}")] for g in prom], [5, 3]))

    # 8 coverage
    b.append(H(1, f"8. {t(lang, 's_coverage')}"))
    cov = svc.coverage(p)
    cq = {c["id"]: c for c in cov["questions"]}
    sm = cov["summary"]
    if sm["total"]:
        b.append(P(t(lang, "sum_cov", a=sm["covered"], b=sm["total"], c=sm["must_full"], d=sm["must_total"])))
    b.append(Table([t(lang, "priority"), t(lang, "question"), t(lang, "level")],
                   [[t(lang, f"p_{q.priority}"), safe(q.text, 600), t(lang, f"c_{cq[q.id]['level']}")] for q in questions if q.id in cq], [1.3, 6, 1.3]))

    # 9 disagreements (L58, revue scout B1) : entendus et signalés, tranchés ou non
    b.append(H(1, f"9. {t(lang, 's_disagreements')}"))
    ops = {o.id: o for o in ws.open_points}
    rows = []
    for d in [x for x in ws.disagreements if _mine(x.session_id, sid, scope, strict)][:MAX_ROWS]:
        a = by_id.get(d.term_id or "", d.term_text)
        z = by_id.get(d.other_term_id or "", d.other_term_text)
        what = f"« {a} » / « {z} »" if d.kind == "two_words" else f"« {a} »"
        detail = d.reason
        if d.kind == "same_word" and d.definition:
            detail = (detail + " · " if detail else "") + f"{t(lang, 'other_def')} : {d.definition}"
        if d.status == "resolved" and d.outcome:
            issue = t(lang, f"o_{d.outcome}")
            if d.outcome == "open_point" and d.open_point_id in ops:
                issue += f" : {ops[d.open_point_id].text}"
        else:
            issue = t(lang, "open")
        rows.append([safe(what), t(lang, f"dk_{d.kind}"), safe(detail, 400) or "—", safe(issue, 300)])
    b.append(Table([t(lang, "disagreement"), t(lang, "kind"), t(lang, "reason"), t(lang, "outcome")], rows, [2.6, 1.8, 3, 2.4]))

    # 10 snapshots (L60, D-L58-05)
    from . import snapshots as sn
    b.append(H(1, f"10. {t(lang, 's_snapshots')}"))
    b.append(Table([t(lang, "snap_kind"), t(lang, "snap_label"), t(lang, "snap_at"), t(lang, "snap_counts")],
                   [[t(lang, f"sk_{x.kind}"), safe(x.label) or "—", x.taken_at[:16].replace("T", " "),
                     t(lang, "snap_counts_v", n=x.counts.notes, g=x.counts.groups, l=x.counts.links, t=x.counts.terms, r=x.counts.rules)]
                    for x in sn.load(p.id).snapshots if x.session_id == s.id][:MAX_ROWS], [1.4, 2.6, 2, 4]))

    # 11 participants' requests (L61, D-L61-06) : nombres et liste, cible en libellé, jamais de prénom ni de compte
    from . import requests as rq
    b.append(H(1, f"11. {t(lang, 's_requests')}"))
    reqs = sorted((x for x in rq.load(p.id).requests if x.session_id == s.id), key=lambda x: (x.created_at, x.id))
    if reqs:
        kinds: dict[str, int] = {}
        stats: dict[str, int] = {}
        for x in reqs:
            k = "rk_resume" if x.resume else f"rk_{x.kind}"
            kinds[k] = kinds.get(k, 0) + 1
            st_k = "rs_cancelled" if x.cancelled else f"rs_{x.status}"
            stats[st_k] = stats.get(st_k, 0) + 1
        b.append(P(t(lang, "rq_sum", n=len(reqs), k=", ".join(f"{t(lang, k)} {v}" for k, v in kinds.items()),
                     st=", ".join(f"{t(lang, k)} {v}" for k, v in stats.items()))))
    rows = []
    for x in reqs[:MAX_ROWS]:
        tg = rq.fresh_target(p.id, ws, x)
        subject = f"{t(lang, 'rt_' + tg['kind'])} : {safe(tg['label'], 120)}" if tg else t(lang, "rq_free")
        rows.append([t(lang, "rk_resume" if x.resume else f"rk_{x.kind}"), subject, safe(x.text, 120) or "—",
                     t(lang, "rs_cancelled" if x.cancelled else f"rs_{x.status}"), x.created_at[11:16]])
    b.append(Table([t(lang, "rq_kind"), t(lang, "rq_target"), t(lang, "rq_text"), t(lang, "status"), t(lang, "rq_at")], rows,
                   [1.5, 2.8, 3, 1.8, 1]))

    date = s.date or ""
    meta = [(t(lang, "project"), safe(p.name)), (t(lang, "session"), safe(s.title))]
    if date:
        meta.append((t(lang, "date"), date))
    return Doc("session_report", lang, t(lang, "report"), safe(s.title), meta, False, b, filename=f"{t(lang, 'report')}-{s.title}")
