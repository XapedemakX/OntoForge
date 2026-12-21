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


def _depths(sg: Any, c: str) -> dict[str, int]:
    """Distance de `c` à chacune de ses classes (elle-même 0, parent direct 1, …), largeur d'abord. {} si le vocabulaire ne le sait pas."""
    classes = getattr(sg, "classes", None)
    if not isinstance(classes, dict):
        return {}
    out, frontier, d = {c: 0}, [c], 0
    while frontier:
        d += 1
        nxt = []
        for x in frontier:
            for p in (classes.get(x) or {}).get("parents", []):
                if p not in out:
                    out[p] = d
                    nxt.append(p)
        frontier = nxt
    return out


def _domain_distance(sg: Any, depths: dict[str, int], iri: str) -> int:
    """L88 : distance entre la classe et le domaine déclaré de l'attribut (0 : propre à la classe, plus grand : hérité de plus haut)."""
    a = (getattr(sg, "attributes", None) or {}).get(iri) or {}
    dom = list(a.get("domain") or []) or list((a.get("effective_domain") or {}).get("all_of", []))
    return min((depths[x] for x in dom if x in depths), default=99)


def _name_prop(sg: Any, c: str, prefer: Optional[str] = None) -> Optional[str]:
    """Attribut « nom » d'une classe. L88 : parmi les attributs au nom évocateur, le plus PROPRE à la classe d'abord (`brandName` de
    Brand avant `displayName` hérité de Party) ; sans cela l'ordre alphabétique des libellés, donc la langue, décidait (« nom affiché » <
    « nom de la marque » en français : « mann » cherché dans `displayName`, absent de certaines données). À distance égale, l'ordre
    de `for_class` est gardé (comportement d'avant). L89 (D-L89-05) : à distance égale, l'ordre de l'IRI (point de code), stable quelle que
    soit la langue des libellés ; ne dépend plus de l'ordre de `for_class`."""
    props = [d for d in sg.for_class(c)["data_properties"] if d["value_kind"] == "text"]
    if prefer and any(d["iri"] == prefer for d in props):
        return prefer
    depths = _depths(sg, c)
    named = [d for d in props if not d.get("synthetic") and NAMEISH.search(local_name(d["iri"]))]
    if named:
        return min(named, key=lambda d: (_domain_distance(sg, depths, d["iri"]), d["iri"]))["iri"]   # égalité : plus petit IRI (L89)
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
