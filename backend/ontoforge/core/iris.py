"""Espaces de noms RDF / OWL et nom local d'une IRI : fonctions pures, sans dépendance (L71).

Source unique partagée par le pivot ontologique (``core.onto_model``, qui les réexporte) et par la référence QGI pilotée par le
vocabulaire (``queries.vocabulary``, ``queries.guided``, ``queries.search``), qui ne doit dépendre d'aucun modèle de projet.
"""
from __future__ import annotations

XSD = "http://www.w3.org/2001/XMLSchema#"
RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#"
RDFS = "http://www.w3.org/2000/01/rdf-schema#"
OWL = "http://www.w3.org/2002/07/owl#"


def local_name(iri: str) -> str:
    for sep in ("#", "/", ":"):
        if sep in iri:
            tail = iri.rsplit(sep, 1)[1]
            if tail:
                return tail
    return iri
