"""Workshop (business discovery session) data kept in the project (L56, D-L56-01).

Everything here is optional on ``Project``: a project saved before L56 has no ``workshop`` key and loads unchanged.
Nothing in this module writes OWL: promotion goes through ``editing.ops.apply_ops`` (see ``workshop.service.promote``).
"""
from __future__ import annotations

from typing import Any, Literal, Optional

from pydantic import BaseModel, Field, model_validator

# Data Therapy run (D-L58-03, D-L58-04): framing, the four phases of the framework, wrap-up; planned minutes (playbook: 45, 30,
# 30, 45 for phases 1 to 4; framing and wrap-up keep their L56 durations).
PHASES: tuple[str, ...] = ("framing", "discovery", "draft_modeling", "source_mapping", "rules_capture", "wrap_up")
PHASE_MINUTES: dict[str, int] = {"framing": 15, "discovery": 45, "draft_modeling": 30, "source_mapping": 30, "rules_capture": 45,
                                 "wrap_up": 20}
# L56/L57 phases -> Data Therapy phases (migration on load, and accepted on input for older clients). ``prioritization`` goes to
# phase 1, where the competency questions live (Jerem's decision, 06/12).
LEGACY_PHASES: dict[str, str] = {"glossary": "discovery", "use_cases": "discovery", "entities": "draft_modeling",
                                 "examples": "rules_capture", "rules": "rules_capture", "prioritization": "discovery"}
BREAK_EVERY_MIN = 45   # playbook: a 5-minute break suggested every 45 minutes
BREAK_MIN = 5


def canon_phase(value: Any) -> Any:
    """Phase id as stored: a legacy L56/L57 id is mapped to its Data Therapy phase; anything else is returned unchanged."""
    return LEGACY_PHASES.get(value, value) if isinstance(value, str) else value


def _migrate_timers(timers: Any) -> Any:
    """Legacy per-phase timers merged into the new phases: elapsed seconds add up, planned minutes take the new default."""
    if not isinstance(timers, dict) or not any(k in LEGACY_PHASES for k in timers):
        return timers
    out: dict[str, dict] = {}
    for k, v in timers.items():
        nk = canon_phase(k)
        el = v.get("elapsed_s", 0) if isinstance(v, dict) else 0
        cur = out.setdefault(nk, {"planned_min": PHASE_MINUTES.get(nk, 30), "elapsed_s": 0})
        cur["elapsed_s"] += el if isinstance(el, int) else 0
        if nk == k and isinstance(v, dict) and "planned_min" in v:   # a phase kept as is keeps its planned minutes
            cur["planned_min"] = v["planned_min"]
    return out


Phase = Literal["framing", "discovery", "draft_modeling", "source_mapping", "rules_capture", "wrap_up"]
TermStatus = Literal["heard", "defined", "validated"]
Priority = Literal["must", "should", "later"]
OpenPointStatus = Literal["open", "resolved", "dropped"]
RuleCategory = Literal["mandatory", "unique", "closed_list", "format", "range", "other"]
PromotionKind = Literal["class", "attribute", "relation", "enum_value", "link"]
FocusKind = Literal["term", "question", "open_point", "rule", "disagreement"]


# Participant roles of the Data Therapy framework (L58); « facilitator » is the BA running the session.
FRAMEWORK_ROLES: tuple[str, ...] = ("domain_expert", "data_owner", "neophyte", "semantic_bridge", "facilitator")
FrameworkRole = Literal["domain_expert", "data_owner", "neophyte", "semantic_bridge", "facilitator"]


class Participant(BaseModel):
    """First name and role only (no surname, no company, no contact detail)."""
    id: str
    first_name: str
    role: str = ""
    framework_role: Optional[FrameworkRole] = None  # L58 : rôle du framework Data Therapy (facultatif)


class PhaseTimer(BaseModel):
    planned_min: int
    elapsed_s: int = 0  # time already spent in the phase (closed periods)


class Focus(BaseModel):
    """Item under discussion, shown in large on the projected view. L58 (« Demander au groupe ») : ``kind: disagreement``
    (a reported disagreement), or ``kind: term`` with ``other_id`` (two words shown side by side)."""
    kind: FocusKind
    id: str
    other_id: Optional[str] = None


class KrakieSettings(BaseModel):
    """D-L57-02/03: Krakie, virtual colleague of the session. ``silent``: nothing; ``discreet``: the scribe's desk only;
    ``active``: also bubbles on the projected screen. The facilitator role is off by default."""
    volume: Literal["silent", "discreet", "active"] = "discreet"
    facilitator: bool = False


class Session(BaseModel):
    id: str
    title: str
    objective: str = ""
    scope: str = ""
    out_of_scope: str = ""
    date: Optional[str] = None  # YYYY-MM-DD
    phase: Phase = "framing"
    phase_started_at: Optional[str] = None  # ISO 8601 UTC; None = timer stopped
    timers: dict[str, PhaseTimer] = Field(default_factory=dict)  # phase -> timer
    participants: list[Participant] = Field(default_factory=list)
    focus: Optional[Focus] = None
    show_reactions: bool = False  # D-L57-04 : totaux des réactions visibles de tous (participants, écran projeté) ; sinon scribe seul
    dots_per_person: int = 3  # D-L58-01 : gommettes par personne et par phase, réglables par le BA
    krakie: KrakieSettings = Field(default_factory=KrakieSettings)  # L58 : volume et rôle animateur de Krakie
    created_at: str
    updated_at: str
    created_by: Optional[str] = None

    @model_validator(mode="before")
    @classmethod
    def _legacy(cls, data: Any) -> Any:
        """L58 migration: a session saved with the L56/L57 phases loads with the Data Therapy phases."""
        if isinstance(data, dict) and (data.get("phase") in LEGACY_PHASES or any(k in LEGACY_PHASES for k in (data.get("timers") or {}))):
            data = {**data, "phase": canon_phase(data.get("phase")), "timers": _migrate_timers(data.get("timers"))}
        return data


class Origin(BaseModel):
    """Where an item comes from: session, phase, who said it (first name or role, free text), when."""
    session_id: Optional[str] = None
    phase: Optional[Phase] = None
    author: str = ""
    at: Optional[str] = None

    @model_validator(mode="before")
    @classmethod
    def _legacy(cls, data: Any) -> Any:
        if isinstance(data, dict) and data.get("phase") in LEGACY_PHASES:
            data = {**data, "phase": canon_phase(data["phase"])}
        return data


class SourceRef(BaseModel):
    """L58 provenance: the whiteboard note, group or link an item comes from (readable and kept after the board changes)."""
    kind: Literal["note", "group", "link"]
    id: str
    text: str = ""                       # note text, group name or link label at the time of the handover
    author: str = ""                     # « Krakie », or the first name given by the participant (never a login)
    accepted_by: Optional[str] = None    # Krakie's notes: the scribe who accepted them (« proposé par Krakie, accepté par… »)


class Candidate(BaseModel):
    """L58: a link of the whiteboard turned into a relation candidate between two glossary terms."""
    kind: Literal["relation"] = "relation"
    domain_term: str
    range_term: str


class Promotion(BaseModel):
    """Link from a glossary term to the ontology element created (or linked) from it."""
    kind: PromotionKind
    iri: str  # created entity; for enum_value: the datatype property holding the closed list
    value: Optional[str] = None  # enum_value only: the literal added to the list
    at: str
    by: Optional[str] = None


class Granularity(BaseModel):
    """L58, « passeport ou tampon » (phase 1): the two golden questions and the group's decision.
    ``lifecycle``: does the thing have its own life cycle or history? ``independent_links``: can it link to several other
    things on its own? ``attribute_of``: for a stamp, the term (passport) it describes."""
    lifecycle: Optional[bool] = None
    independent_links: Optional[bool] = None
    decision: Optional[Literal["concept", "attribute"]] = None
    attribute_of: Optional[str] = None


class GlossaryTerm(BaseModel):
    id: str
    term: str
    definition: str = ""
    synonyms: list[str] = Field(default_factory=list)
    example: str = ""
    counter_example: str = ""  # L57 : contre-exemple (phase « Exemples »)
    not_confused_with: str = ""
    status: TermStatus = "heard"
    origin: Origin = Field(default_factory=Origin)
    sources: list[SourceRef] = Field(default_factory=list)  # L58 : post-it, groupe ou trait d'origine
    candidate: Optional[Candidate] = None  # L58 : relation candidate née d'un trait du tableau
    granularity: Optional[Granularity] = None  # L58 : test « passeport ou tampon »
    promoted: Optional[Promotion] = None
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class CompetencyQuestion(BaseModel):
    id: str
    text: str
    sample_answer: str = ""
    priority: Priority = "should"
    use_case: str = ""
    origin: Origin = Field(default_factory=Origin)
    sources: list[SourceRef] = Field(default_factory=list)  # L58 : post-it, groupe ou trait d'origine
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class OpenPoint(BaseModel):
    id: str
    text: str
    owner: str = ""
    status: OpenPointStatus = "open"
    resolution: str = ""
    due: Optional[str] = None  # L58 : échéance (YYYY-MM-DD), par exemple d'un désaccord laissé ouvert
    related_terms: list[str] = Field(default_factory=list)  # L58 : termes en désaccord (posé par le serveur)
    origin: Origin = Field(default_factory=Origin)
    sources: list[SourceRef] = Field(default_factory=list)  # L58 : post-it, groupe ou trait d'origine
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class RuleAbout(BaseModel):
    """L57: the term or question a rule is about (rule, example, question trio of Example Mapping)."""
    kind: Literal["term", "question"]
    id: str


# L58, Rule Capture Sheet (generic, no domain vocabulary). Operators of a clause: conditions (IF, AND IF) and action (THEN).
CONDITION_OPERATORS: tuple[str, ...] = ("equals", "not_equals", "contains", "not_contains", "in", "not_in", "greater_than",
                                         "greater_or_equal", "less_than", "less_or_equal", "is_empty", "is_not_empty")
ACTION_OPERATORS: tuple[str, ...] = ("becomes", "must_equal", "must_not_equal", "must_be_in", "must_be_empty", "must_not_be_empty")
NO_VALUE_OPERATORS: frozenset[str] = frozenset({"is_empty", "is_not_empty", "must_be_empty", "must_not_be_empty"})
LIST_OPERATORS: frozenset[str] = frozenset({"in", "not_in", "must_be_in"})
SEVERITIES: tuple[str, ...] = ("low", "medium", "critical")
Severity = Literal["low", "medium", "critical"]


class RuleClause(BaseModel):
    """One line of the decision logic: ``entity.attribute operator value`` (``values`` for in / not_in / must_be_in;
    nothing for the emptiness operators). ``term_id``: the glossary term the entity stands for (optional)."""
    entity: str = ""
    attribute: str = ""
    operator: str = ""
    value: str = ""
    values: list[str] = Field(default_factory=list)
    term_id: Optional[str] = None


class RuleLogic(BaseModel):
    """IF condition, optional AND IF conditions, THEN action."""
    condition: Optional[RuleClause] = None
    and_conditions: list[RuleClause] = Field(default_factory=list)
    action: Optional[RuleClause] = None


class BusinessRule(BaseModel):
    """Business rule as a Rule Capture Sheet (L58). ``text`` is the statement « for a newcomer » (the plain-words rule of
    L56/L57): a rule saved before L58 loads as an incomplete sheet. Nothing here writes the model: the SHACL / SPARQL draft
    is text to review (``workshop.rulecard``)."""
    id: str
    text: str
    code: str = ""                       # Rule ID shown on the sheet (« BR-001 », given at creation, editable, unique)
    domain: str = ""
    business_analyst: str = ""           # first name or role, no contact detail
    domain_expert: str = ""              # business domain expert / referent: first name or role
    abstract: str = ""
    logic: RuleLogic = Field(default_factory=RuleLogic)
    because: str = ""                    # business justification (« PARCE QUE »)
    condition_source: str = ""           # where the data checked by the conditions comes from
    condition_source_id: Optional[str] = None   # entry of the source matrix (``WorkshopState.data_sources``)
    action_source: str = ""
    action_source_id: Optional[str] = None
    impact: str = ""                     # impact if the rule is not applied
    severity: Optional[Severity] = None
    classification: Optional[str] = None  # id of a level of ``WorkshopSettings.classification_levels``
    remarks: str = ""
    related_terms: list[str] = Field(default_factory=list)   # glossary term ids
    category: Optional[RuleCategory] = None
    about: Optional[RuleAbout] = None
    origin: Origin = Field(default_factory=Origin)
    sources: list[SourceRef] = Field(default_factory=list)  # L58 : post-it, groupe ou trait d'origine
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class ClassificationLevel(BaseModel):
    """L58: data classification level, configurable per project. ``label`` empty = the default label of a default level."""
    id: str
    label: str = ""


DEFAULT_CLASSIFICATION_LEVELS: tuple[str, ...] = ("public", "internal", "confidential", "restricted")


def _default_levels() -> list[ClassificationLevel]:
    return [ClassificationLevel(id=x) for x in DEFAULT_CLASSIFICATION_LEVELS]


class WorkshopSettings(BaseModel):
    """Per project (L58): Krakie's AI roles stay off until the BA turns them on; nothing is sent to a model otherwise.
    ``classification_levels``: data classification levels offered by the rule sheets and the source matrix."""
    ai_enabled: bool = False
    classification_levels: list[ClassificationLevel] = Field(default_factory=_default_levels)
    # SEC-L59-04 : niveaux dont les fiches, lignes de matrice et termes liés ne partent jamais chez le fournisseur d'IA
    ai_excluded_levels: list[str] = Field(default_factory=lambda: ["confidential", "restricted"])


class DataSource(BaseModel):
    """L58, phase 3 (Source-to-Concept mapping): one line of the source matrix."""
    id: str
    concept: str                         # concept as said in the workshop
    term_id: Optional[str] = None        # glossary term of the concept (optional)
    system: str = ""                     # source system
    pivot_id: str = ""                   # pivot identifier (unique key)
    owner: str = ""                      # data owner: first name or role
    classification: Optional[str] = None
    security_notes: str = ""             # security constraints and process
    interface_contract: str = ""         # reference of an interface contract, if any
    origin: Origin = Field(default_factory=Origin)
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class Disagreement(BaseModel):
    """L58 (revue scout B1): a disagreement heard in the session and reported by the scribe, kept on the server until it is
    settled (``workshop.disagreements``). ``term_text`` / ``other_term_text``: labels at report time, kept readable after
    a term disappears."""
    id: str
    session_id: Optional[str] = None
    kind: Literal["same_word", "two_words"]
    term_id: Optional[str] = None
    other_term_id: Optional[str] = None
    term_text: str = ""
    other_term_text: str = ""
    definition: str = ""                 # same_word: the competing definition heard
    reason: str = ""
    said_by: str = ""                    # first name or role of who raised it (indication only)
    status: Literal["open", "resolved"] = "open"
    outcome: Optional[Literal["keep_both", "merge", "open_point"]] = None
    open_point_id: Optional[str] = None
    resolved_at: Optional[str] = None
    resolved_by: Optional[str] = None
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class WorkshopState(BaseModel):
    settings: WorkshopSettings = Field(default_factory=WorkshopSettings)
    sessions: list[Session] = Field(default_factory=list)
    glossary: list[GlossaryTerm] = Field(default_factory=list)
    questions: list[CompetencyQuestion] = Field(default_factory=list)
    open_points: list[OpenPoint] = Field(default_factory=list)
    rules: list[BusinessRule] = Field(default_factory=list)
    data_sources: list[DataSource] = Field(default_factory=list)   # L58 : matrice des sources
    disagreements: list[Disagreement] = Field(default_factory=list)   # L58 : désaccords signalés (revue scout B1)
