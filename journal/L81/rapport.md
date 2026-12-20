# L81 : prototype « Krakie unique » (rapport, 20/12)

Demande de Jerem : Krakie apparaît à plein d'endroits en même temps ; prototype où sa présence est limitée à une fois à l'écran, « que l'on mergera ou pas ». Branche `lot/L81-krakie-unique`, fusionnée dans `main` local derrière le drapeau éteint ; suite du 20/12 (choix de Jerem) sur la même branche, rien de poussé.

## 1. Inventaire

Voir `inventaire.md`. En bref : l'aquarium s'ajoute partout. Sur le tableau de bord, on voit 3 Krakie (4 pendant la visite). L'assistant ouvert en montre 3. L'écran Assistant et l'atelier en ajoutent une par message ou post-it. 30 endroits du code sont classés en 8 rôles.

## 2. Règle choisie et implémentée

Une seule Krakie visible à la fois. Chaque endroit qui l'affiche « réclame » une présence avec un rôle, et le rang le plus haut gagne :

| Rang | Rôle | Exemples |
|---|---|---|
| 60 | modal | bulle de la visite guidée, écrans des jeux, tiroir des réglages de l'atelier |
| 50 | dialog | panneau ou feuille de l'assistant, écran Assistant, Devinette, panneau de Krakie à l'atelier |
| 40 | status | « Krakie forge… » et trophée, incitation des versions, bilan de l'atelier |
| 30 | guide | invitation du tableau de bord, proposition et carte de la visite, astuce et compagnon de l'atelier |
| 20 | empty | états vides |
| 10 | launcher | aquarium et bouton flottant mobile |
| 0 | decor | loupe de la recherche, avatars des messages de l'écran Assistant, toasts, liste « Dans la salle » de l'atelier |
| exempté | note | post-it et messages de l'atelier : signature, auteur des remarques, commentaires, désaccords (choix du 20/12) |

- **À rang égal**, la plus ancienne garde sa place : une nouvelle venue ne vole pas la place, donc rien ne clignote. Quand la gagnante disparaît (fin de la visite, panneau fermé), Krakie revient à l'endroit précédent.
- **Repli** : une Krakie refusée garde sa boîte (même largeur, même hauteur) et affiche une icône sobre de même sens (loupe, marteau, trophée, alerte, robot dans la liste des participants). Son texte, ses boutons et son libellé accessible ne changent pas. L'aquarium refusé devient un bouton rond de 56 px, avec la même action (et toujours Ctrl+K), le même libellé et le même badge.
- **Étape « bouton de Krakie » de la visite** : la bulle cède la place (elle montre une flèche) et c'est l'aquarium qui porte Krakie.
- **Sans flash** : la décision est prise avant la première peinture (`useLayoutEffect` + `useSyncExternalStore`). Au démarrage, le fournisseur attend le drapeau (800 ms au plus).
- **Accessibilité** : aucun `aria-live` ni `role="status"` ajouté, les annonceurs existants restent les seuls. Le fondu de 0,18 s est coupé en mouvement réduit. Les cibles tactiles restent à 56 px pour le bouton d'accès.

Code : `frontend/src/krakie/presenceRule.ts` (règle pure), `frontend/src/krakie/Presence.tsx` (contexte React, drapeau), `frontend/src/krakie/Krakie.tsx` (prop `presence`, `KrakieOff`), 47 points d'appel annotés (dans 23 fichiers). Les 10 images `/krakie/…` en dur de l'atelier passent désormais par `<Krakie>`. Un test interdit d'en remettre une et exige un rôle sur chaque `<Krakie>`.

**Drapeau** : `ONTOFORGE_KRAKIE_UNIQUE=1`, lu par `GET /api/features/krakie-unique` (même modèle que `ONTOFORGE_AKINATOR`). Il est éteint par défaut, et éteint signifie aucune réclamation, donc rendu identique à aujourd'hui. Il est transmis par `docker-compose.yml`. La route est ajoutée à `NO_PROJECT` : lecture seule, pour un compte connecté.

## 3. Ce qui change à l'écran (drapeau allumé)

| Écran | Avant | Après | Captures |
|---|---|---|---|
| Tableau de bord | 3 | 1 (invitation) ; l'état vide montre une loupe, l'aquarium devient un bouton rond | `01-…`, `07-…`, `09-…`, `10-…` |
| Recherche | 2 | 1 (aquarium) ; la barre montre une loupe | `02-…` |
| État vide | 2 | 1 (état vide) | `03-…`, `11-…` |
| Assistant ouvert | 3 | 1 (en-tête du panneau) ; l'accueil montre une bulle | `04-…` |
| Devinette | 2 | 1 (Krakie interlocutrice) | `05-…`, `06-…`, `08-…`, `12-…` |
| Visite guidée | 4 | 1 (bulle), puis l'aquarium à l'étape du bouton | `13-…`, `14-…` |

Toutes les captures sont dans `journal/L81/screens/` (`*-avant.png` / `*-apres.png`) : bureau, tablette 768 px, téléphone 390 px, clair et sombre, fr et en.

## 3 bis. Suite du 20/12 : choix de Jerem appliqués

| Point | Choix | Ce qui change |
|---|---|---|
| Où vit Krakie sans réclamation | dans la page si elle en a une, sinon dans le bouton | rien (règle actuelle) |
| « Krakie forge… » et invitation du tableau | le calcul passe avant | rien (règle actuelle) |
| Post-it et messages | exception : Krakie reste | rôle exempté `note` (`EXEMPT_ROLES`) : toujours affiché, jamais compté ni replié. `Avatar` de l'atelier vaut `note` par défaut (post-it, remarques « ton avis ? », commentaires, désaccords) et `decor` dans les listes de participants (« Dans la salle », bandeau des participants), qui restent soumises à la règle. Signature des post-it : `note`, plus d'icône robot. |
| Logo | on enlève Krakie | drapeau allumé : barre latérale = mot-symbole seul, même hauteur de barre (étai `logo-strut` de largeur nulle) ; menu replié et en-tête de tablette = monogramme « OF » dans la boîte de la tête. Drapeau éteint : inchangé. Le rôle `brand` disparaît. |
| Étape de visite « Krakie est partout » | **hypothèse** (pas de réponse) | drapeau allumé : « Krakie t'attend ici » / « Krakie waits for you here » (clé `tour.s.fab.t.unique`), texte inchangé |

Captures (avant = drapeau éteint, après = allumé) : `15-logo-bureau-*.png`, `16-logo-tablette-*.png`, `17-atelier-postit-*.png`, `18-postit-krakie-*.png`. Lisibilité du post-it : signature Krakie 13 px + nom écrit, même boîte avant / après. Le téléphone n'a pas de logo dans son en-tête (L44) : rien n'y change.

## 4. Vérifications

- `cd frontend && npm test` : 183 tests OK, dont 10 pour L81 (`tests/l81_krakie_unique.test.mjs` : priorités, ancienneté, retour à la précédente, rôle exempté `note`, repli, drapeau, rôles posés, logo sans Krakie, titre de la visite, plus aucune image en dur). `npm run build` passe.
- Backend : `tests/test_l81_krakie_unique.py` (3 tests OK : drapeau éteint par défaut puis allumé, route classée, compose). `-k "docs or help"` : 305 OK. Suite complète : 3 499 OK, 24 sautés, 5 xfail, 1 échec antérieur (voir la note ci-dessous).
- Recette `tools/recette/l81_krakie_unique.mjs` : **65 OK / 0 KO** (20/12 ; 50 avant la suite). Elle couvre :
  - une seule Krakie au repos et à chaque image peinte (un échantillonneur `requestAnimationFrame` compterait un flash) ;
  - la même boîte avant / après et pendant une bascule en direct (aucun saut) ;
  - le bouton sobre (56 px, libellé, il ouvre l'assistant) et le bouton mobile ≥ 44 px ;
  - aucun annonceur ajouté, aucun fondu en mouvement réduit ;
  - aucun défilement horizontal, aucune erreur de console ;
  - (20/12) logo avec / sans Krakie, même place et même hauteur de barre (bureau, tablette), monogramme lisible sur l'en-tête clair ; titre de la dernière étape de la visite ; atelier : une seule Krakie hors post-it, Krakie toujours sur les post-it et messages, « Dans la salle » replié.
- i18n : une clé ajoutée en fr et en (`tour.s.fab.t.unique`), parité fr/en vérifiée.
- Docs : guide fr/en (« Une seule Krakie à la fois (prototype) », section 13), manuel développeur fr/en (chapitre 11), CHANGELOG fr/en.
- Note suite backend complète : `tests/test_collab.py::test_l40_02_no_read_route_modifies_the_project_folder` échoue déjà sur `main` sans ce lot (76 routes servies au lieu de 77) : cet échec est antérieur à L81.

## 5. Limites

- **Au chargement**, Krakie peut d'abord être dans l'aquarium, puis passer dans la page quand son contenu arrive. La recette n'en voit jamais deux à la fois, mais il y a un déplacement.
- Une Krakie sortie de l'écran par défilement garde la présence : la page peut alors n'en montrer aucune. Il n'y a pas d'IntersectionObserver dans la règle, pour rester simple.
- La recette couvre le mur du BA de l'atelier (20/12), pas l'écran Assistant plein écran ni la vue projetée : vérifiés seulement par le test statique.
- Elle tourne sous `vite preview`, sans la reproduction Cloud Run (`web_server.mjs`, CSP, authentification). Aucun style ou script en ligne n'est ajouté, à part des attributs `style` posés par React comme ailleurs.
- Relectures à prévoir (docs/TEAM.md) : **secu**, parce qu'une route est ajoutée à `NO_PROJECT` (booléen sans donnée) ; **web/deploy** si le drapeau doit être posé sur Cloud Run ; scout (UX), humain (textes du guide).

## 6. Décision D-L81-01 : CONFIRMÉE par Jerem (20/12)

Fusion derrière le drapeau éteint ; règle de placement et priorité du calcul inchangées ; exception des post-it et messages (`note`) ; logo sans Krakie. Hypothèse : titre de la dernière étape de la visite reformulé. Détail dans `journal/decisions.md`.

Question ouverte pour Jerem : les avatars des réponses de l'écran Assistant plein écran comptent-ils comme des « messages » à garder (aujourd'hui `decor`, donc repliés en icône quand le drapeau est allumé) ? Oui, les exempter aussi / Non, les laisser sous la règle (Recommandé : l'écran Assistant a déjà Krakie dans son en-tête).
