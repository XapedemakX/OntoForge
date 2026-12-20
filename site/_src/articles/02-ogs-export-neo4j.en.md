<!-- Copy of edito's draft (lot L80, docs/editorial/articles/), humanizer pass done. Do not edit here: copy again after review. -->
# The OGS export: what it is, what OntoForge does with it, what it leaves out

For a Neo4j target, OntoForge writes a Cypher DDL and can now also export the same schema in the Neo4j Ontology Graph Specification, OGS. The DDL is `schema.cypher`, plus ingestion and validation queries. This article says what that format is, what the export contains, what it loses from OWL and SHACL, and why it sits next to the DDL without replacing it.

Two limits first. The export is one-way: OntoForge has no OGS import. And OntoForge has no affiliation with Neo4j. The rules cited (`C07`, `O06`) come from the transposition catalogue, in `docs/guide/regles.en.md`.

## What OGS is

OGS is a YAML or JSON document that describes a property graph schema: nodes, relationships, typed properties, constraints and indexes. Neo4j publishes it as a specification. OntoForge targets version 3.0.0, which the repository of the specification distributes under the Apache 2.0 licence (we read its `LICENSE` file on 19 December 2026).

It is a schema for a property graph. It is neither RDF nor OWL, so it has no field for an equivalent class or a transitive property. It is also strict: the documentation says a field it does not define is "not allowed". The format moves quickly. The announcement of 5 November cited versions 1.0.0 and 1.1.0, and the current one is 3.0.0. The version number is a single constant in our code.

## What OntoForge exports

With the Neo4j target, a panel appears under the justification file. You choose YAML or JSON, generate a preview, read the warnings, then copy or download `<name>.ogs.yaml`. The export is read-only: it writes nothing to the project or to its history.

The mapping is short:

- a class becomes a node, and the labels of its ancestors go in `implied`;
- an object property becomes a relationship with a `from` and a `to`;
- a data property becomes a typed property;
- keys, uniqueness, existence and type become constraints, and indexes become indexes.

The names are the same as in `schema.cypher`, so both files describe one model. One exception: a full-text index over several labels is split per label, because the format requires it. A warning says so.

Here is an excerpt from the automaint example, in `docs/exemples/ogs/automaint.ogs.yaml`:

```yaml
applies-to-model:
  type: APPLIES_TO_MODEL
  from:
    node: recall
    min_count: 1
  to:
    node: vehicle-model
```

In the source ontology, a recall applies to at least one vehicle model (`Recall ⊑ appliesToModel min 1`). The export writes that as a lower bound of 1 on the `recall` end.

## What you lose from OWL and SHACL

The export carries a warnings block, in the interface and inside the document (`extensions.custom.ontoforge.warnings`). It sorts each point as lost, approximated or good to know. The Interoperability page of the specification lists what the format does not carry.

| In your ontology | In OGS | What OntoForge does |
|---|---|---|
| Class disjointness (`C07`) | no field | warning "lost"; the finding stays in the transposition report |
| Transitive property (`O06`) | no field | same |
| Equivalence, union, restrictions, individuals, inference | not covered: OWL is out of scope | listed in the warnings; the report keeps the detail |
| `sh:not`, `sh:and`, `sh:or`, qualified cardinality, SHACL-SPARQL, severity | no field | listed in the warnings |
| Symmetric or undirected relationship | none: a relationship always has a direction | stays in the report |
| Cardinality `0..1`, `1`, `0..*`, `1..*` | `count`, `min_count`, `max_count`, descriptive only | written, with a warning that nothing enforces them |
| Exact bound of 2 or more | `max_count` could hold it | not written there: it stays in custom data and in `validation.cypher` |
| Enumeration, pattern | `one_of` (strings only), `pattern`, descriptive only | written, with the same warning |
| Enumeration and pattern together (`sh:in` and `sh:pattern`) | the two exclude each other | `one_of` is kept, the pattern goes to custom data |
| Decimal numbers | no decimal type | FLOAT, with a loss warning |

A note on cardinalities. The documentation describes the counts as "per node at this end". Neither Neo4j nor the format checks them against your data. What the database enforces comes from constraints: key, uniqueness, existence, type. The queries of `validation.cypher` stay the only check on a cardinality.

Inheritance is approximated too. The ancestors' labels are written in `implied`, but inherited properties are not copied onto the subtype. The documentation does not say whether tools apply `implied`.

Last, a point from our first article: a `KEY` or `EXISTS` constraint is stricter than the OWL axiom it comes from, and the export says so.

## What we have not verified

Three points are open. Each is marked `À VÉRIFIER` in the export or in `docs/guide/limites.en.md`.

- The official JSON Schema was not used. We could not retrieve its text, and we did not rebuild it from memory. Our examples are checked against a schema we wrote from the documentation. It is stricter than the official one on some points and does not replace it. Before any public use, validate an export with an official validator.
- The direction of `from` and `to` is deduced. The documentation does not explain it. We read it from one example, "every movie has at least one actor": the count is seen from each node at that end. If Neo4j reads it the other way, our counts are swapped. Every export carries a warning about it, `OGS-CARDINALITY`.
- The editions. `KEY`, `EXISTS` and `PROPERTY_TYPE` are Enterprise constraints on Neo4j 5. The format says nothing about editions, so a Community tool may fail to create them. The DDL keeps them in a separate, commented section. The OGS export writes them all, and the warning `OGS-ENTERPRISE` says so.

Two more facts. The repository records no test of an OntoForge export with a Neo4j tool. And the generated Cypher has not been run on a real database.

## Why keep it next to the DDL

The Cypher DDL stays the main output. It is what you run. It comes with the ingestion and validation queries, which OGS cannot hold.

We keep the OGS export for four reasons:

- it describes the schema in a published, versioned format that other tools may read;
- it uses the same names as the DDL, so you can compare the two files;
- it lists what it loses inside the file, so a reader of the document knows the loss exists;
- it costs little: it changes nothing in the project.

We do not promise that a Neo4j tool will accept the file. The format describes where a database would enforce, and it may change again.

## Try it

Choose the Neo4j target, open the panel under the justification file, and generate the preview. The generated examples are in `docs/exemples/ogs/`. The user guide describes the panel in its "OGS export" section.
