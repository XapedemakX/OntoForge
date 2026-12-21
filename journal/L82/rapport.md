# L82 : documentation de QGI remise à jour (20/12/2026)

Documentation seulement : aucun code, contrat, schéma ni fixture modifié.

## Écarts corrigés
| Constat | Correction |
|---|---|
| `qgi/README(.en).md` annonçait le contrat 0.2.0 (constants.json : 0.3.0) | version 0.3.0, précision que les exemples en 0.2.0 restent valides |
| README sans la fixture `individuals.automaint.json` ni les contrats L75 | fixture (22 cas), `individual_requests`, `individual_choices`, `picks`, événements, rejeu par `conformance.test.ts`, écarts de format L75 (`as_values: false`) |
| README : `ui` et `server` « encore vides », L74 et L75 absents, `host-proxy`, exemple d'instance et `secu_l75_ts.mjs` non cités | tableau de contenu complété, statuts datés, L83 en cours |
| README du cœur : comptes, taille, API | 22 cas d'individus, 277 tests, `withIndividuals`, `picks`, tailles remesurées (90,9 / 32,8 Kio ; 93,6 / 28,8 Kio) |
| README `ui` : « Vide en L70 » ; README `server` : liste de fichiers périmée | statuts au 20/12, fichiers L74 à L77 listés, piste Devinette |
| ARCHITECTURE : statut figé à L72, composant décrit comme existant | statut mis à jour, section « État d'avancement » (fait / en cours L83 / à venir), section L76 et L77, décisions D-L76-01 et D-L77-01, versions actuelles, tableau du cœur complété |
| COUPLAGE : « relevé après L69 », ordre d'extraction sans statuts | fichiers L74 à L77 ajoutés, statuts des 8 étapes (étape 3 non faite, 4 et 6 faites, 5 partielle, 7 en cours, 8 à venir) |
| CHANGELOG : pas de L74, L76 à L82 ; `individualKey` donné comme API | entrées ajoutées ; `individualKey` précisé non réexporté |
| `qgi/contracts/adapters.md` : en-tête et exemple en 0.2.0 | 0.3.0 |

## Vérifications
`cd qgi && npm ci && npm test` : 277 / 277. `python3 qgi/tools/export_fixtures.py --check` : à jour. `tests/test_l70_qgi.py` et `tests/test_docs_bilingual.py` : 98 réussis.

## Restes (non corrigés, hors périmètre)
- `qgi/contracts/host-proxy(.en).md` : titre « contrat 0.2.0 », ne décrit pas la route `/query/individuals` (L75) : À CONFIRMER si le proxy de référence doit l'inclure.
- Exemples JSON de `qgi/contracts/examples/` : `contract_version` 0.2.0 (valides, non modifiés).
