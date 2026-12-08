# L60-L61 : revue du front par devfront (branche `revue/front-L60-L61`)

Périmètre relu : `git diff 43f3fa2..main -- frontend tools/recette` (le commit `2901e68` cité dans la demande n'existe pas dans ce dépôt ;
base prise : `43f3fa2`, dernier commit avant le lot L60). Fichiers : `Session.tsx`, `Lifecycle.tsx`, `Requests.tsx`, `requests.ts`,
`requests.css`, `Workshop.tsx`, `Board.tsx` (marqueur ≠, mur participant), `Participant.tsx`, `Projection.tsx`, `BaDesk.tsx` (passeport,
cycle de vie), `Krakie.tsx` (IA du propriétaire), `wapi.ts`, `logic.ts`, `live.ts`, `common.tsx` (`useDialog`), CSS, i18n fr et en,
recettes `l57_atelier`, `l58_atelier`, `mobile_l58`. Contrats croisés avec `backend/ontoforge/api/workshop.py` (routes, qui peut écrire)
et `backend/ontoforge/workshop/requests.py` (charge publique de la projection).

Verdict : **à corriger puis valable**. Aucun bloquant (ni perte de données, ni XSS, ni prénom sur la projection). Cinq défauts
importants et plusieurs mineurs ont été corrigés dans cette branche, avec tests ; le reste est listé ci-dessous.

## Exécutions

| Commande | Avant correctifs | Après correctifs |
|---|---|---|
| `npm test` (`frontend/`) | 71 tests, 0 échec | 74 tests, 0 échec (3 ajoutés) |
| `npm run build` | passe ; chunk `index` 772,25 kB (était 735 kB à la revue L58, +37 kB) ; chunk Workshop (chargé à la demande) 121,5 kB | identique (+0,0 kB de JS utile) |
| Recette `l57_atelier` (`PYTHON=python3`) | 49 OK, 0 KO | 93 OK, 0 KO |
| Recette `l58_atelier` | 154 OK, 0 KO | 154 OK, 0 KO |
| Recette `mobile_l58` | 71 OK, 0 KO | 79 OK, 0 KO (8 contrôles ajoutés, voir DF-L60-08) |
| Parité i18n (script ad hoc) | 3437 clés fr = 3437 clés en, aucune clé d'un seul côté, mêmes variables `{x}` dans les deux langues | inchangée |
| Codes d'erreur serveur | les 87 codes levés par `WorkshopError(…, "code")` dans le backend sont tous dans `ERROR_CODES`, et les 103 codes de `ERROR_CODES` ont `ws.err.<code>` en fr et en | inchangé |
| Clés dynamiques (`rq.*`, `ses.*`, `lc.prob.*`, `ws.guide.*`) | toutes présentes en fr et en (seules `rq.toast.sent`, `rq.toast.cancelled`, `rq.step.cancelled` n'existent pas : jamais demandées par le code) | inchangé |
| `grep innerHTML / dangerouslySetInnerHTML` | aucun dans `screens/workshop/` ; les occurrences ailleurs (`Analysis`, `Deck`, `Legend`, `BusinessMap`, `Documentation`) passent par `renderSafeMarkdown` ou du SVG construit en interne : hors périmètre | idem |

## Vérifié sans défaut

- **XSS et texte d'utilisateur.** Toute saisie (texte d'une demande, libellé d'instantané, message de pause, noms de phases, états de
  cycle de vie, termes) est rendue par React comme texte. `translate()` (`i18n/index.tsx:15`) remplace par `split/join` : un texte
  contenant `$&` ou `{x}` ne produit rien d'inattendu. `cleanText` (`requests.ts`) retire contrôles et marques bidi (test présent).
- **Aucun prénom sur la projection.** `Projection.tsx` n'utilise ni `participants` ni `first_name` ; `RequestsBand` n'affiche que les
  nombres et le libellé du sujet en cours (un terme ou une fiche, contenu public). Le serveur retire aussi `text` de la file projetée
  (`requests.py:273`). La recette `l58_atelier` le contrôle (« L61 projection : aucun prénom ni compte »). L'instantané consulté
  (`SnapshotView`) passe `showAuthors={false}` et n'affiche aucun auteur.
- **États pause, clôture, lecture seule.** `canWrite = holds && status !== 'closed'` est passé à tous les écrans du poste du BA ;
  le participant reçoit `frozen` (`frozenReason`) sur le mur (gommettes, glisser, composeur, suppression de ses post-it), le glossaire
  (votes, réactions) et la proposition ; le scribe garde la main en pause (voulu par le serveur). Les boutons du minuteur ne sont plus
  proposés hors séance en cours. Bandeaux distincts pour le BA et le participant.
- **Flux et reprise.** Le nouvel événement `request.*` ne passe plus par `scribeNeedsReload` mais par son propre compteur ; `reset`
  (reprise après trou du tampon d'événements, flux ou sondage) recharge l'atelier, donc `rev` change et les demandes se relisent.
  Aucun type d'événement émis par le backend n'est absent de `EVENT_TYPES` (comparaison faite).
- **Dialogues empilés.** La pile `DIALOGS` de `useDialog` fait que seul le dernier dialogue réagit à Échap et Tab (question posée
  au-dessus du tiroir, instantané au-dessus du tiroir) ; le focus revient à l'élément d'origine.
- **Glisser du déroulé.** Poignée en `touch-action: none`, déplacement lu sous le pointeur une fois par image, équivalent clavier
  (flèches haut et bas) avec annonce `aria-live`, cibles de 44 px.
- **Réduction des animations.** `requests.css` et les ajouts de `workshop.css` placent toute animation sous
  `prefers-reduced-motion: no-preference`.
- **Contrastes (calculés).** Clair : texte muet sur `--panel2` 5,08:1 ; `--review` sur `--review-soft` 5,17:1 ; blanc sur `--alerte`
  (disque ≠) 6,57:1 ; blanc sur `--accent` 6,05:1. Sombre : muet sur `--panel2` 5,84:1 ; `--review` sur `--review-soft` 7,36:1 ;
  encre sur `--accent` 7,96:1. Le marqueur ≠ n'est jamais la couleur seule (glyphe, légende, libellé accessible).

## Constats

### Importants (corrigés)

**DF-L60-01. Les toasts passaient sous les tiroirs et les dialogues.** `frontend/src/styles.css:69` : `.toasts { z-index: 50 }` ;
`.kk-backdrop` 60, `.kk-drawer` 61, `.ws-ask-back` 70, `.rq-panel` 71. Le message « Déroulé enregistré », « Séance mise en pause »,
« Instantané pris » ou « Demande envoyée » s'affichait derrière le fond du tiroir (atténué sur ordinateur, invisible sur téléphone et
tablette où le tiroir couvre la largeur). Correctif : `z-index: 80` (les toasts ont `pointer-events: none`). Test :
`tests/workshop_requests.test.mjs` « couches ».

**DF-L60-02. Le volet des demandes recouvrait le tiroir de la séance.** `requests.css:83` : `.rq-desk { z-index: 61 }`, comme
`.kk-drawer`, et rendu après lui dans `Workshop.tsx` : volet ouvert puis tiroir ouvert, les 400 px de droite du tiroir (bouton Fermer,
interrupteurs) étaient cachés par le volet, alors que le focus était piégé dans le tiroir. Correctif : `z-index: 55` (sous le fond
des tiroirs, 60). Recette `mobile_l58` : « le volet des demandes ne recouvre pas le tiroir de la séance » (820 × 1180).

**DF-L60-03. Le volet du scribe lisait l'horloge à voix haute.** `Requests.tsx` (`RequestsDesk`, liste) : `aria-live="polite"` sur toute
la liste, alors que « il y a N min » change toutes les 30 s (`useNow(30_000)`) : lecteur d'écran bavard pendant toute la séance.
Correctif : `aria-relevant="additions"` et `aria-atomic="false"` (une nouvelle demande est annoncée, pas le passage des minutes).

**DF-L60-04. Doubles clics sur les gestes du scribe.** `RequestsDesk.run` (donner la parole, prendre en compte, traiter, écarter,
mettre en pause), `AskPanel.cancel` (annuler), « Reprendre » et « Rouvrir » (barre et bandeau) n'avaient aucune garde : le second
appel part avant le rechargement, le serveur répond `request_bad_transition` ou `session_bad_transition` et un toast rouge suit le
toast de succès. Correctif : `inflight()` (`requests.ts`) : une action à la fois par demande ou par séance, boutons grisés et
`aria-busy` pendant l'appel (`DeskItem`), `sessionGuard` partagé entre la barre et le bandeau (`Session.tsx`). Test : « garde d'action ».

**DF-L60-05. Échec de lecture des demandes invisible, et rafale d'événements.** `useRequests` renvoie `err` mais ni le volet ni le
bouton du participant ne l'affichent : un 403 ou 500 sur `GET /requests` donnait « Aucune demande » au scribe (faux rassurant) ;
d'autre part chaque `request.*` relançait une lecture immédiate chez *tous* les postes (N demandes × N postes). Correctifs :
le volet affiche « Chargement… » tant qu'il n'a rien reçu, puis l'erreur avec « Réessayer » (`data-testid="rq-err"`) ; les événements
`request.*` sont regroupés par `batcher` (300 ms) dans `Workshop.tsx`.

### Mineurs (corrigés)

**DF-L60-06. Contour ≠ de la projection trop pâle en thème sombre.** `workshop.css` : `.wsp-node.ne rect { stroke: var(--alerte) }`,
`--alerte` n'a pas de variante sombre (2,6:1 sur `--panel`, sous le 3:1 des éléments graphiques). Passé à `var(--lost)` (variante
sombre #ff7b6e). Le disque ≠ garde `--alerte` (glyphe blanc, 6,57:1). Test : « contraste ».

**DF-L60-07. Cibles tactiles de 40 px.** Le volet des demandes (filtres, boutons d'action, « Traitées »), les instantanés,
l'éditeur de cycle de vie (champs, listes, boutons) et le crayon du déroulé (`.ws-agenda-edit`, écran tactile) étaient à 40 px ou
36 px ; le projet vise 44 px (`--tap`). Passés à 44 px. La recette `mobile_l58` contrôle désormais 44 px (et non 40 px) pour les
nouveaux panneaux.

**DF-L60-08. Petit téléphone non couvert.** `mobile_l58` testait le panneau des demandes et le tiroir de la séance à 390 × 844
seulement. Ajout d'une section 6 : 360 × 780 (feuille pleine largeur, sans débordement, cibles 44 px, Échap ferme), tiroir au
téléphone 360, volet des demandes et tiroir à 820 × 1180.

**DF-L60-09. Écouteurs du glisser non retirés à la fermeture du tiroir.** `Session.tsx` (`AgendaEditor.onDown`) : Échap en plein
glisser laissait trois écouteurs sur `window`. Ils sont retirés au démontage (`stopDrag`).

**DF-L60-10. Groupe en désaccord sans mention pour le lecteur d'écran.** `Board.tsx` : le groupe porte un `aria-label`
(`wb.groupLabel`) qui masque son contenu, donc le disque ≠ (`aria-hidden`) n'était jamais annoncé ; les post-it, eux, l'étaient
(`Sticky`). Le libellé du groupe (mur et liste du téléphone) ajoute « désaccord ouvert ».

### Mineurs et dette (non corrigés)

**DF-L60-11. Un état de cycle de vie sans libellé capte les transitions sans extrémité choisie.** `Lifecycle.tsx:28-34`
(`setState`) : une transition dont la liste « De » est restée vide (`source: ''`) suit un nouvel état tant qu'il n'a pas de libellé,
puis prend son nom. Le correctif évident (ne pas suivre quand l'ancien libellé est vide) casse le cas courant « effacer le libellé
puis le retaper » : un identifiant d'état côté écran est nécessaire (`tmp`, comme pour les phases), donc plus lourd. Sans gravité :
`lifecycleProblem` refuse l'enregistrement d'une transition à extrémité vide.

**DF-L60-12. Le récapitulatif de clôture mélange séance et projet.** `Session.tsx:90` : « Points ouverts » compte tous les points
ouverts du projet, les autres lignes ne comptent que ce qui est né dans cette séance (`origin.session_id`). `OpenPoint.origin` existe.
À CONFIRMER avec Jerem : report volontaire de tout ce qui reste ouvert, ou oubli. À tout le moins, le libellé doit le dire.

**DF-L60-13. Le tiroir de la séance propose « Prendre la main » aux postes en vue participant.** `Session.tsx:162`
(`!holds && st !== 'closed' && !view.scribe.you`) : sur téléphone, tout le monde est en vue participant et le bouton appelle
`take(!!view.scribe.active)` sans confirmation (l'en-tête, lui, le réserve au BA et demande confirmation pour rendre la main). Le serveur
borde le risque (`service.py:291-296` : reprise forcée réservée au propriétaire, sinon `scribe_busy` tant que le scribe est actif),
donc seul un siège libre ou un propriétaire peut le prendre. Décision de produit à confirmer ; si ce n'est pas voulu, masquer le
bouton hors vue BA.

**DF-L60-14. Groupe de boutons « type de demande » sans tabulation à l'unité.** `Requests.tsx:135` : `role="radio"` sur des
boutons tous tabulables, avec flèches en plus ; le modèle ARIA attend un seul arrêt de tabulation (`tabIndex` itinérant) et que
Espace choisisse. Fonctionne, mais verbeux au clavier. À reprendre avec le composant `ws-tog`/`seg` si un composant commun naît.

**DF-L60-15. Le volet des demandes (non modal, 400 px) recouvre la moitié droite du poste du BA sans le décaler** (en-tête compris).
Sur 820 px il masque le panneau latéral. Acceptable en séance courte ; à revoir si le scribe garde le volet ouvert (le décalage du
contenu demande de toucher à la grille de `ws-wrap`).

**DF-L60-16. Clavier virtuel : À CONFIRMER sur appareil.** La feuille `rq-panel` est `position: fixed; bottom: 0` ; Playwright ne
simule pas le clavier. Sur iOS Safari, le champ « texte » peut passer sous le clavier (la fenêtre visuelle rétrécit, pas la fenêtre de
mise en page). Le champ est à 16 px (pas de zoom) et `enterKeyHint="send"`. Test à faire sur un iPhone réel, ou via
`visualViewport` si le défaut se confirme.

**DF-L60-17. Sujet choisi disparu.** `AskPanel` garde `topic` (par exemple `note:abc`) si ce post-it est retiré du mur pendant la
saisie : la liste n'a plus l'option, mais l'état et l'envoi la gardent, d'où un 404 `request_target_not_found` affiché en toast.
Rare ; retomber sur le premier choix si la valeur n'est plus dans `options`.

**DF-L60-18. Dette de structure et de doublons.**
- `Session.tsx` (388 lignes) porte six composants (boutons, clôture, bandeau, tiroir, éditeur du déroulé, instantanés) ; l'éditeur du
  déroulé (≈ 100 lignes avec le glisser) mérite son fichier ; `Board.tsx` 677 et `logic.ts` 655 lignes dépassent le seuil de lecture.
- `Workshop.tsx:148` recopie `usePhaseLabel` (`Session.tsx`) ; `Projection.tsx` a une troisième copie (`pLabel`).
- `NAME_KEY` / `readName` dupliqués dans `Participant.tsx:12` et `Requests.tsx:20` ; `type Act` redéclaré dans `Lifecycle.tsx:11`
  alors que `Session.tsx` l'exporte.
- `Session.tsx` (clôture) manipule `res` par un double transtypage ; un `let` typé suffirait.
- `QueueItem.text` est typé obligatoire (`requests.ts`) alors que la projection l'omet (D-L61-07) : le rendre optionnel.
- `Lifecycle.tsx`, `Requests.tsx`, `Session.tsx` n'ont aucun test de composant (le dépôt n'a pas de banc DOM) : la logique pure est
  testée (74 tests), le comportement des composants ne l'est que par les recettes Playwright.

**DF-L60-19. Poids.** `index-*.js` 772 kB (238,7 kB gzip), +37 kB depuis L58, sans lien avec l'atelier (écran chargé à la demande,
121 kB). Le seul levier réel reste le découpage de `index` (`manualChunks`), hors périmètre.

## Pour devback (à porter dans `echanges.md`)

1. `GET /requests` renvoie `queue` (avec `text` des autres participants) à tout membre, pas seulement au scribe
   (`requests.py:229-233`, commentaire « every member »). Le front ne l'affiche pas, mais la charge est lisible dans le navigateur ; le
   texte d'invite (`rq.privacy`) dit seulement « Seul le scribe voit votre prénom ». Confirmer que c'est voulu (D-L61-07 ne couvre que
   la projection) ou retirer `text` de la file publique des membres.
2. Aucun défaut serveur constaté sur les codes d'erreur : tous sont traduits côté écran.

## Fichiers modifiés par cette revue

`frontend/src/styles.css`, `frontend/src/screens/workshop/{Requests.tsx, requests.ts, requests.css, Session.tsx, Workshop.tsx,
Board.tsx, workshop.css}`, `frontend/tests/workshop_requests.test.mjs`, `tools/recette/mobile_l58.mjs`. Aucun autre code applicatif.
