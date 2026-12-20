# Revue neo4j, lot L78 (export OGS)

Relecteur : neo4j (rôle tenu par l'agent du lot ; la revue n'est donc pas indépendante : une seconde lecture par un autre agent reste souhaitable avant fusion). Base : branche `lot/L78-export-ogs`. Méthode : export réel de `samples/automaint` et `samples/trap` (`docs/exemples/ogs/`), comparaison avec `schema.cypher`, lecture de `targets/ogs.py` et de la spec (`spec-ogs.md`).

## Verdict : ACCEPTÉ AVEC RÉSERVES (aucun bloquant côté code ; deux réserves de validation externe avant diffusion publique)

## Conforme (vérifié)
- Structure : `schema`, `version`, `id` présents ; `nodes` / `relationships` en tables ; relations avec `type`, `from`, `to` ; aucun champ inconnu (schéma maison, `additionalProperties: false`) ; règles de la page Rules contrôlées par `validate_rules` (références, unicité, longueurs, décomptes).
- Noms : chaque nom de contrainte ou d'index de l'export existe dans `schema.cypher` (actif ou section Enterprise), même algorithme `_Names` dans le même ordre ; seule exception voulue, le plein texte scindé par label.
- Contraintes : clé composite ou simple → `KEY` (le DDL pose UNIQUE en Community et NODE KEY en Enterprise ; l'OGS n'a qu'une forme : `KEY`) ; existence et type en Enterprise comme le DDL ; propriétés héritées exclues comme dans le DDL (contrainte sur le label ancêtre) ; contrainte de relation dédupliquée par type.
- Types : `PG_TO_CYPHER_TYPE` réutilisé, donc mêmes types que `IS :: <TYPE>` ; listes en `LIST<T>` ; décimal en FLOAT avec avertissement.
- Aucune sortie existante modifiée : `neo4j.generate()` non touché ; route `generate/{target}` et zip inchangés (test API compare avant / après) ; route OGS en lecture seule, pas d'historique.
- Cypher : aucun Cypher n'est produit, donc aucune injection Cypher possible ici.

## Réserves
1. **MOYEN : schéma officiel non utilisé.** La validation repose sur notre schéma, écrit d'après la doc. Un champ obligatoire ou une contrainte de motif absents de la doc passeraient inaperçus. À faire : valider `docs/exemples/ogs/*.yaml` avec `check-jsonschema --schemafile https://neo4j.com/docs/ontology-graph-spec/3.0.0/schema.json` (ou une bibliothèque officielle) depuis un poste ayant accès à neo4j.com.
2. **MOYEN : sémantique des extrémités de relation** (`from` / `to` : décompte par nœud à cette extrémité) lue par déduction ; une inversion transposerait toutes les cardinalités. Avertissement présent dans chaque export.
3. **BAS : KEY / EXISTS / PROPERTY_TYPE sans option Community** (D-L78-05).
4. **BAS : `reference`** reprend l'IRI du terme ; usage détourné par rapport à « ressource externe décrivant l'élément » (D-L78-07).
5. **BAS : héritage** : les propriétés héritées ne sont pas recopiées sur le sous-type ; un consommateur qui ne suit pas `implied` verra un sous-type incomplet. Documenté (`OGS-IMPLIED`).

## Revue de sécurité du diff (CWE)
- **Injection YAML / JSON (CWE-116, CWE-94)** : le document est un dict Python sérialisé par `yaml.safe_dump` ou `json.dumps` ; aucune concaténation. Test : 28 chaînes hostiles (`yes`, `null`, `<<`, `!tag`, `--- !!python/object/apply:os.system`, `\x00`, demi-paire de substitution, U+2028, NEL, 5 000 caractères, sauts de ligne avec `- d`) en nom de label, de propriété, de relation, description, motif, IRI : relecture par `yaml.safe_load` = document d'origine, schéma et règles valides.
- **Désérialisation** : le module n'appelle jamais `yaml.load` ni `unsafe_load` ; le test relit avec `safe_load`.
- **Déni de service (CWE-400)** : plafonds `LIMITS` (document 16 Mio → 413, constats 1 000, avertissements 400, validations 200 par élément, valeurs de référence 500, descriptions 1 024, noms 800, profondeur de `_json_safe` 6) ; passes linéaires (index des validations et des noms de relation construits une fois) ; 6 000 éléments en environ 3,7 s. Le paramètre `model_version` est borné à 64 caractères par FastAPI (422 au-delà, testé) ; `format` est une liste fermée. Limite restante : la génération reste synchrone dans la requête.
- **Fuite d'information (CWE-200)** : le document ne contient que ce que l'ontologie du projet contient (IRI, libellés, constats) ; aucun chemin de fichier, secret, nom de compte ou date ; le nom de fichier proposé est un slug ASCII ; côté front, `safeFilename` borne encore le nom reçu. L'accès est classé « lecture » (propriétaire, éditeur, lecteur), comme l'export des fichiers générés existant l'est déjà pour un lecteur via la justification.
- **Contrôle d'accès (CWE-862)** : sans classement dans `collab/routes.py` la route était refusée (403 « Route non classée »), test de classement `test_every_route_is_classified` vert.
- **XSS** : l'aperçu passe par `CodeEditor` en lecture seule (CodeMirror échappe), les avertissements sont rendus par React (texte) ; aucun `dangerouslySetInnerHTML` (test).
- Réponse JSON, pas de HTML renvoyé ; pas de requête sortante.

## Comparaison OGS et DDL (ce qui est perdu en passant à l'OGS)
| Dans le DDL | Dans l'OGS |
|---|---|
| UNIQUE Community et NODE KEY Enterprise séparés | un seul `KEY` : une base Community ne peut pas l'appliquer |
| Requêtes de détection (`validation.cypher`) | décrites en données personnalisées, non exécutables |
| Templates d'ingestion `MERGE` | rien (les mappings de sources de l'OGS sont hors périmètre) |
| Index plein texte unique multi-labels | un index par label |
| Types, existence, unicité, index | portés tels quels |
| Cardinalités de relation (commentaires + requêtes) | `count` / `min_count` / `max_count` descriptifs, 4 valeurs seulement |
| Relation symétrique (requête non orientée) | une seule direction + `custom.symmetric` |
| Matérialisations, fermetures | liste en données personnalisées, sans calcul |
| Pertes (constats `lost`) | liste des constats et avertissements par règle |
| Version Neo4j / Cypher visées | non portées (le format ne les connaît pas) |

## Skill
`skills/neo4j-schema-design/SKILL.md` §8 ajouté. À retenir : toujours rattacher un index ou une contrainte au nœud qui porte la propriété ; ne jamais présenter les cardinalités OGS comme appliquées.
