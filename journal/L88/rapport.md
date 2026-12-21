# L88 : rapport

## 1. Test « égal à » : test périmé, pas de régression
Depuis L86, une valeur de texte unique sort en `equals` + `fold` (affichage guidé lisible). Le SPARQL est inchangé : `REGEX(STR(?v), "^<accent_regex>$", "i")`. Preuve : le test vérifie maintenant le type (`equals`, `fold`), le motif ancré `^` + `accent_regex("renault")` + `$` dans le SPARQL, et les lignes : `RENAULT` et `Rénault` trouvent 1 marque, `renaul` et `enault` 0.

## 2. « mann » : la cause n'était pas les données
Les marques de la démo ont `brandName` ET `displayName`. `_name_prop` prenait le premier attribut « au nom évocateur » de `for_class`, trié par libellé de la langue : en anglais « brand name » < « display name » (brandName), en français « nom affiché » < « nom de la marque » (displayName, hérité de Party). Le choix dépendait donc de la langue, et tombait sur `displayName` dès que l'attribut manquait aux données (cas constaté en L87). Correction : distance entre la classe et le domaine déclaré de l'attribut (propre d'abord) ; égalité : ordre d'avant. Python `paths._name_prop`, TypeScript `nameProp` (même algorithme). Garage, client, technicien : inchangés (`displayName` seul). Fixtures régénérées (`free-sentences.automaint.json` : 16 lignes, `displayName` -> `brandName` pour les marques en français). `compare_ts_py.mjs` : 0 écart non attendu (2 connus, inchangés). SPARQL toujours accepté par `validate_structure` (même forme).
Limite : « mann » seul (sans nom de classe) ne trouve toujours rien : « Pas encore de classe reconnue » ; non traité, ce n'est pas le défaut décrit.

## 3. Liste à cocher
`ValueChecklist` écrivait les valeurs cochées absentes de la liste par `localName(iri)` (`brand_renault`). Elle utilise `checklistLabel` (libellé mémorisé de l'individu, sinon l'ancienne fin d'IRI) et se relit quand un libellé arrive.

## Vérifications
`cd qgi && npm ci && npm test` : 295 + 106 verts. `cd frontend && npm test` 189 verts, `npm run build` OK. Backend : tranche ciblée 730 verts (2 xfail existants) ; suite complète en 3 tranches : 1133 + 991 + 1400 verts (21 skipped, 5 xfail existants). Recette `tools/recette/l88_correctifs.mjs` : 7/7 (ports 8988 / 4988), captures `journal/L88/screens/apres-*`.

## À trancher par Jerem
- « mann » seul, sans classe, doit-il chercher dans toutes les classes ? (non fait)
- Départage à égalité de distance : ordre des libellés (donc encore dépendant de la langue) ou ordre de l'IRI ? (gardé : ordre d'avant, pour ne rien changer d'autre)
- Relecture sécurité de L86 / L87 après la fusion de L87 (réponse déjà donnée) : à inclure L88 (analyse modifiée, léger).

## Rien d'à VÉRIFIER (aucune API externe).
