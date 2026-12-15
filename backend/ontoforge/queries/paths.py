"""Chemins entre classes et nommage de variables (L71) : fonctions pures partagées par la recherche libre (``search``, sur un
``Vocabulary``) et l'assistant déterministe (``nl``, sur un ``builder.Suggester``). Elles n'utilisent que ``for_class``, ``down``
et ``label`` de l'objet reçu : les deux implémentations donnent les mêmes résultats sur le même projet."""
from __future__ import annotations

import re
from typing import Any, Optional

from ..core.iris import RDFS, local_name
from .guided import VAR_RE

NAMEISH = re.compile(r"(display|name|label|title|designation|nom|libelle)", re.I)


class _Graph:
    def __init__(self, sg: Any):
        self.sg, self._c = sg, {}

    def neighbours(self, c: str) -> list[tuple[str, str, bool]]:
        if c not in self._c:
            d = self.sg.for_class(c)
            out: list[tuple[str, str, bool]] = []
            for e in (*d["outgoing"], *d["incoming"]):
                if not e["targets_restricted"]:
                    continue
                for t in e["targets"]:
                    if t["direct"]:
                        out.append((e["iri"], t["iri"], e["inverse"]))
            self._c[c] = out
        return self._c[c]


def _var_for(name: str, taken: set[str]) -> str:
    base = re.sub(r"[^A-Za-z0-9_]", "", local_name(name))[:20] or "x"
    base = base[0].lower() + base[1:]
    if not VAR_RE.match(base):
        base = "x"
    cand, i = base, 2
    while cand in taken:
        cand, i = f"{base}{i}", i + 1
    taken.add(cand)
    return cand


def _name_prop(sg: Any, c: str, prefer: Optional[str] = None) -> Optional[str]:
    props = [d for d in sg.for_class(c)["data_properties"] if d["value_kind"] == "text"]
    if prefer and any(d["iri"] == prefer for d in props):
        return prefer
    for d in props:
        if not d.get("synthetic") and NAMEISH.search(local_name(d["iri"])):
            return d["iri"]
    return next((d["iri"] for d in props if not d.get("synthetic")), RDFS + "label")


def _shortest(g: _Graph, sg: Any, sources: list[str], target: str, max_len: int = 4):
    """BFS multi-sources : (classe de départ, [(propriété, classe atteinte, inverse)]) ou None."""
    goal = sg.down(target)
    frontier = [(s, s, []) for s in sources]
    seen = set(sources)
    for _ in range(max_len):
        nxt = []
        for start, c, hops in frontier:
            for prop, to_c, inv in sorted(g.neighbours(c), key=lambda e: (e[2], e[0], e[1])):
                if to_c in seen:
                    continue
                seen.add(to_c)
                h2 = [*hops, (prop, to_c, inv)]
                if to_c in goal:
                    return start, h2
                nxt.append((start, to_c, h2))
        frontier = nxt
    return None
