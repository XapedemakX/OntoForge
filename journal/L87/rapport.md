# L87 : valeurs mixtes (20/12/2026)

Décision de Jerem (D-L86-01 A, révise D-L75-01 ; D-L87-01 CONFIRMÉ sur le principe) : dans une phrase qui mêle des valeurs **connues** (individus chargés) et **inconnues**, les connues sont lues en individus exacts et seules les inconnues restent en texte (« contient », casse et accents ignorés). Conséquence assumée : « renault » ne trouve plus « Renault Trucks » dans ce cas mixte.

## Ce qui change

- **Représentation** : un groupe OU de la variable (`Cond` group `or`) : un critère `in_values` sur les IRI connues + un `text_contains` (`fold`, texte tapé) par mot inconnu. SPARQL : `FILTER(?brand IN (am:brand_renault) || EXISTS { ?brand am:displayName ?n . FILTER(REGEX(STR(?n), "<accent_regex>", "i")) })`. Posé dans `a.guided.logic` (donc le SPARQL de la barre, le guidé et les traductions partent du même arbre) ; `logic_tree` / `logicTree` reprennent le groupe existant.
- **Contrat : aucun écart.** Le schéma ne mélange pas IRI et texte dans un même filtre, mais un groupe de deux sortes de critères simples est permis : `query-tree.schema.json` / `analysis.schema.json` inchangés, pas de nouveau code de note (donc pas de note « lu en texte » ; à décider si Jerem la veut).
- **Gardé** : homonymes non tranchés (texte pour tout, choix proposés), mot valeur et classe (la classe), source lente (texte pour tout), seuil (mot pas encore cherché : chargé d'abord, puis mixte). Aussi : variable niée (le filtre y est déjà refusé, avant comme après), plus de 18 mots inconnus ou valeur de plus de 200 caractères (bornes de `validate_structure`) : repli texte pour tout, jamais une erreur. Inconnue sans rien de cherchable : note `value_not_searchable`, seules les connues restent (`VALUES`).
- Fichiers : `backend/ontoforge/queries/search.py`, `qgi/packages/core/src/parse.ts`, `qgi/tools/export_fixtures.py` (5 cas ajoutés), docs fr/en, `skills/graph-query-translation/SKILL.md`.

## Tableau cas -> avant -> après (recette, 81 vérifications : 81/81 ; 12 sondes)

| Cas | Avant (D-L75-01) | Après | Trouvées (SPARQL rejoué) |
|---|---|---|---|
| m1 « … made by renault or mann » (local, nommé, temporaire) | REGEX pour tout | `IN (am:brand_renault)` OU REGEX « mann » ; guidé « Marque est l'un de Renault ou nom affiché contient « mann » » | Renault |
| m2 deux connues + une inconnue (renault, toyota, mann) | REGEX pour tout | `IN (renault, toyota)` OU REGEX | Renault, Toyota |
| m3 tout connu (renault or toyota) | `VALUES` | `VALUES` (inchangé) | Renault, Toyota |
| m4 tout inconnu (mann or zorglub) | REGEX | REGEX (inchangé) | aucune |
| m5 homonyme + connue (renault x2, toyota) | REGEX pour tout, 2 choix | idem (inchangé, aucun choix automatique) | n/a |
| m5b homonyme choisi + inconnue | REGEX pour tout | `IN (choisi)` OU REGEX | n/a |
| m6 classe au-dessus du seuil (150 marques, seuil 100), toyota or mann | REGEX pour tout | `IN (toyota)` OU REGEX (après la recherche par préfixe des deux mots) | n/a |
| m7 « renault or zorglub » (avec « Renault Trucks » dans les données) | REGEX : Renault ET Renault Trucks | `IN` OU REGEX | Renault seule : « Renault Trucks » n'est plus trouvée (assumé) |
| m8 « renault or trucks » | REGEX pour tout | `IN (renault)` OU REGEX « trucks » | Renault, Renault Trucks (par « trucks ») |
| m9 « renault » seul | `VALUES` | `VALUES` (inchangé) | Renault seule |

Captures : `journal/L87/screens/apres-*` (`-1-barre`, `-2-guide`), résultats bruts `resultats-apres.json`. Constaté sans lien avec L87 : « mann » ne trouve rien sur les données de démo (la propriété de nom cherchée est `displayName`, les marques de la démo n'ont que `brandName`) ; non corrigé.

## Vérifications

- Backend : `-k "l75 or l86 or l87 or l69 or l71 or l67 or l65 or docs"` : 663 passés, 2 xfail attendus. Nouveaux tests : `tests/test_l87_mixed_values.py` (13, dont résultats réels par rdflib : Renault trouvée, « Renault Trucks » non) ; deux tests L75 / L86 mis à jour à la nouvelle règle.
- Cœur : `cd qgi && npm ci && npm test` 282/282 ; `compare_ts_py.mjs` : 0 écart (600 phrases, 200 arbres) ; `export_fixtures.py` : 1 cas change (`l75-mixed-known-unknown`), 5 ajoutés.
- Front : `npm test` 188/188 (`tests/l87_mixed.test.mjs`), `npm run build` OK. Recette Playwright `tools/recette/l87_mixtes.mjs` : 81/81 (backend jetable, ports 8887 / 8897 / 4887 / 4897 / 8888, seulement les processus lancés par la recette).
- Défaut visible : la case cochée de la liste « est l'un de » affiche encore `brand_renault` (libellé IRI) alors que la phrase écrit « Renault » ; déjà le cas avant L87, non corrigé.

## À faire par un autre agent

- **Relecture sécurité requise** (analyse `search.py` / `parse.ts` modifiée) : le texte tapé n'entre dans le SPARQL que par `accent_regex` puis `_Terms.string` (critères `fold`), les IRI par `_Terms.iri` ; bornes de `validate_structure` respectées (nœuds <= 40, valeurs <= 200 caractères, <= 100 IRI) ; libellés d'individus jamais dans le SPARQL ; traductions Cypher / Curiosity / GraphQL issues du même SPARQL.
- Question à Jerem si voulu : une note à l'écran « mot inconnu lu en texte » (demande un nouveau code de note, donc le contrat d'analyse).
