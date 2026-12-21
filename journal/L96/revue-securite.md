# L96 : revue de sécurité (résumé publiable)

Verdict : **OK avec réserves**. Aucune faille de sécurité bloquante pour la fusion ; SEC-L96-01 (résultat faux sans signalement) est à corriger de préférence avant. Revue indépendante du 21/12/2026 par l'agent cybersécurité (code, tests et documentation existante non modifiés).

## Périmètre

`git diff 91607aa..HEAD` : analyse de phrase (Python et TypeScript), constantes de négation, outils de comparaison, tests modifiés, documentation.

## Contrôles tenus

- Injection SPARQL par le texte tapé et par des libellés d'individus hostiles : environ 14 000 phrases aléatoires, aucune injection ni exception non gérée.
- Route d'analyse : 800 appels, aucune réponse 500 ; longueur du texte bornée.
- Bornes : analyse sous 0,2 s ; hors des bornes de l'arbre logique, erreur propre sans requête.
- Parité TypeScript / Python : 6 000 phrases générées pour la revue et `compare_ts_py.mjs --n 1500`, aucun écart non attendu.
- Droits : aucune route ni restriction modifiée.
- Tests modifiés : les appels réseau synchrones par `httpx` restent interdits ; la vérification du dossier de projet est inchangée.
- Documentation : ni secret ni donnée personnelle relevés.

## Constats

Aucun constat critique ni élevé.

| Id | Gravité | Constat | Origine |
|---|---|---|---|
| SEC-L96-01 | moyen | Plusieurs négations de relation enchaînées (ou un critère de même relation après une négation) sont imbriquées à tort : le résultat est élargi sans aucun signalement | L96 |
| SEC-L96-02 | faible | Classe déjà citée, valeurs connues et inconnues mêlées : la négation n'est pas appliquée (elle est signalée) | antérieur, non couvert par L96 |
| SEC-L96-03 | faible | Valeur sans rien de cherchable ou tronquée sous négation : la requête se restreint alors que la note annonce un élargissement | L96 |
| SEC-L96-04 | faible | La négation peut porter sur une relation mal reconnue par tolérance de frappe, sans rester signalée | lecture antérieure, signalement perdu avec L96 |
| SEC-L96-05 | info | Au-delà de la profondeur permise, toute l'analyse est refusée (erreur propre) | L96 |
| SEC-L96-06 | info | Tests : l'exception du client de test repose sur le nom d'hôte ; `httpx.AsyncClient` n'était et n'est pas bloqué ; d'autres mots de négation ne sont pas compris | L96 pour l'exception, le reste antérieur |

Constats L87 : SEC-L87-01, 02 et 04 (corrigés au L89) restent couverts par leurs tests, rejoués verts ; SEC-L96-03 touche le message lié à la borne de SEC-L87-04 sous négation. SEC-L87-03 reste ouvert ; le code qu'il faudrait modifier pour l'échappement et le motif d'accents n'est pas touché par L96, mais le dossier non publié n'était pas disponible pour rejouer ses tests.

## Suites données (21/12, après la revue, par la session principale)

- SEC-L96-01 à 04 corrigés en Python et en TypeScript, tests dans `backend/tests/test_l96_negation.py` et `qgi/packages/core/test/l96.test.ts`. Règle retenue : une négation qui a reçu sa valeur est fermée, la suite de la phrase porte sur ce qui est cherché.
- SEC-L96-06 : l'exception des tests vise maintenant le client de test lui-même, plus un nom d'hôte.
- Contrôle indépendant : 2 500 phrases combinées au hasard, résultat attendu calculé à part ; aucune négation fausse sans signalement. Ces corrections n'ont pas eu de seconde relecture indépendante.

## Non testé

Endpoint distant réel, moteur Jena, coût d'exécution sur un gros volume de données, navigateur, images de conteneur, dépendances.
