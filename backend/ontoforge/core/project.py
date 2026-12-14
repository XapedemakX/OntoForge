"""Projet OntoForge : ontologie + shapes + décisions d'arbitrage par cible."""
from __future__ import annotations

from typing import Optional

from pydantic import BaseModel, Field

from ..businessmap.model import BusinessMapState
from ..workshop.model import WorkshopState
from .onto_model import OntoModel, OntologyMeta
from .pg_model import DecisionNote, Target
from .shapes_model import ShapesModel


class Position(BaseModel):
    x: float
    y: float


class ProjectView(BaseModel):
    """État d'affichage de l'éditeur graphique (L9). Aucun générateur n'en dépend."""
    icons: dict[str, str] = Field(default_factory=dict)  # IRI d'entité → "fa-..." (Font Awesome)
    positions: dict[str, Position] = Field(default_factory=dict)
    collapsed: list[str] = Field(default_factory=list)


class Perimeter(BaseModel):
    """Sous-ensemble de l'ontologie à analyser / générer (repris des « configs » d'ontoSparq)."""
    id: str
    name: str
    description: str = ""
    classes: list[str] = Field(default_factory=list)
    properties: list[str] = Field(default_factory=list)  # vide = toutes les propriétés dont domaine et portée sont dans le périmètre
    include_descendants: bool = False


class GenerationRecord(BaseModel):
    """Trace d'une génération (GET /generate/{target}) : historique par projet, côté serveur."""
    target: Target
    perimeter: Optional[str] = None
    at: str
    files: list[str] = Field(default_factory=list)
    findings_summary: dict[str, int] = Field(default_factory=dict)  # auto / review / lost / pending
    project_updated_at: str = ""  # état du projet au moment de la génération (détection « obsolète »)


class MappingOptions(BaseModel):
    """L64 (D-L64-01) : options de transposition propres au projet.

    `ascii_names` : noms générés translittérés en ASCII (« Équipement » → `Equipement`) et nom tiré du libellé pour une IRI
    opaque (N02) recommandé. Faux pour un projet antérieur à L64 (champ absent du fichier) : ses noms de types, persistants
    dans un espace de travail Curiosity, ne changent pas tant que l'option n'est pas activée ; le constat N03 liste ce qui
    changerait. Vrai pour un projet créé après L64 (`projects/store.create`).
    `name_lang` : langue de référence des noms tirés des libellés (N02) ; absent = `en`."""
    ascii_names: bool = False
    name_lang: Optional[str] = None


class Project(BaseModel):
    id: str
    name: str
    description: str = ""
    created_at: str
    updated_at: str
    target: Target = "curiosity"
    onto: OntoModel = Field(default_factory=lambda: OntoModel(meta=OntologyMeta(iri="https://w3id.org/ontoforge/new#")))
    shapes: ShapesModel = Field(default_factory=ShapesModel)
    decisions: dict[str, dict[str, str]] = Field(default_factory=lambda: {"curiosity": {}, "neo4j": {}})
    source_files: list[str] = Field(default_factory=list)
    notes: Optional[str] = None
    view: ProjectView = Field(default_factory=ProjectView)  # L9, rétrocompatible
    perimeters: list[Perimeter] = Field(default_factory=list)  # L9
    active_perimeter: Optional[str] = None  # L9 : état d'interface, n'influe pas sur analyze/generate
    generations: list[GenerationRecord] = Field(default_factory=list)  # L14, rétrocompatible
    # L31 : versions de normes et de cibles propres au projet {neo4j, cypher, curiosity_library, shacl, sparql, rdf}.
    # Rétrocompatible : une clé absente prend le défaut global des paramètres (un ancien projet n'en a aucune).
    target_versions: dict[str, str] = Field(default_factory=dict)
    # L36a : cartes métier {ontology, target} (zones, rôles, cadres, scénarios, positions). Rétrocompatible : absent = aucune carte.
    business_maps: dict[str, BusinessMapState] = Field(default_factory=dict)
    # L47 (D-L47-02) : trace des décisions humaines {cible: {id de constat: DecisionNote}}. Rétrocompatible : un ancien projet n'en a pas
    # (les décisions existantes valent « choix sans raison »). N'influe jamais sur analyze : seul `decisions` pilote le moteur.
    decision_notes: dict[str, dict[str, DecisionNote]] = Field(default_factory=dict)
    # L56 (D-L56-01) : atelier métier (séances, glossaire, questions de compétence, points ouverts, règles). Rétrocompatible : absent
    # (None) pour un projet antérieur, créé à la première écriture. Écrit seulement par les routes /workshop (le PUT du projet le conserve).
    workshop: Optional[WorkshopState] = None
    # L64 (D-L64-01) : options de mapping. Rétrocompatible : absent = projet antérieur, `ascii_names` faux.
    mapping_options: MappingOptions = Field(default_factory=MappingOptions)
