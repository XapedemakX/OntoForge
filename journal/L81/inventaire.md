# L81 : inventaire des présences de Krakie (état au 20/12, branche `lot/L81-krakie-unique`)

Méthode : relevé de tous les `<Krakie>`, `KrakieStatus`, de l'aquarium et des images `/krakie/…` en dur dans `frontend/src`, puis comptage dans le navigateur (recette `tools/recette/l81_krakie_unique.mjs`, drapeau éteint = état actuel). Captures « avant » dans `screens/*-avant.png`.

## Constat chiffré (drapeau éteint, Krakie visibles en même temps, logo non compté)

| Écran | Krakie visibles | Lesquelles | Capture |
|---|---|---|---|
| Tableau de bord, bureau | 3 | invitation « prochaine étape » (96 px), état vide « Périmètres » (72 px), aquarium | `01-tableau-bureau-avant.png` |
| Tableau de bord, sombre, anglais | 3 | idem | `07-tableau-sombre-en-avant.png` |
| Tableau de bord, tablette 768 px | 3 | idem | `09-tableau-tablette-avant.png` |
| Tableau de bord, téléphone 390 px | 2 | invitation, bouton flottant | `10-tableau-mobile-avant.png` |
| Recherche | 2 | loupe de la barre de recherche, aquarium | `02-recherche-bureau-avant.png` |
| État vide (Shapes d'un projet vierge) | 2 | état vide, aquarium | `03-…`, `11-…-avant.png` |
| Assistant ouvert sur Requêtes | 3 | en-tête du panneau, accueil 72 px du panneau, loupe de la recherche | `04-assistant-ouvert-bureau-avant.png` |
| Devinette | 2 | Krakie interlocutrice (144 px), aquarium | `05-…`, `06-…`, `08-…`, `12-…-avant.png` |
| Visite guidée, 1re étape | 4 | bulle de la visite, invitation, état vide, aquarium | `13-visite-debut-avant.png` |
| Écran Assistant plein écran (relevé du code) | 1 + 1 par message | en-tête 48 px, avatar 32 px de chaque réponse, accueil 96 px, état vide des propositions 80 px | — |
| Atelier Data Therapy (relevé du code) | jusqu'à 6 + 1 par post-it | panneau de Krakie, astuce, compagnon du mur, indices, signature de chaque post-it, avatar « Dans la salle », tiroir de réglages | — |

## Toutes les présences, classées par rôle

Rôle = rang dans la règle L81 (le plus haut gagne). « brand » est hors règle.

> Mise à jour du 20/12 (choix de Jerem) : le rôle « brand » est supprimé, le logo n'affiche plus Krakie quand le drapeau est allumé ; les post-it et messages de l'atelier passent au rôle exempté « note » (affichés, non comptés). Voir `rapport.md` §3 bis.

| Rôle | Rang | Où (fichier) | Taille | Repli quand refusée |
|---|---|---|---|---|
| **brand** (identité) | hors règle | Logo de la barre latérale et de l'en-tête mobile (`shell/Logo.tsx`) | 48 | — (toujours affiché) |
| **modal** (visite, jeux, écrans seuls) | 60 | Bulle de la visite guidée (`tour/Overlay.tsx`, 2 endroits) ; écrans de début et de fin des jeux (`game/GameOverlay.tsx`, `game-drift/DriftOverlay.tsx`) ; tiroir des réglages de Krakie à l'atelier (`screens/workshop/Krakie.tsx`) ; connexion et changement de mot de passe (`auth/*`, hors gestionnaire : seuls à l'écran) | 44-112 | flèche (étape du bouton de Krakie) ou icône de la pose |
| **dialog** (conversation) | 50 | En-tête du panneau et de la feuille de l'assistant (`assistant-global/AssistantDock.tsx`) ; en-tête de l'écran Assistant (`screens/assistant/index.tsx`) ; Devinette L77 (`screens/queries/akinator/Akinator.tsx`) ; panneau de Krakie au poste du BA (`screens/workshop/Krakie.tsx`) | 30-144 | icône de la pose |
| **status** (retour d'état) | 40 | `KrakieStatus` (Analyse, Exports, Shapes, Conformité, import de document) ; fin de revue de l'assistant ; incitation des versions (`screens/versions/VersionsNudge.tsx`) ; bilan de l'atelier (`Wrapup.tsx`) | 36-64 | marteau, trophée, alerte (le texte et `role="status"` restent) |
| **guide** (invitation contextuelle) | 30 | Invitation du tableau de bord (`screens/Dashboard.tsx`) ; proposition et carte de la visite (`tour/TourHost.tsx`, `tour/TourCard.tsx`) ; astuce de l'animateur, compagnon du mur, indices du BA, scène de la vue projetée (atelier) | 26-96 | icône de la pose |
| **empty** (état vide) | 20 | `EmptyState` (`kit/index.tsx`), `Empty` (`ui.tsx`), propositions vides de l'assistant | 64-80 | icône de la pose |
| **launcher** (bouton d'accès) | 10 | Aquarium du bureau et bouton flottant mobile (`assistant-global/AssistantDock.tsx`, `Aquarium.tsx`) | 44 / 201×150 | bouton rond 56 px « bulles de conversation », même action, même libellé |
| **decor** (illustration) | 0 | Loupe de la recherche (`SearchBar.tsx`, `NlBox.tsx`) ; avatars des messages et accueil des panneaux d'assistant ; icônes des toasts (`ui.tsx`) ; titre des jeux ; signature et avatar de Krakie à l'atelier (`common.tsx`, `Board.tsx`) | 13-96 | icône (robot pour la signature, loupe…) |

Hors périmètre : le sprite des jeux dessiné en canvas (Krakie est le personnage du jeu, déjà modal) ; le site vitrine.

## Ce qui « noie » l'utilisateur

1. L'aquarium est présent sur tous les écrans du projet et s'ajoute à toute Krakie de la page : jamais moins de 2 sur un écran qui en a une.
2. Le tableau de bord en cumule 3 (invitation, état vide, aquarium), 4 pendant la visite.
3. L'assistant ouvert en montre 2 dans son propre panneau (en-tête et accueil), plus celle de la page.
4. L'écran Assistant et l'atelier répètent Krakie en avatar ou signature à chaque message ou post-it.
