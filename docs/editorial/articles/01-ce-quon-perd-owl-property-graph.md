---
statut: brouillon, traduction du texte anglais 01-what-you-lose-owl-to-property-graph.en.md (source, à réaligner), non publié
auteur: edito
lot: L54
sources: README.md, docs/guide/regles.md, docs/guide/utilisateur.md (section 9), docs/guide/limites.md
---

# Ce qu'on perd en passant d'OWL à un property graph, et comment l'arbitrer

Vous avez une ontologie OWL qui décrit un domaine avec soin. Vous devez en faire un modèle pour une base graphe. Une partie du travail est mécanique. Une autre partie ne l'est pas, et c'est celle qu'on oublie.

Cet article suit un exemple : un petit domaine de maintenance automobile, celui de l'exemple *automaint* livré avec OntoForge. Les règles citées (`C03`, `C06`, `C07`, `O06`) sont celles du catalogue de transposition, expliquées une par une dans `docs/guide/regles.md`.

## Deux modèles, deux questions

Une ontologie OWL dit ce qui est vrai ou possible. Elle permet à un raisonneur de déduire des faits qu'on n'a pas écrits. Elle n'interdit presque rien : ce qu'elle n'affirme pas reste simplement inconnu (c'est l'hypothèse du monde ouvert).

Un property graph stocke des nœuds, des arêtes et des propriétés. Il ne déduit rien. Ce qui n'est pas dans la base n'existe pas, et deux noms différents désignent deux choses différentes (monde clos).

Passer de l'un à l'autre n'est donc pas une conversion de format. Un axiome qui exprimait une déduction doit devenir un contrôle, un calcul, ou disparaître.

## Ce qui passe tout seul

Trois correspondances sont directes, et OntoForge les applique sans rien demander :

- une classe devient un type de nœud (Curiosity) ou un label (Neo4j), règle `C01` ;
- une propriété de données devient une propriété du nœud, règle `D01` ;
- une propriété objet devient une arête, règle `O01`.

Si vous n'avez que ça, vous avez fini. Cela arrive rarement.

## Ce qui demande un choix

Prenons un véhicule hybride, à la fois à essence et électrique.

```turtle
ex:Petrol   a owl:Class .
ex:Electric a owl:Class .
ex:Hybrid   a owl:Class ; rdfs:subClassOf ex:Petrol, ex:Electric .
```

En OWL, un hybride est un véhicule à essence et un véhicule électrique. Dans Neo4j, un nœud peut porter plusieurs labels : la recommandation de la règle `C03` est `multi_label`. Côté Curiosity, un nœud a un seul type. La recommandation est alors un parent principal, et les autres appartenances deviennent des booléens `isPetrol` ou `isElectric`. L'appartenance aux parents secondaires est conservée, mais l'inférence d'appartenance disparaît.

Aucune des deux options n'est fausse. Laquelle convient dépend de la façon dont vous interrogerez les données. C'est un constat « à arbitrer » : l'outil recommande, vous décidez.

## Ce qui se perd

Certains axiomes n'ont pas d'équivalent natif. OntoForge les classe « perdus » : sans compensation, la perte est certaine.

### Une disjonction de classes (`C07`)

```turtle
ex:Customer owl:disjointWith ex:Garage .
```

En OWL : un individu ne peut pas être à la fois client et garage. Aucune base graphe n'empêchera un nœud de porter les deux types. La disjonction devient un contrôle à l'ingestion ou une requête qui détecte les nœuds portant les deux labels.

### Une classe définie par ses propriétés (`C06`)

```turtle
ex:OverdueVehicle owl:equivalentClass [ owl:intersectionOf ( ex:Vehicle
    [ a owl:Restriction ; owl:onProperty ex:hasDefect ; owl:someValuesFrom ex:Defect ] ) ] .
```

Un raisonneur range de lui-même dans `OverdueVehicle` tout véhicule qui a un défaut. Il n'y a pas de raisonneur côté property graph. L'appartenance doit être calculée et stockée, ou perdue. Pour Curiosity, la recommandation est un booléen `isOverdueVehicle` calculé par le connecteur à l'ingestion. Pour Neo4j, c'est un label calculé par une requête de classification rejouée après chaque ingestion.

### Une propriété transitive (`O06`)

```turtle
ex:isComponentOf a owl:ObjectProperty, owl:TransitiveProperty .
```

Si un boulon est composant d'un moteur, et le moteur d'un véhicule, un raisonneur déduit que le boulon est composant du véhicule. Neo4j sait suivre un chemin de longueur variable à la lecture (`-[:IS_COMPONENT_OF*1..]->`), sans rien stocker. Pour Curiosity, le guide recommande de matérialiser la fermeture : une arête dérivée recalculée après l'ingestion.

## Trois compensations

Les trois exemples reviennent à trois gestes :

| Compensation | Ce que ça fait | Ce que ça coûte |
|---|---|---|
| Validation | un contrôle à l'ingestion ou une requête de détection signale la violation | rien n'est bloqué par la base elle-même |
| Requête | le résultat est recalculé à la lecture | coût à chaque lecture, rien n'est stocké |
| Matérialisation | le résultat est calculé après l'ingestion et stocké | il faut le recalculer quand les données changent |

La validation mérite une remarque : transformer un axiome OWL en contrainte est un renforcement. En OWL, « un ordre de réparation a au moins un technicien » ne signifie pas que la donnée doit être présente, seulement qu'elle existe quelque part, connue ou non. Une validation qui refuse l'ordre sans technicien dit autre chose. Le rapport de transposition le rappelle à chaque fois.

## Arbitrer sans se perdre

Une ontologie réelle produit vite des dizaines de constats. Sur l'exemple *automaint*, le guide indique 48 constats à arbitrer pour Neo4j avant de retirer ceux qui n'ont pas de vrai choix, et 19 après. Ces chiffres évoluent avec le moteur : le guide fait foi.

OntoForge réduit la charge de trois façons.

- Les constats sans vrai choix (l'autre option revient seulement à abandonner la contrainte) sont reclassés en automatiques, avec le motif affiché.
- Les décisions peuvent se prendre par règle, ou par branche d'une hiérarchie : une décision par racine évite d'aplatir une branche et d'en garder une autre.
- Chaque décision accepte une raison en une ligne. Le compte et la date sont enregistrés.

Les pertes (`lost`) ne sont jamais reclassées d'office : une personne les arbitre toujours. Tant que vous n'avez pas décidé, la recommandation s'applique. Le modèle et les exports restent complets, et le rapport signale ce qui reste ouvert.

À la fin, le dossier de justification (HTML autonome ou Markdown) rassemble le modèle retenu, ce qui est perdu, ce qui est compensé, les décisions humaines avec leur auteur, leur date et leur raison, les recommandations non suivies et ce qui reste à arbitrer.

## Ce que l'outil ne garantit pas encore

Le code C# généré pour Curiosity n'a pas été compilé : l'environnement de construction n'avait pas de SDK .NET. Les appels incertains portent la mention `À VÉRIFIER`. Le Cypher Neo4j n'a pas été exécuté sur une base réelle. L'assistant IA n'a été éprouvé sur aucun vrai modèle. La liste complète est dans `docs/guide/limites.md`.

Si vous essayez l'outil, le parcours de démonstration du README dure environ dix minutes et part de l'exemple *automaint*. L'ontologie « piège » (*trap*) exerce les 66 règles.

---

## Notes de relecture (à retirer avant publication)
- Chiffres 48 → 19 (Neo4j) tirés de `docs/guide/utilisateur.md` section 9, « Constats sans choix à faire ». À revérifier à la date de publication.
- Noms `isPetrol`, `isElectric`, `isOverdueVehicle` : suivent le motif `is<Parent>` et `is<Classe>` du guide ; ils illustrent, ils ne sont pas relevés dans un export.
- L'exemple Turtle `Customer`/`Garage`, `OverdueVehicle` et `isComponentOf` vient de `regles.md` (exemples C07, C06, O06). L'exemple hybride vient de C03.
- Détail de l'affirmation sur « un boulon » : exemple pédagogique, pas dans le dépôt.
- Aucun nom de client, aucune citation. La version anglaise est le texte source (`01-what-you-lose-owl-to-property-graph.en.md`).
- Passage de l'humaniseur fait en fin de L54 (voir `journal/L54/humaniseur.md`).
