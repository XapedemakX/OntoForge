---
status: draft (first pass), source text, not published
author: edito
lot: L54
language: en (source). French version: 01-ce-quon-perd-owl-property-graph.md (translation, to realign)
sources: README.md, docs/guide/regles.md, docs/guide/utilisateur.md (section 9), docs/guide/limites.md
---

# What you lose going from OWL to a property graph, and how to arbitrate it

You have an OWL ontology that describes a domain with care. You need a model for a graph database. Part of the work is mechanical. The other part is not, and it is the one people forget.

This article follows one example: a small car-maintenance domain, the *automaint* sample shipped with OntoForge. The rules cited (`C03`, `C06`, `C07`, `O06`) come from the transposition catalogue, explained one by one in `docs/guide/regles.en.md`.

## Two models, two questions

An OWL ontology says what is true or possible. A reasoner can derive facts nobody wrote. It forbids almost nothing: what it does not state stays unknown (the open-world assumption).

A property graph stores nodes, edges and properties. It derives nothing. What is not in the database does not exist, and two different names mean two different things (closed world).

So going from one to the other is not a format conversion. An axiom that expressed a deduction must become a check, a computation, or disappear.

## What passes on its own

Three mappings are direct, and OntoForge applies them without asking:

- a class becomes a node type (Curiosity) or a label (Neo4j), rule `C01`;
- a data property becomes a node property, rule `D01`;
- an object property becomes an edge, rule `O01`.

If that is all you have, you are done. It rarely is.

## What needs a choice

Take a hybrid vehicle, both petrol and electric.

```turtle
ex:Petrol   a owl:Class .
ex:Electric a owl:Class .
ex:Hybrid   a owl:Class ; rdfs:subClassOf ex:Petrol, ex:Electric .
```

In OWL, a hybrid is a petrol vehicle and an electric vehicle. In Neo4j a node can carry several labels, and rule `C03` recommends `multi_label`. In Curiosity a node has a single type. The recommendation is then one main parent, and the other memberships become booleans such as `isPetrol` or `isElectric`. Membership in the secondary parents is kept, but the inference of membership is gone.

Neither option is wrong. Which one fits depends on how you will query the data. This is a finding "to arbitrate": the tool recommends, you decide.

## What gets lost

Some axioms have no native equivalent. OntoForge classes them as "lost": without a compensation, the loss is certain.

### Class disjointness (`C07`)

```turtle
ex:Customer owl:disjointWith ex:Garage .
```

In OWL, nothing can be both a customer and a garage. No graph database will stop a node from carrying both types. The disjointness becomes a check at ingestion, or a query that finds nodes carrying both labels.

### A class defined by its properties (`C06`)

```turtle
ex:OverdueVehicle owl:equivalentClass [ owl:intersectionOf ( ex:Vehicle
    [ a owl:Restriction ; owl:onProperty ex:hasDefect ; owl:someValuesFrom ex:Defect ] ) ] .
```

A reasoner files every vehicle that has a defect under `OverdueVehicle` by itself. A property graph has no reasoner. Membership must be computed and stored, or lost. For Curiosity, the recommendation is a boolean `isOverdueVehicle` computed by the connector at ingestion. For Neo4j, it is a label computed by a classification query rerun after each ingestion.

### A transitive property (`O06`)

```turtle
ex:isComponentOf a owl:ObjectProperty, owl:TransitiveProperty .
```

If a bolt is part of an engine and the engine is part of a vehicle, a reasoner derives that the bolt is part of the vehicle. Neo4j can follow a variable-length path at read time (`-[:IS_COMPONENT_OF*1..]->`) and store nothing. For Curiosity, the guide recommends materializing the closure: a derived edge recomputed after ingestion.

## Three compensations

| Compensation | What it does | What it costs |
|---|---|---|
| Validation | a check at ingestion, or a detection query, reports the violation | the database itself blocks nothing |
| Query | the result is recomputed at read time | a cost on every read, nothing stored |
| Materialization | the result is computed after ingestion and stored | it must be recomputed when the data changes |

Validation deserves a remark. Turning an OWL axiom into a constraint is a strengthening. In OWL, "a repair order has at least one technician" does not mean the data must be present, only that such a technician exists somewhere, known or not. A validation that rejects an order without a technician says something else. The transposition report reminds you each time.

## Arbitrating without getting lost

A real ontology quickly produces dozens of findings. On *automaint*, the guide reports 48 findings to arbitrate for Neo4j, then 19 once the ones with no real choice are set aside. These figures move with the engine, and the guide is the reference.

OntoForge lightens the load in three ways.

- Findings with no real choice (the other option only means dropping the constraint) are reclassified as automatic, with the reason shown.
- Decisions can be taken per rule, or per hierarchy branch: one decision per root avoids flattening one branch and keeping another.
- Each decision takes a one-line reason. The account and the date are recorded.

Losses are never reclassified on their own: a person always arbitrates them. Until you decide, the recommendation applies. The model and the exports stay complete, and the report flags what is still open.

At the end, the justification file (standalone HTML or Markdown) gathers the chosen model, what is lost, what is compensated, the human decisions with author, date and reason, the recommendations not followed and what remains to arbitrate.

## What the tool does not guarantee yet

The generated Curiosity C# has not been compiled: the build environment had no .NET SDK. Uncertain calls carry the `À VÉRIFIER` marker. The Neo4j Cypher has not been run on a real database. The AI assistant has not been tried on any real model. The full list is in `docs/guide/limites.en.md`.

To try the tool, the demo walkthrough in the README takes about ten minutes and starts from the *automaint* sample. The "trap" ontology exercises all 66 rules.

---

## Review notes (remove before publication)
- Figures 48 → 19 (Neo4j) come from `docs/guide/utilisateur.md`, section 9, "Findings with no real choice". Recheck at publication date.
- Names `isPetrol`, `isElectric`, `isOverdueVehicle` follow the guide's `is<Parent>` and `is<Class>` pattern. They illustrate; they are not taken from an export.
- The Turtle for `Customer`/`Garage`, `OverdueVehicle` and `isComponentOf` comes from `regles.md` (C07, C06, O06 examples). The hybrid example comes from C03.
- The bolt/engine/vehicle example is pedagogical, not in the repository.
- No client name, no quote. Humanizer pass done at the end of L54 (see `journal/L54/humaniseur.md`). English link targets: `.en.md` guide files.
