<!-- Copie du brouillon d'edito (lot L80, docs/editorial/articles/), relu par l'humaniseur. Ne pas modifier ici : recopier après relecture. -->
# L'export OGS : ce que c'est, ce qu'OntoForge en fait, ce qu'il laisse de côté

Pour une cible Neo4j, OntoForge génère un DDL Cypher et peut maintenant exporter aussi le même schéma dans la Neo4j Ontology Graph Specification, OGS. Le DDL, c'est `schema.cypher`, plus des requêtes d'ingestion et de validation. Cet article dit ce qu'est ce format, ce que l'export contient, ce qu'il perd d'OWL et de SHACL, et pourquoi il se place à côté du DDL sans le remplacer.

Deux limites d'abord. L'export va dans un seul sens : OntoForge n'a pas d'import OGS. Et OntoForge n'est affilié en rien à Neo4j. Les règles citées (`C07`, `O06`) viennent du catalogue de transposition, dans `docs/guide/regles.md`.

## Ce qu'est l'OGS

L'OGS est un document YAML ou JSON qui décrit le schéma d'un property graph : nœuds, relations, propriétés typées, contraintes et index. Neo4j le publie comme une spécification. OntoForge vise la version 3.0.0, que le dépôt de la spécification distribue sous licence Apache 2.0 (nous avons lu son fichier `LICENSE` le 19 décembre 2026).

C'est un schéma de property graph, ni RDF ni OWL : aucun champ pour une classe équivalente ou une propriété transitive. Il est aussi strict : la documentation dit qu'un champ qu'il ne définit pas est « not allowed ». Le format bouge vite. L'annonce du 5 novembre citait les versions 1.0.0 et 1.1.0, la version courante est la 3.0.0. Dans notre code, le numéro de version est une constante unique.

## Ce qu'OntoForge exporte

Avec la cible Neo4j, un panneau apparaît sous le dossier de justification. Vous choisissez YAML ou JSON, générez un aperçu, lisez les avertissements, puis copiez ou téléchargez `<nom>.ogs.yaml`. L'export est en lecture seule : il n'écrit rien dans le projet ni dans son historique.

La correspondance est courte :

- une classe devient un nœud, et les labels de ses ancêtres vont dans `implied` ;
- une propriété objet devient une relation avec un `from` et un `to` ;
- une propriété de données devient une propriété typée ;
- clé, unicité, existence et type deviennent des contraintes, et les index deviennent des index.

Les noms sont ceux de `schema.cypher` : les deux fichiers décrivent un même modèle. Une exception : un index plein texte sur plusieurs labels est scindé par label, parce que le format l'exige. Un avertissement le dit.

Voici un extrait de l'exemple automaint, dans `docs/exemples/ogs/automaint.ogs.yaml` :

```yaml
applies-to-model:
  type: APPLIES_TO_MODEL
  from:
    node: recall
    min_count: 1
  to:
    node: vehicle-model
```

Dans l'ontologie source, un rappel concerne au moins un modèle de véhicule (`Recall ⊑ appliesToModel min 1`). L'export l'écrit comme une borne basse de 1 du côté `recall`.

## Ce qu'on perd d'OWL et de SHACL

L'export porte un bloc d'avertissements, dans l'interface et dans le document (`extensions.custom.ontoforge.warnings`). Chaque point y est classé : perdu, approximé ou à savoir. La page Interoperability de la spécification liste ce que le format ne porte pas.

| Dans votre ontologie | Dans l'OGS | Ce que fait OntoForge |
|---|---|---|
| Disjonction de classes (`C07`) | aucun champ | avertissement « perdu » ; le constat reste dans le rapport de transposition |
| Propriété transitive (`O06`) | aucun champ | idem |
| Équivalence, union, restrictions, individus, inférence | non couverts : OWL est hors périmètre | listés dans les avertissements ; le rapport garde le détail |
| `sh:not`, `sh:and`, `sh:or`, cardinalité qualifiée, SHACL-SPARQL, sévérité | aucun champ | listés dans les avertissements |
| Relation symétrique ou non orientée | aucune : une relation a toujours un sens | reste dans le rapport |
| Cardinalité `0..1`, `1`, `0..*`, `1..*` | `count`, `min_count`, `max_count`, descriptifs seulement | écrite, avec un avertissement : rien ne l'impose |
| Borne exacte de 2 ou plus | `max_count` pourrait la porter | pas écrite à cet endroit : elle reste en données personnalisées et dans `validation.cypher` |
| Énumération, motif | `one_of` (chaînes seulement), `pattern`, descriptifs seulement | écrits, avec le même avertissement |
| Énumération et motif ensemble (`sh:in` et `sh:pattern`) | les deux s'excluent | `one_of` est gardé, le motif passe en données personnalisées |
| Nombres décimaux | pas de type décimal | FLOAT, avec un avertissement de perte |

Une précision sur les cardinalités. La documentation décrit les décomptes comme « per node at this end ». Ni Neo4j ni le format ne les vérifient sur vos données. Ce que la base impose vient des contraintes : clé, unicité, existence, type. Les requêtes de `validation.cypher` restent le seul contrôle d'une cardinalité.

L'héritage est aussi approximé. Les labels des ancêtres sont écrits dans `implied`, mais les propriétés héritées ne sont pas recopiées sur le sous-type. La documentation ne dit pas si les outils appliquent `implied`.

Dernier point, repris de notre premier article : une contrainte `KEY` ou `EXISTS` est plus stricte que l'axiome OWL dont elle vient, et l'export le dit.

## Ce que nous n'avons pas vérifié

Trois points restent ouverts. Chacun est marqué `À VÉRIFIER` dans l'export ou dans `docs/guide/limites.md`.

- Le schéma JSON officiel n'a pas été utilisé. Nous n'avons pas pu en récupérer le texte, et nous ne l'avons pas reconstitué de mémoire. Nos exemples sont contrôlés par un schéma que nous avons écrit d'après la documentation. Il est plus strict que l'officiel sur certains points et ne le remplace pas. Avant tout usage public, validez un export avec un validateur officiel.
- Le sens de `from` et `to` est déduit. La documentation ne l'explique pas. Nous l'avons lu dans un exemple, « every movie has at least one actor » : le décompte se voit depuis chaque nœud situé à cette extrémité. Si Neo4j le lit à l'inverse, nos décomptes sont échangés. Chaque export porte un avertissement à ce sujet, `OGS-CARDINALITY`.
- Les éditions. `KEY`, `EXISTS` et `PROPERTY_TYPE` sont des contraintes Enterprise sur Neo4j 5. Le format ne dit rien des éditions : un outil Community peut échouer à les créer. Le DDL les range dans une section à part, commentée. L'export OGS les écrit toutes, et l'avertissement `OGS-ENTERPRISE` le signale.

Deux faits de plus. Le dépôt ne garde la trace d'aucun essai d'un export OntoForge avec un outil Neo4j. Et le Cypher généré n'a pas été exécuté sur une base réelle.

## Pourquoi le garder à côté du DDL

Le DDL Cypher reste la sortie principale. C'est lui que vous exécutez. Il vient avec les requêtes d'ingestion et de validation, que l'OGS ne peut pas contenir.

Nous gardons l'export OGS pour quatre raisons :

- il décrit le schéma dans un format publié et versionné, que d'autres outils peuvent lire ;
- il reprend les noms du DDL : vous pouvez comparer les deux fichiers ;
- il liste ce qu'il perd dans le fichier même, donc quiconque lit le document sait que la perte existe ;
- il coûte peu : il ne modifie rien dans le projet.

Nous ne promettons pas qu'un outil Neo4j acceptera le fichier. Le format décrit là où une base imposerait, et il peut encore changer.

## Essayer

Choisissez la cible Neo4j, ouvrez le panneau sous le dossier de justification et générez l'aperçu. Les exemples générés sont dans `docs/exemples/ogs/`. Le guide décrit le panneau dans sa section « Export OGS ».
