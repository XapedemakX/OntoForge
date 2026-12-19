"""Adaptateur OntoForge → vocabulaire QGI (L71) : ``vocabulary_from_project`` calcule, depuis l'ontologie et les formes SHACL d'un
projet, le document de ``qgi/contracts/vocabulary.schema.json`` que lit la référence QGI (``queries.vocabulary.Vocabulary``).

Tout le raisonnement sur OWL reste ici, côté hôte : domaines et portées effectifs (``builder.Suggester.eff`` : super-propriétés,
inverses, unions), navigation par classe (``Suggester.for_class`` : cibles restreintes par ``sh:class``, type de valeur par
``sh:datatype``), valeurs connues (``options``). Les routes de recherche et de génération SPARQL passent par ce document
(``project_vocabulary`` : mis en cache par instance partagée du projet, voir ``load_shared``).

`canonical=True` (fixtures) trie toutes les listes et clés ; sinon l'ordre de déclaration du projet est gardé, car il départage
certains choix (premier domaine, premier type d'un individu, ordre d'insertion de l'autocomplétion).
"""
from __future__ import annotations

import threading
from typing import Any, Optional

from ..core.onto_model import OntoModel
from ..core.shapes_model import ShapesModel
from . import options as opt
from .builder import KINDS, Suggester
from .vocabulary import Vocabulary
from .nl import SKOS_ALT

CONTRACT_VERSION = "0.3.0"
LITERALS_PER_ATTRIBUTE = 50   # comme search.vocab avant L71 (data_values()[:50])


def _alt(e: Any, canonical: bool) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {}
    for a in getattr(e, "annotations", []):
        if a.property == SKOS_ALT and str(a.value).strip():
            out.setdefault(a.lang or "", []).append(str(a.value))
    return {k: sorted(v) for k, v in sorted(out.items())} if canonical else out


def _eff(sg: Suggester, p: str, side: str, canonical: bool) -> dict[str, Any]:
    conj, unions, approx, declared = sg.eff(p, side)  # type: ignore[arg-type]
    srt = sorted if canonical else list
    return {"declared": declared, "approximate": approx, "all_of": srt(conj), "any_of": [srt(u) for u in unions]}


def vocabulary_from_project(onto: OntoModel, shapes: Optional[ShapesModel] = None, *, name: Optional[str] = None,
                            canonical: bool = False, navigation: bool = True, counts: bool = False) -> dict[str, Any]:
    """Document de vocabulaire QGI du projet. `navigation=False` : préfixes, attributs et datatypes seulement (assez pour
    ``to_sparql``) ; `counts=True` : nombre d'individus connus par classe (coûteux, inutile à l'analyse)."""
    srt = sorted if canonical else list
    items = (lambda d: sorted(d.items())) if canonical else (lambda d: list(d.items()))
    sg = Suggester(onto, shapes, "en")

    def ent(iri: str, e: Any) -> dict[str, Any]:
        return {"iri": iri, "labels": dict(items(e.labels)), "alt_labels": _alt(e, canonical)}

    attributes = []
    for i, e in items(onto.datatype_properties):
        dt = e.range[0] if e.range else None
        kind = sg.value_kind(dt, e) if dt else "other"
        a = {**ent(i, e), "domain": srt(e.domain), "datatype": dt, "value_kind": kind, "filter_kinds": KINDS[kind],
             "functional": e.functional, "effective_domain": _eff(sg, i, "domain", canonical)}
        if len(e.range) > 1:
            a["ranges"] = list(e.range)
        attributes.append(a)
    langs = sorted({lg for coll in (onto.classes, onto.object_properties, onto.datatype_properties, onto.individuals)
                    for e in coll.values() for lg in e.labels if lg}) or ["en"]
    doc: dict[str, Any] = {"contract_version": CONTRACT_VERSION, "source": {"name": name or "ontology", "iri": onto.meta.iri},
                           "languages": langs, "prefixes": dict(items(onto.meta.prefixes))}
    if onto.datatypes:
        doc["datatypes"] = srt(onto.datatypes)
    if not navigation:
        doc.update(classes=[], relations=[], attributes=attributes, values=[], navigation={})
        return doc
    classes = []
    for c, e in items(onto.classes):
        x = {**ent(c, e), "parents": srt(e.sub_class_of)}
        if counts:
            x["known_individuals"] = opt.known_count(onto, c)
        classes.append(x)
    relations = [{**ent(i, e), "domain": srt(e.domain), "range": srt(e.range), "inverse_of": e.inverse_of,
                  "effective_domain": _eff(sg, i, "domain", canonical), "effective_range": _eff(sg, i, "range", canonical)}
                 for i, e in items(onto.object_properties)]
    values: list[dict[str, Any]] = [{**ent(i, e), "kind": "individual", "types": srt(t for t in e.types if t in onto.classes)}
                                    for i, e in items(onto.individuals)]
    for prop, _ in items(onto.datatype_properties):
        for v in opt.data_values(onto, shapes, None, None, prop)[:LITERALS_PER_ATTRIBUTE]:
            values.append({"kind": "literal", "value": v["value"], "property": prop, "lang": v.get("lang"), "source": v["source"]})
    nav: dict[str, Any] = {}
    for c, _ in items(onto.classes):
        fc = sg.for_class(c)
        rel = lambda es: [{"property": x["iri"], "inverse": x["inverse"], "targets": [t["iri"] for t in x["targets"]],  # noqa: E731
                           "targets_restricted": x["targets_restricted"]} for x in es]
        datas = [d for d in fc["data_properties"] if not d.get("synthetic")]
        nav[c] = {"outgoing": rel(fc["outgoing"]), "incoming": rel(fc["incoming"]), "attributes": [d["iri"] for d in datas],
                  "attribute_kinds": {d["iri"]: d["value_kind"] for d in datas},
                  "subclasses": [s["iri"] for s in fc["subclasses"]]}
    doc.update(classes=classes, relations=relations, attributes=attributes, values=values, navigation=nav)
    return doc


# ---------------------------------------------------------------------------------- cache par projet

_cache: dict[str, tuple[Any, Vocabulary]] = {}
_lock = threading.Lock()
CACHE_MAX = 16


def project_vocabulary(project: Any, lang: str = "fr") -> Vocabulary:
    """Vocabulaire du projet pour les routes de recherche et de génération SPARQL. Mis en cache par INSTANCE de projet : les
    routes en lecture passent par ``load_shared`` (``projects.store.get_shared``, instance partagée remplacée dès que
    ``project.json`` change), donc pas de vocabulaire périmé ; une instance fraîche (``load_project``) est recalculée."""
    with _lock:
        hit = _cache.get(project.id)
    if hit is not None and hit[0] is project:
        return hit[1].with_lang(lang)
    v = Vocabulary(vocabulary_from_project(project.onto, project.shapes, name=project.name), lang)
    with _lock:
        _cache[project.id] = (project, v)
        while len(_cache) > CACHE_MAX:
            _cache.pop(next(iter(_cache)))
    return v
