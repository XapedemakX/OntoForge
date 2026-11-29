verdict: OK

Relecteur : devfront, it2 (commit a2be0f6, réponse `journal/L57/fix-it1.md`). Exécuté : `npm test` 43 passés, `npm run build` OK, recette `l57_atelier` tout OK (ports 8975/4975 ; captures réécrites restaurées) ; mes essais it1 rejoués hors dépôt en navigateur (ports 8976/4976).

bloquants:
  - aucun

Bloquants it1
- Reprise du premier chargement : `useResilientLoad` (`live.ts`), 2 s, 5 s puis 10 s, `LoadState` avec message et « Réessayer », sur le poste du BA, le participant (même composant `Workshop`) et la projection. Le flux démarre au premier succès. Relu : minuterie nettoyée au démontage (`alive`), `retryNow` relance à zéro. Rejoué : première requête de projection coupée, l'écran se rétablit seul.
- Rechargement échoué : bandeau `ws-stale` / `wsp-stale` (role=status) tant que `failing`, réessai automatique, retiré au retour. La recette le couvre.
- Pastille en coupure : `onerror` avec `CONNECTING` passe à « Connexion… » (test statique).
- Aussi réglés : sondage terminé après démontage sans effet, écart d'horloge posé au chargement, `useNow` cantonné à `Timer`, `if` vide retiré, route `#/projection` mal encodée protégée.

non-bloquants:
  - [live.ts `useResilientLoad`] Un rechargement déclenché par un événement pendant une panne repart à 2 s (`retryNow` = `run(0)`) : sans conséquence (le lot batché à 350-400 ms limite la cadence).
  - [tests] Le hook lui-même n'a pas de test unitaire (seulement `retryDelay` et la recette) ; le 429 sur le flux n'est toujours pas dans la recette (vérifié à la main : sondage, mise à jour en ~1 s). À ajouter en L58.
  - Restent ouverts, acceptés : `act()` recharge après chaque écriture, `prompt()` / `confirm()` natifs, dagre recalculé à chaque rechargement, pluriels, `aria-live` bruyant sur le terme en discussion, options du glossaire toutes tabulables.
  - [indice, hors périmètre de ce commit] L'arbre de travail a des modifications non commitées (`api/workshop.py`, `workshop/inbox.py`, `model.py`, `service.py`, `tests/test_l57_workshop_screens.py`) : avec elles, `test_projection_focus_carries_totals` échoue (`KeyError: 'reactions'`). Le commit a2be0f6 n'est pas en cause ; à commiter ou annuler avant clôture.

Correctifs SEC-L57-01 à 04 (coup d'œil)
- 01 : `names` joint seulement si l'appelant tient la saisie (`api/workshop.py`, `inbox.view(names=scribe)`), projection et événements en totaux : conforme.
- 02 : `RESERVED = {"local", "krakie", "agent"}` (`auth/accounts.py:47`) : conforme.
- 03 et 04 : décrits avec leurs tests dans fix-it1 ; relecture détaillée laissée à `secu` (ce n'est pas mon périmètre).

skill: skills/recette-playwright-par-lot : « le chargement initial coupé une fois est maintenant dans la recette ; ajouter le 429 du flux ».
