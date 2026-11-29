# Manifeste d'OntoForge

Brouillon de l'éditorialiste (`edito`), lot L54. Rien n'est publié.

OntoForge est un atelier pour modéliser : concevoir une ontologie, la vérifier, la documenter, la versionner. Il sert aussi à la faire passer dans une base graphe, et c'est là que les choses se compliquent.

Une ontologie décrit un domaine avec rigueur. Une base graphe stocke des données et les contrôle. Les deux ne disent pas la même chose, et le passage de l'une à l'autre perd des choses.

Une disjonction de classes, une classe définie par ses propriétés, une cardinalité, une propriété transitive : OWL les exprime et les infère. Un property graph les ignore ou les contrôle autrement. Beaucoup d'outils passent sur ces écarts en silence. On s'en aperçoit en production.

OntoForge part d'un autre principe.

1. Ce qui est trivial est transposé sans qu'on vous le demande.
2. Ce qui se perd, ou risque de se perdre, est mis devant vous, avec une recommandation par cible et ce qu'elle coûte.
3. Vous décidez. La décision est écrite : qui, quand, pourquoi.
4. Tant que vous n'avez pas décidé, la recommandation s'applique et le rapport garde la trace de ce qui reste ouvert.
5. Ce que l'outil ne sait pas faire, il le dit. Le code généré n'a pas encore été compilé ni exécuté sur une base réelle, et c'est écrit dans le README.

Un assistant aide à dessiner et à expliquer. Il propose, vous appliquez.

OntoForge ne promet pas de transposition sans perte. Il promet que vous saurez ce qui a été perdu, et pourquoi.
