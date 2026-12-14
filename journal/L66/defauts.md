# L66 : défauts relevés (hors périmètre corrigé)

| Fichier:ligne | Constat | Gravité |
|---|---|---|
| `backend/ontoforge/targets/curiosity.py:749` (`_validation_graph_checks`) | Une validation de relation portée par une sous-classe aplatie (`params.discriminator` / `values`, posée par `mapping/rules/objects.py:495` pour O09/O10/O16) est contrôlée sur **tous** les nœuds du type racine (`KeysOf(<racine>)`, aucun filtre sur le discriminant). Reproduit : `Special ⊑ Item`, `Special ⊑ rel some Other`, Curiosity → `Report` sur chaque `Item` sans `Rel`, y compris ceux qui ne sont pas `Special` (faux positifs, code de sortie 2). | Moyenne |
| `backend/ontoforge/targets/neo4j.py:627` et suivantes (`_validation`, cardinalité / existence sur relation) | Même lecture du code : `params.discriminator` n'est pas utilisé dans le `MATCH`. Ne se produit qu'en mode aplati (rare en Neo4j, multi-labels par défaut) : À CONFIRMER par génération. | Faible |

Pour les nœuds de référence (L66), ces restrictions de sous-classe aplatie ne sont pas transformées en contrôle faux : elles sont
signalées « non reportées, à arbitrer » (`data.reference_edge_check`). Correction proposée pour les deux générateurs : filtrer
par discriminant (`KeysOf` restreint aux clés dont le discriminant est dans `values` ; Neo4j `WHERE n.<discriminant> IN [...]`).
