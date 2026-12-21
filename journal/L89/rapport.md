# L89 : rapport

Correctifs de la revue de sécurité L86/L87 (ids seulement ; le détail reste dans le dossier non public) et départage du nom. Décisions : `journal/decisions.md` D-L89-01 à 05.

## Fait
- **SEC-L87-01** : `accent_regex` (Python) / `accentRegex` (TS) fusionnent chaque suite de séparateurs en un élément. Écart par rapport à l'exemple demandé (`.{n,}`) : un `.{n,}` seul recouvre les lettres qui suivent et recrée une ambiguïté entre éléments (mesuré) ; la suite mixte devient une classe de non-lettres `{n,}`. Mesures après correction : sous la milliseconde sur les corpus d'essai.
- **SEC-L87-02** : `_Terms.string` / `Terms.string` écrivent « u » / « U » derrière un antislash, et les chiffres hexadécimaux suivants, en `\u00XX` (rdflib avale jusqu'à 8 chiffres : « \u0075 » seul ne suffisait pas). Aller-retour vérifié sur 15 valeurs avec rdflib 7.1.1 et pyoxigraph 0.5.13. Jena : À VÉRIFIER.
- **SEC-L87-04** : `_clip_value` / `clipValue` bornent à `MAX_LOGIC_VALUE` dès l'analyse (`_text_filter`, valeur entre guillemets) : « contient » tronqué, note `result_widened` + `widened`, « égal à » refusé. Plus d'erreur à « Reprendre en phrase guidée ». Aucun nouveau code de note (contrat d'analyse inchangé).
- **SEC-L87-03** : non corrigé, ouvert par décision de Jerem ; consigné dans le journal de sécurité non public. Ses 10 tests restent en xfail strict.
- **Nom** : à distance égale, plus petit IRI (`paths._name_prop`, `nameProp` avec `cmpStr`), identique dans toutes les langues.
- Tests de la revue déplacés : SEC-L87-01, 02, 04 (6 tests) vers `backend/tests/test_l89_securite.py` (50 cas) ; parité `qgi/packages/core/test/l89_secu.test.ts`. Le test de grammaire fermée de la revue accepte le nouvel élément. Cinq phrases ajoutées aux cas de `test_l68_search_or.py::OTHERS` (fixtures : 73 à 78 phrases, compteurs mis à jour dans `conformance.test.ts` et `test_l71_vocabulary_reference.py`).
- Fixtures régénérées (`free-sentences`, `predefined-queries`, `manifest`) : seul le motif des séparateurs change.

## Vérifications
- `compare_ts_py.mjs` : 0 écart non attendu (2 connus, FROM). `cd qgi && npm ci && npm test` : 303 + 106 verts. `cd frontend && npm test` : 189 verts, `npm run build` OK.
- Dossier de la revue : 101 réussis, 10 xfail (SEC-L87-03).
- Backend : tranche ciblée 794 réussis (1 compteur de fixtures corrigé ensuite), 2 xfail ; suite complète en 3 tranches : 1133 + 996 + 1400 verts (21 skipped, 5 xfail existants).
- Recette `tools/recette/l89_securite.mjs` : 10/10 (ports 8989 / 4989).

## À trancher par Jerem
- D-L89-01 : dans une suite mélangeant espace et signe (« a - b »), le signe tapé ne correspond plus à une lettre ou un chiffre du libellé (avant : « . » = n'importe quel caractère). Accepté ?
- « égal à » d'une valeur de plus de 200 caractères : refusé (note), au lieu d'être tronqué. Accepté ?
- Données Unicode : la classe exclut les lettres non latines tapées seulement ; une lettre non latine du libellé peut être lue comme séparateur. Sans effet de sécurité.

## À VÉRIFIER
- Jena : lecture de `\u0075` dans un littéral (conforme à la spécification SPARQL §19.2, non testé ici).
