"""Workshop (business discovery session) data kept in the project (L56, D-L56-01).

Everything here is optional on ``Project``: a project saved before L56 has no ``workshop`` key and loads unchanged.
Nothing in this module writes OWL: promotion goes through ``editing.ops.apply_ops`` (see ``workshop.service.promote``).
"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, Field

# The eight phases of the guided workshop (docs/explorations/atelier-metier.md §3), in order, with their planned minutes.
PHASES: tuple[str, ...] = ("framing", "glossary", "use_cases", "entities", "examples", "rules", "prioritization", "wrap_up")
PHASE_MINUTES: dict[str, int] = {"framing": 15, "glossary": 35, "use_cases": 35, "entities": 40, "examples": 25, "rules": 25,
                                 "prioritization": 15, "wrap_up": 20}

Phase = Literal["framing", "glossary", "use_cases", "entities", "examples", "rules", "prioritization", "wrap_up"]
TermStatus = Literal["heard", "defined", "validated"]
Priority = Literal["must", "should", "later"]
OpenPointStatus = Literal["open", "resolved", "dropped"]
RuleCategory = Literal["mandatory", "unique", "closed_list", "format", "range", "other"]
PromotionKind = Literal["class", "attribute", "relation", "enum_value", "link"]
FocusKind = Literal["term", "question", "open_point", "rule"]


class Participant(BaseModel):
    """First name and role only (no surname, no company, no contact detail)."""
    id: str
    first_name: str
    role: str = ""


class PhaseTimer(BaseModel):
    planned_min: int
    elapsed_s: int = 0  # time already spent in the phase (closed periods)


class Focus(BaseModel):
    """Item under discussion, shown in large on the projected view."""
    kind: FocusKind
    id: str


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
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class Origin(BaseModel):
    """Where an item comes from: session, phase, who said it (first name or role, free text), when."""
    session_id: Optional[str] = None
    phase: Optional[Phase] = None
    author: str = ""
    at: Optional[str] = None


class Promotion(BaseModel):
    """Link from a glossary term to the ontology element created (or linked) from it."""
    kind: PromotionKind
    iri: str  # created entity; for enum_value: the datatype property holding the closed list
    value: Optional[str] = None  # enum_value only: the literal added to the list
    at: str
    by: Optional[str] = None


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
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class OpenPoint(BaseModel):
    id: str
    text: str
    owner: str = ""
    status: OpenPointStatus = "open"
    resolution: str = ""
    origin: Origin = Field(default_factory=Origin)
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class RuleAbout(BaseModel):
    """L57: the term or question a rule is about (rule, example, question trio of Example Mapping)."""
    kind: Literal["term", "question"]
    id: str


class BusinessRule(BaseModel):
    """Rule in plain words (translation into SHACL comes later)."""
    id: str
    text: str
    category: Optional[RuleCategory] = None
    about: Optional[RuleAbout] = None
    origin: Origin = Field(default_factory=Origin)
    created_at: str
    updated_at: str
    created_by: Optional[str] = None


class WorkshopState(BaseModel):
    sessions: list[Session] = Field(default_factory=list)
    glossary: list[GlossaryTerm] = Field(default_factory=list)
    questions: list[CompetencyQuestion] = Field(default_factory=list)
    open_points: list[OpenPoint] = Field(default_factory=list)
    rules: list[BusinessRule] = Field(default_factory=list)
