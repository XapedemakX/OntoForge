"""L97 : la même relation affirmée deux fois restreint le résultat, au lieu de partir de la première valeur (résultat vide)."""
from __future__ import annotations

import pytest

from ontoforge.queries import search
from test_l95_recherche import voc
from test_l96_negation import ALL, doc, graph, rows  # noqa: F401  (fixtures)

S = {"renault"}


@pytest.mark.parametrize("text,want", [
    ("Model made by renault made by renault", S),
    ("Model made by renault and made by renault or toyota", S),
    ("Model made by renault or toyota made by toyota", {"toyota"}),
    ("Model made by renault made by toyota", set()),
    ("Model made by renault made by renault or toyota not made by toyota", S),
])
def test_repeated_relation_is_an_intersection(doc, graph, text, want):  # noqa: F811
    a = search.parse(text, voc(doc), "en")
    assert a.sparql and not a.unmatched and rows(graph, a.sparql) == want & ALL
    assert {s["from_var"] for s in a.to_json()["guided"]["steps"]} == {a.to_json()["guided"]["root"]["var"]}


def test_value_that_is_a_source_still_reads_backwards(doc):  # noqa: F811
    """« marque … fabriqué par » sans classe qui porte la relation : lien à rebours conservé."""
    g = search.parse("Brand made by model", voc(doc), "en").to_json()["guided"]
    assert g["steps"][0]["inverse"] is True
