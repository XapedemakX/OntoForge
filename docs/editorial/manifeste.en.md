# The OntoForge manifesto

Draft by the editorialist (`edito`), lot L54. English source; French translation in `manifeste.md`. Nothing is published.

OntoForge is a workbench for modelling: design an ontology, check it, document it, version it. It also carries the ontology into a graph database, and that is where things get complicated.

An ontology describes a domain with rigour. A graph database stores data and checks it. The two do not say the same thing, and moving from one to the other loses some of it.

Class disjointness, a class defined by its properties, a cardinality, a transitive property: OWL expresses and infers them. A property graph ignores them or checks them another way. Many tools skip over these gaps in silence. You find out in production.

OntoForge starts from another principle.

1. What is trivial is transposed without asking you.
2. What is lost, or may be lost, is put in front of you, with one recommendation per target and its cost.
3. You decide. The decision is written down: who, when, why.
4. Until you decide, the recommendation applies and the report keeps track of what stays open.
5. What the tool cannot do, it says. The generated code has not yet been compiled or run on a real database, and the README says so.

An assistant helps you draw and explain. It proposes, you apply.

OntoForge does not promise a lossless transposition. It promises that you will know what was lost, and why.
