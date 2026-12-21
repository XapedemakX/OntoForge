# L86 : « recherche libre -> Aller à la recherche guidée » sans motif d'accents (20/12/2026)

Demande de Jerem : « la recherche libre génère une regex, ça fait vraiment pas beau en recherche guidée ; vu que l'on trouve les valeurs du graphe, pourquoi une regex et pas la valeur directe ? ». Il l'a vu sur la version déployée (sans L75). Vérification sur le code actuel (L75 chargée), de bout en bout, par `tools/recette/l86_regex.mjs` (backend jetable, démo d'automaint, trois sources : triplestore local, endpoint nommé, endpoint temporaire).

## Réponse courte

- **Une valeur trouvée dans le graphe ne passe jamais par une REGEX** dans la version actuelle : `VALUES` / IRI dans la barre, `IN (…)` dans le SPARQL regénéré du guidé, quelle que soit la source (locale, nommée, temporaire) et même au-dessus du seuil de 20 000 (testé avec un seuil de 100 et 150 marques). Aucun cas où la REGEX reste alors qu'une valeur est trouvable, hors les deux décisions ci-dessous.
- **Ce qui restait laid** n'était pas la REGEX dans le SPARQL mais son **affichage** en recherche guidée : un mot qui n'est pas un individu connu (ou un homonyme non tranché, ou une valeur d'attribut texte) s'affichait « correspond à l'expression `z[̀-ͯ]*[oôöóòõ]…` ». Corrigé : « contient « zorglub » » + « casse et accents ignorés ». Le SPARQL ne change pas d'un octet.
- Trois défauts d'affichage / d'attente corrigés au passage : libellé de l'individu au lieu de `brand_citroen` dans la phrase ; le bouton « Aller à la recherche guidée » ouvrait l'analyse d'une phrase plus courte (course frappe / clic).

## Tableau cas -> avant -> après (recette, 27 sondes, 120 vérifications : 120/120)

Légende : « barre » = SPARQL de la recherche libre ; « guidé » = phrase affichée après « Aller à la recherche guidée » ; « SPARQL guidé » = panneau Code de la requête. Sources : local / nommé / temporaire (identiques sauf mention).

| Cas | Barre | Guidé avant | Guidé après | SPARQL guidé |
|---|---|---|---|---|
| a1 « vehicle model made by renault or toyota » (3 sources) | `VALUES` | « Marque est l'un de brand_renault ou … brand_toyota » | « … l'un de Renault ou … Toyota » | `IN (…)`, 0 REGEX |
| a2 « … made by citroen » (accent, 3 sources) | `VALUES` | « … l'un de brand_citroen » | « … l'un de Citroën » | `IN`, 0 REGEX |
| a3 « brand citroën » (classe citée) | `VALUES` | `brand_citroen` | « Citroën » | `IN` |
| a4 « … made by zorglub » (absente du graphe, 3 sources) | REGEX (seul recours) | « correspond à `z[̀-ͯ]*[oôöóòõ]…` » | « nom affiché contient « zorglub » » | même REGEX qu'avant |
| a5 « … renault or zorglub » (mixte) | REGEX pour tout (D-L75-01) | « contient « renault » ou contient « zorglub » » | idem | REGEX, inchangé |
| a6 « … model name Yaris » (attribut texte, pas un individu) | REGEX | « correspond à `[yÿý]…` » | « nom du modèle contient « Yaris » » | même REGEX |
| a7 « … made by "Renault Trucks" » | REGEX | motif d'accents | « contient « Renault Trucks » » | même REGEX |
| a8 course : « … made by ren » puis « renault » et clic immédiat | n/a | arbre de « ren » : « correspond à `r[̀-ͯ]*[eéèêë]…` » | analyse relancée et attendue : « l'un de Renault » | `IN` |
| b1 deux marques « Renault » (homonymes, local / nommé) | REGEX + 2 choix proposés | motif d'accents | « contient « renault » » (les 2 choix restent proposés) | REGEX |
| b2 homonymes, choix fait | `VALUES` d'un seul | `brand_renault` | « Renault » | `IN` |
| b3 « … made by engine » (valeur ET classe) | aucun filtre : lu comme classe Moteur | idem | idem (constaté, non corrigé) | sans filtre |
| b4 « … made by "engine" » | `VALUES` | `brand_engine` | « Engine » | `IN` |
| c1 classe au-dessus du seuil (seuil 100, 150 marques), « renault » (local / nommé) | `VALUES` (recherche par préfixe) | `brand_renault` | « Renault » | `IN` |
| c2 idem, « zorglub » inconnue | REGEX | motif d'accents | « contient « zorglub » » | REGEX |
| c3 idem, « toyota or zorglub » | REGEX pour tout | « contient … ou contient … » | idem | REGEX |

Captures : `journal/L86/screens/avant-*` et `apres-*` (source locale ; `-2-guide` = écran guidé, `-1-barre` = barre pour a4). Résultats bruts : `resultats-avant.json`, `resultats-apres.json`.

## Ce qui reste en REGEX, et pourquoi

1. **Un mot qui n'est pas un individu connu** (absent du graphe, valeur d'attribut texte, texte entre guillemets non résolu) : il n'y a rien d'autre à chercher qu'une sous-chaîne insensible à la casse et aux accents. La REGEX reste dans le SPARQL (le texte tapé n'y entre que par `accent_regex` : lettres et chiffres seulement) ; le guidé l'affiche en « contient ».
2. **Valeurs mixtes (connues + inconnues)** : D-L75-01 garde tout le filtre en texte. Lire les connues en individus exacts changerait le résultat (« renault » en texte trouve aussi « Renault Trucks »). Question A de D-L86-01.
3. **Homonymes non tranchés** : jamais de choix automatique (D-L75-01) ; tant que l'utilisateur ne choisit pas, repli par texte (affiché en « contient »).
4. **Source illisible ou lente** (plus de 10 s pour charger les individus) : repli par texte, voulu ; la recette réchauffe donc le cache du petit endpoint de test (il met ~10 s par préfixe).

## Cherché et non trouvé / trouvé

- Individus pas encore chargés au clic : le serveur charge dans la même requête que l'analyse, donc pas de course là. La vraie course était côté écran (bouton qui utilisait l'analyse précédente) : corrigée.
- Analyse sans les `picks` : le bouton utilisait l'analyse affichée ; si un choix venait de changer, elle était périmée : même correction (clé phrase + choix + source).
- `guided_tree` reconstruit depuis la regex (L69) : l'arbre n'existe que pour plusieurs valeurs ; il écrivait déjà « contient » avec `fold`. Pour UNE valeur, c'était la requête linéaire (`regex`) qui s'affichait : cause racine, corrigée à la source (`search._text_filter`, quoted) et dans le cœur TypeScript.
- Texte d'une relation proposée : pas éprouvé séparément en recette ; c'est le même `_text_filter` (portée de la relation, ligne « nom ») qui sert, donc la même règle que a4.
- Mot à la fois valeur et mot de vocabulaire : constaté (b3), hors périmètre REGEX ; question B.
- **Défaut voisin non corrigé** : « C3 » est découpé en « C » + « 3 » par le tokenizer (le 3 est ignoré avec note, « C » cherché) ; à traiter dans un lot dédié.

## Corrections (minimales)

- `backend/ontoforge/queries/search.py` : `_text_value_filter` (une valeur de texte = `text_contains` / `equals` + `fold` + texte tapé ; ancien `regex` si la propriété n'est pas textuelle) ; utilisé par `_text_filter` et par les textes entre guillemets. Cœur TypeScript : `parse.ts` (`textValueFilter`), `tree.ts` (`textish` exportée). Fixtures régénérées (`export_fixtures.py`) : 33 filtres changent de forme, **0 SPARQL change**.
- Écran : `SearchBar.tsx` (analyse à jour avant d'ouvrir le guidé, libellés des individus mémorisés), `valueLabels.ts` (nouveau), `logic.ts` / `Builder.tsx` (phrase avec libellé).
- Docs : guide fr/en, CHANGELOG fr/en, `docs/qgi/ARCHITECTURE.md`, `skills/graph-query-translation/SKILL.md`, D-L86-01 (À CONFIRMER).

## Tests

- Backend : `tests/test_l86_regex_display.py` (9 tests : une valeur, accents, guillemets / `=`, attribut texte, individus connus, mixte, homonymes, propriété non textuelle, balayage de tout le corpus des fixtures : jamais de motif d'accents dans `guided_tree ?? guided`, SPARQL linéaire = SPARQL de la barre).
- Front : `tests/l86_regex.test.mjs`.
- Cœur : `qgi` `npm test`, `compare_ts_py.mjs` : 0 écart ; `export_fixtures.py --check` : à jour.
- Recette : `tools/recette/l86_regex.mjs` (`MODE=avant` constate, `MODE=apres` vérifie) + `tools/recette/l86_sparql_endpoint.py`.

## À faire par un autre agent

- **Relecture sécurité requise** : l'analyse (`search.py`, `parse.ts`) change. Points : la valeur du filtre `fold` est le texte tapé (borne de la phrase) et n'entre dans le SPARQL que par `guided._folded` ; traductions Cypher / Curiosity / GraphQL issues du même SPARQL ; libellés d'individus (non fiables) affichés seulement comme texte.
- Questions à Jerem (D-L86-01, posées en choix) : A (valeurs mixtes), B (valeur = mot de classe).
