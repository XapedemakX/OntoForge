"""Famille N — nommage : N01 (conventions, collisions), N02 (nom tiré du libellé d'une IRI opaque, L64), N03 (noms
non translittérés d'un projet antérieur, L64) + contrôle final d'unicité des noms."""
from __future__ import annotations

import re
from typing import Optional

from ...core.names import ascii_names, fold, to_ascii
from ...core.onto_model import local_name
from ._base import Ctx, finding, upper_first, lower_first

SKOS_PREF = "http://www.w3.org/2004/02/skos/core#prefLabel"
DEFAULT_NAME_LANG = "en"  # D-L64-01 (À CONFIRMER) : langue de référence des noms quand le projet n'en fixe pas


def _key(local: str) -> str:
    return re.sub(r"[^a-z0-9]", "", fold(local).lower())


def _camel(local: str) -> str:
    parts = [p for p in re.split(r"[^0-9A-Za-z]+", fold(local)) if p]
    return lower_first(parts[0]) + "".join(upper_first(p) for p in parts[1:]) if parts else local


def _kind(ctx: Ctx, iri: str) -> str:
    return "class" if ctx.is_class(iri) else ("object" if ctx.is_obj_prop(iri) else "data")


def detect_n01(ctx: Ctx):
    ents = sorted(set(ctx.onto.classes) | set(ctx.onto.object_properties) | set(ctx.onto.datatype_properties))
    out: dict[str, object] = {}
    for iri in ents:
        loc = ctx.local(iri)
        if re.search(r"[^0-9A-Za-z]", loc) or (loc and loc[0].isdigit()):
            k = _kind(ctx, iri)
            target = (ctx.profile.node(loc) if k == "class" else ctx.profile.edge(loc) if k == "object"
                      else ctx.profile.prop(loc))
            out[iri] = finding(ctx, "N01", iri, f"{ctx.short(iri)} : nom hors convention → {target}.")
    groups: dict[str, list[str]] = {}
    for iri in ents:
        groups.setdefault(_key(ctx.local(iri)), []).append(iri)
    for key, members in sorted(groups.items()):
        if len(members) < 2:
            continue
        classes = [m for m in members if ctx.is_class(m)]
        others = [m for m in members if not ctx.is_class(m)] if classes else members[1:]
        for m in others:
            rel = classes or [members[0]]
            new = "has" + upper_first(ctx.local(m)) if ctx.is_obj_prop(m) else ctx.local(m)
            txt = (f"{ctx.short(m)} et {', '.join(ctx.short(r) for r in rel)} ont le même nom après normalisation "
                   f"(« {key} ») ; renommage proposé : {new}.")
            if m in out:
                out[m].detail += " " + txt
                out[m].related = sorted(set(out[m].related) | set(rel))
            else:
                out[m] = finding(ctx, "N01", m, txt, related=rel)
    return [out[k] for k in sorted(out)]


# ---------------------------------------------------------------------------------------------------- N02 (L64)
_OPAQUE = (
    re.compile(r"\d+"),                                    # identifiant numérique
    re.compile(r"[A-Za-z][A-Za-z0-9]{0,11}_\d{3,}"),       # style OBO : BFO_0000001, NCBITaxon_9606
    re.compile(r"[A-Z]{1,4}\d{2,}"),                       # code court : Q42, C12345
    re.compile(r"[0-9a-fA-F]{8}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{12}"),  # UUID
)
_LETTER = re.compile(r"[^\W\d_]")  # L66 (revue w3c 3.3) : une lettre Unicode (latine, cyrillique, CJK…)


def is_opaque(local: str) -> bool:
    """Vrai si le nom local d'une IRI est un identifiant codé, sans mot lisible (N02). « Aucune lettre » s'entend au sens
    Unicode (L66) : un nom local cyrillique ou CJK n'est pas opaque."""
    return bool(local) and (any(rx.fullmatch(local) for rx in _OPAQUE) or not _LETTER.search(local))


def _entity(ctx: Ctx, iri: str):
    return ctx.onto.classes.get(iri) or ctx.onto.object_properties.get(iri) or ctx.onto.datatype_properties.get(iri)


def _lang_ok(tag: Optional[str], want: str) -> bool:
    t = (tag or "").lower()
    return t == want or t.startswith(want + "-")


def label_for_name(ctx: Ctx, iri: str) -> Optional[tuple[str, str, str]]:
    """(texte, source, langue) du libellé qui nomme une entité. Ordre : la langue d'abord, puis la propriété. Langue de
    référence des noms (option `name_lang`, sinon `en`), puis sans langue, puis la première langue par ordre alphabétique ;
    dans chaque langue, `skos:prefLabel` avant `rdfs:label` (un `rdfs:label@en` passe donc avant un `skos:prefLabel` sans
    langue). Plusieurs textes d'une même langue : le premier par ordre alphabétique (déterministe ; plusieurs prefLabel
    d'une langue sont signalés par BP27). Une seule langue de référence : le nom ne dépend pas de la langue de
    l'interface (D-L64-01)."""
    e = _entity(ctx, iri)
    if e is None:
        return None
    want = (ctx.options.get("name_lang") or DEFAULT_NAME_LANG).lower()
    pref = sorted(((a.lang or "", a.value) for a in e.annotations if a.property == SKOS_PREF and not a.is_iri and a.value.strip()))
    labs = sorted(((k or "", v) for k, v in e.labels.items() if v and v.strip()))
    for test in (lambda t: _lang_ok(t, want), lambda t: t == "", lambda t: True):
        for src, items in (("skos:prefLabel", pref), ("rdfs:label", labs)):
            for lang, text in items:
                if test(lang):
                    return text.strip(), src, lang
    return None


def _n02_plan(ctx: Ctx) -> dict[str, dict]:
    """Noms tirés des libellés, collisions résolues de façon déterministe (tri par IRI) : un nom déjà pris par une autre
    entité ou par un libellé attribué plus tôt reçoit le nom local de l'IRI en suffixe."""
    def build():
        ents = sorted(set(ctx.onto.classes) | set(ctx.onto.object_properties) | set(ctx.onto.datatype_properties))
        cands = {}
        for iri in ents:
            if not is_opaque(local_name(iri)):
                continue
            lab = label_for_name(ctx, iri)
            if lab and re.search(r"[A-Za-z]", to_ascii(lab[0])):
                cands[iri] = lab
        taken = {_key(to_ascii(local_name(i))) for i in ents if i not in cands}
        out: dict[str, dict] = {}
        for iri, (text, src, lang) in cands.items():
            key, clash = _key(to_ascii(text)), None
            name = text
            if key in taken:
                clash = key
                name = f"{text} {local_name(iri)}"
            taken.add(_key(to_ascii(name)))
            e = _entity(ctx, iri)
            multi = src == "skos:prefLabel" and sum(1 for a in e.annotations if a.property == SKOS_PREF and not a.is_iri
                                                    and (a.lang or "") == lang and a.value.strip()) > 1
            out[iri] = {"name": name, "label": text, "source": src, "lang": lang, "clash": clash, "multi_pref": multi}
        return out
    return ctx._c("n02", build)


def detect_n02(ctx: Ctx):
    out = []
    reco = None if ctx.options.get("ascii_names", True) else {ctx.target: "keep_iri"}
    for iri, info in sorted(_n02_plan(ctx).items()):
        k = _kind(ctx, iri)
        prof = ctx.profile.node if k == "class" else ctx.profile.edge if k == "object" else ctx.profile.prop
        tag = f"@{info['lang']}" if info["lang"] else ""
        txt = (f"{ctx.short(iri)} : identifiant opaque ; nom tiré du libellé « {info['label']} » ({info['source']}{tag}) "
               f"→ {prof(info['name'])} (au lieu d'un nom tiré de l'identifiant). L'IRI reste la clé.")
        if info["clash"]:
            txt += f" Nom « {info['label']} » déjà pris : suffixé par l'identifiant."
        if info.get("multi_pref"):  # L66 (revue w3c 3.2)
            txt += " Plusieurs skos:prefLabel dans cette langue (voir BP27) : le premier par ordre alphabétique est retenu."
        if reco:
            txt += " Projet antérieur sans l'option ascii_names : nom de l'IRI gardé par défaut."
        out.append(finding(ctx, "N02", iri, txt, reco=reco))
    return out


DETECT = {"N01": detect_n01, "N02": detect_n02}


def _n01_name(ctx: Ctx, f, loc: str) -> Optional[str]:
    if f.related and ctx.is_obj_prop(f.subject):
        return "has" + upper_first(_camel(loc))
    if re.search(r"[^0-9A-Za-z]", loc):
        return upper_first(_camel(loc)) if ctx.is_class(f.subject) else _camel(loc)
    return None


def apply_n01(ctx: Ctx, f, opt):
    if opt != "rename":
        return
    name = _n01_name(ctx, f, ctx.local(f.subject))
    if name is not None:
        ctx.plan.setdefault("rename", {})[f.subject] = name


def apply_n02(ctx: Ctx, f, opt):
    if opt != "label_name":
        return
    info = _n02_plan(ctx).get(f.subject)
    if info:
        ctx.plan.setdefault("rename", {})[f.subject] = info["name"]


APPLY_PLAN = {"N01": apply_n01, "N02": apply_n02}


# ---------------------------------------------------------------------------------------------------- N03 (L64)
N03_MAX = 30


def _legacy_n01(ctx: Ctx, f) -> Optional[str]:
    with ascii_names(False):
        return _n01_name(ctx, f, local_name(f.subject))


def legacy_names(ctx: Ctx) -> list:
    """Projet antérieur à L64 (option `ascii_names` fausse) : un constat d'information liste les noms qui changeraient en
    activant l'option. Rien n'est renommé ; liste vide quand l'option est active ou qu'aucun nom ne changerait."""
    if ctx.options.get("ascii_names", True):
        return []
    rows = []
    for kind, coll, fn in (("type", ctx.onto.classes, ctx.profile.node), ("arête", ctx.onto.object_properties, ctx.profile.edge),
                           ("propriété", ctx.onto.datatype_properties, ctx.profile.prop)):
        for iri in sorted(coll):
            old = fn(ctx.local(iri))
            with ascii_names(True):
                f = ctx.findings.get(f"N01:{iri}")
                n01 = _n01_name(ctx, f, local_name(iri)) if f and ctx.option(f.id) == "rename" else None
                base = n01 if n01 is not None and ctx.plan.get("rename", {}).get(iri) == _legacy_n01(ctx, f) else ctx.local(iri)
                n02 = ctx.findings.get(f"N02:{iri}")
                if n02 is not None and not n02.chosen and iri in _n02_plan(ctx):  # recommandé avec l'option : nom tiré du libellé
                    base = _n02_plan(ctx)[iri]["name"]
                new = fn(base)
            if old != new:
                rows.append((kind, f"{old} → {new}"))
    if not rows:
        return []
    # L66 (revue curiosity 1) : liste groupée par genre (types, propriétés, arêtes), N03_MAX noms au plus
    shown, groups = rows[:N03_MAX], []
    for kind, label in (("type", "types"), ("propriété", "propriétés"), ("arête", "arêtes")):
        names = [x for k, x in shown if k == kind]
        if names:
            groups.append(f"{label} : " + ", ".join(names))
    more = f" ; … et {len(rows) - N03_MAX} autres noms" if len(rows) > N03_MAX else ""
    detail = (f"Option ascii_names désactivée (projet antérieur) : {len(rows)} nom(s) changerai(en)t en l'activant : "
              + " ; ".join(groups) + more
              + (". Curiosity : renommer une propriété revient à la supprimer et l'ajouter (les anciennes valeurs gardent "
                 "l'ancien nom) ; renommer un type ou une arête dans un espace déjà alimenté : À VÉRIFIER (doublons "
                 "probables). Ne pas activer sans plan de migration." if ctx.target == "curiosity" else
                 ". Neo4j : les labels, types de relation et propriétés déjà chargés gardent l'ancien nom (migration à "
                 "prévoir).")
              + " L'ASCII est un choix OntoForge (lisibilité, sûreté du code généré), pas une contrainte de Curiosity ni de "
                "Neo4j.")
    subject = ctx.onto.meta.iri or "urn:ontoforge:project"
    return [finding(ctx, "N03", subject, detail)]


def finalize(ctx: Ctx) -> list:
    """Unicité des noms dans le PGModel final ; renvoie des constats N01 supplémentaires (auto, appliqués)."""
    extra = []
    pg = ctx.pg
    nodes = set(pg.node_types)
    if ctx.target == "curiosity":
        for e in pg.edge_types:
            if e.name in nodes:
                old = e.name
                e.name = "Has" + e.name
                if e.reverse == old:
                    e.reverse = e.name
                fid = f"N01:{e.source}"
                if fid not in ctx.findings and e.source:
                    extra.append(finding(ctx, "N01", e.source, f"Arête {old} = nom d'un type de nœud : renommée {e.name}.",
                                         related=[old]))
    for nt in pg.node_types.values():
        seen: dict[str, str] = {}
        for p in nt.properties:
            if p.name in seen and seen[p.name] != p.source:
                old, p.name = p.name, f"{p.name}{len(seen)}"
                fid = f"N01:{p.source}"
                if p.source and fid not in ctx.findings and fid not in {x.id for x in extra}:
                    extra.append(finding(ctx, "N01", p.source, f"Propriété {old} en double sur {nt.name} : renommée {p.name}."))
            seen.setdefault(p.name, p.source)
    for name, c1, c2 in ctx.plan.get("collisions", []):
        fid = f"N01:{c2}"
        if fid not in ctx.findings:
            extra.append(finding(ctx, "N01", c2, f"Type de nœud {name} déjà utilisé par {ctx.short(c1)} : nom suffixé.",
                                 related=[c1]))
    return extra
