# L78 : défauts, limites et points À VÉRIFIER

| # | Constat | Gravité | Traitement |
|---|---|---|---|
| 1 | Le schéma JSON officiel n'a pas pu être récupéré (outil de lecture : résumés seulement ; `curl` vers neo4j.com bloqué par le proxy). Notre `ogs_schema.json` est écrit d'après la documentation. | Moyen | À valider avec `check-jsonschema` sur le schéma 3.0.0 ou une bibliothèque officielle avant toute diffusion publique |
| 2 | Sémantique des extrémités `from` / `to` (décompte par nœud à l'extrémité) déduite de l'exemple « every movie has at least one actor » | Moyen | Avertissement `OGS-CARDINALITY` dans chaque export ; à confirmer sur un exemple officiel avec `max_count` |
| 3 | `extensions` d'une propriété (« custom data ») : objet libre ou `{custom: …}` ? | Bas | Rien n'est écrit à ce niveau ; données par propriété dans `custom` du porteur |
| 4 | Syntaxe des ids (`nodes`, `relationships`) non documentée | Bas | Ids en `[a-z0-9-]`, 64 caractères au plus : valides sous toute règle plausible |
| 5 | Version 3.0.0 : trois majeures en six semaines, une 4.0 est plausible | Moyen | Constante `OGS_SPEC_VERSION`, schéma et tests à mettre à jour ensemble |
| 6 | `KEY`, `EXISTS`, `PROPERTY_TYPE` écrits sans distinction d'édition ; un consommateur Community peut échouer | Moyen | Avertissement `OGS-ENTERPRISE` ; option Community proposée (D-L78-05) |
| 7 | Plein texte multi-labels scindé par label (règle de la spec) : noms différents du DDL | Bas | Avertissement `OGS-FULLTEXT-SPLIT`, test qui admet ce seul écart |
| 8 | Pas d'`aliases`, pas de bornes de cardinalité ≥ 2 dans `count`, pas de `tools` | Bas | Propositions D-L78-02 à 04 |
| 9 | Test préexistant en échec sur `main` : `tests/test_collab.py::test_l40_02_no_read_route_modifies_the_project_folder` (75 contre 76 routes servies avant et après L78) | Info | Non causé par le lot ; vérifié en le lançant sur `main` |
| 10 | Export de 6 000 éléments (3 000 nœuds, 3 000 relations) : environ 3,7 s, 3,7 Mo JSON | Bas | Plafond de 16 Mio au document ; synchrone dans la requête |
| 11 | `yaml.safe_dump` n'écrit pas de commentaire : pas d'en-tête lisible dans le fichier YAML | Info | Le bloc d'avertissements est dans le document |
| 12 | Les validations rattachées à un type de relation s'écrivent sur chaque paire du même type | Bas | Doublons possibles en données personnalisées ; sans effet sur la spec |
