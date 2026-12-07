# L58 : revue du front par devfront (branche `integration/L58-L59`)

Périmètre relu : `frontend/src/screens/workshop/` (Board, Krakie, Timeline, RuleCards, Sources, Disagreements, Participants, ExportBar,
logic.ts, wapi.ts, live.ts, Workshop.tsx, common.tsx), `frontend/src/screens/projects/KrkActions.tsx`, `frontend/src/shell/registry.tsx`.
Contrats lus : `docs/CONTRACTS.md` §22, §22.1, §22.2, §23 ; `journal/L58/liens-contrat.md`, `rulecard-contrat.md`, `animateur-ia-contrat.md`.
Aucun code applicatif modifié.

## Exécutions

| Commande | Résultat |
|---|---|
| `npm test` (`frontend/`) | 53 tests passent, 0 échec |
| `npm run build` (`tsc -b && vite build`) | passe ; seul avertissement : chunk `index` de 735 kB (> 500 kB), hors périmètre |
| Parité i18n (script ad hoc sur `fr.json` / `en.json`) | 3106 clés des deux côtés, aucune clé d'un seul côté ; toutes les clés statiques des fichiers relus existent ; les 70 familles de clés dynamiques (`kk.role.`, `rc.op.`, `dz.c.`, `wb.nature.`…) ont les mêmes membres fr et en ; chaque code de `ERROR_CODES` a son `ws.err.<code>` |
| Mesure de `layoutBoard` et du calcul des traits (`linkEnds`, `cardRect`, `linkGeom`), 200 post-it, 8 groupes, 300 liens, Node 22 | 0,47 ms et 0,37 ms par appel : le calcul n'est pas le problème (voir P3) |

Verdict : **à corriger**. Rien de bloquant (pas de perte de données, pas de XSS, pas de fuite), mais deux défauts fonctionnels
(C1, C2) et quatre défauts d'accessibilité ou de robustesse (C3 à C6) à traiter avant la recette.

## À corriger (priorité haute)

### C1. Le scribe ne voit pas les liens tracés par les participants
`logic.ts:122-128` (`scribeNeedsReload`). Quand le poste tient la main, seuls `contribution.*`, `votes.changed`, `scribe.changed`,
`reset`, `note.added|updated|deleted|pending` et `dots.changed` déclenchent un rechargement. Or le contrat des liens
(`liens-contrat.md`, routes `POST/PUT/DELETE /board/links`, niveau `contribute`) laisse tout membre tracer, renommer, inverser ou
retirer un lien : `link.added|updated|deleted` arrivent donc d'un autre poste, et rien ne recharge le mur du BA. Le trait reste
invisible jusqu'à la prochaine écriture du BA ou un autre événement. Le commentaire « seul le scribe écrit le contenu » n'est plus vrai
depuis L58 pour les liens.
Correctif : ajouter `type.startsWith('link.')` dans la liste (et un test dans `tests/workshop_logic.test.mjs`). Vérifier de même
`krakie.ai_proposed` (couvert par `note.pending`) et `settings.changed` (écrit par le scribe lui-même, sans objet).

### C2. Le message de `link_ends_not_terms` est périmé et montre un identifiant brut
`i18n/fr.json:2623` et `en.json:2623` : « Transformez d'abord les deux groupes reliés par le trait « {id} » en termes… ». Le serveur
(`backend/ontoforge/workshop/handover.py:116`, `messages.py:71`) envoie `id` (identifiant du lien, `l-xxxxxxxx`), `pending` (liste) et
`cards` (texte déjà formaté). Le texte du front : affiche l'identifiant interne du trait, parle de « groupes » alors que les extrémités
peuvent être des post-it (L58), n'utilise pas `{cards}`. `errorParams` (`logic.ts:54-61`) laisse tomber `pending` (tableau).
Correctif : reprendre la formulation de `messages.py:71` dans les deux fichiers i18n (« …les cartes reliées par le trait « {id} » : {cards} »
sans montrer `{id}`, ou le remplacer par le nom du trait). Mieux : dans `Board.tsx:401-415` (`linkOps.extra`), sur 409
`link_ends_not_terms`, lire `err.body.pending` et proposer « Transformer en terme » pour chaque carte (`groupToTerm`, `noteToItem(…, 'term')`).

### C3. « Relier à… » ne s'active pas au clavier sur un post-it (poignée avalée par le post-it)
`Board.tsx:43,252` + `Board.tsx:367-372` (`onKey`) et `Board.tsx:560-561` (participant). La poignée (`<button class="wb-handle">`) est un
enfant du `<div role="button">` du post-it (prop `extra`, `Board.tsx:253`). Un `keydown` Entrée ou Espace sur la poignée remonte au post-it,
dont le gestionnaire appelle `e.preventDefault()` : le `click` du bouton n'est jamais produit. Conséquences : au poste du BA, Entrée sur la
poignée bascule la sélection du post-it au lieu de lancer le lien ; au poste participant, Entrée sur la poignée pose ou retire une gommette
(`dot`). Un participant au clavier ne peut donc pas relier un post-it (il n'a pas le panneau `NoteActions` et son bouton « Relier à… »).
Les groupes ne sont pas touchés (`Board.tsx:227` teste `e.target === e.currentTarget`). À CONFIRMER au navigateur pour l'Espace
(l'annulation du `keydown` Entrée empêche le `click` ; l'Espace dépend du navigateur).
Correctif : en tête de `onKeyDown` du post-it (`Board.tsx:252`, `onNoteKey` et `Sticky` de `WallList`), ignorer les touches dont
`e.target !== e.currentTarget`. Ajouter un test de recette Playwright « Tab jusqu'à la poignée, Entrée, Entrée sur la carte d'arrivée ».

### C4. Le tiroir de Krakie vole le focus à chaque rechargement, et le champ « gommettes » envoie 0 quand on l'efface
- `Krakie.tsx:144` passe `close={() => setOpen(false)}` (nouvelle fonction à chaque rendu de `KrakiePanel`) et `Krakie.tsx:155-161` met
  `close` dans les dépendances de l'effet. À chaque rendu du parent (chaque événement du direct, chaque `act`), l'effet se défait
  (`prev?.focus()`) puis se rejoue (`querySelector('button')?.focus()`) : le focus saute au premier bouton du tiroir pendant qu'on tape
  dans le champ de gommettes ou qu'on lit les options. Correctif : `useCallback` pour `close` côté parent, ou garder `close` dans une
  `useRef` et ne lancer l'effet qu'au montage.
- `Krakie.tsx:194` : champ `type="number"` contrôlé, `onChange` envoie à chaque frappe valide. Effacer le champ donne `Number('') === 0`
  (entier valide) : `dots_per_person: 0` part au serveur, plus aucune gommette pour personne. Correctif : ignorer la chaîne vide, ne
  valider qu'à `onBlur` ou à Entrée, avec un état local (comme `PersonName` dans `Participants.tsx:233`).
- Le tiroir est `aria-modal="true"` mais sans piège à focus : Tab sort vers l'écran derrière le voile, et les touches `1`, `2`, `3` de
  `Disagreements.tsx:137-146` restent actives.

### C5. Erreur de chargement du tableau, de la frise et de la matrice : « Chargement… » sans fin, réponses périmées
`Board.tsx:20-28` (`useBoard`), `Timeline.tsx:31-32`, `Sources.tsx:24-26`.
- L'erreur de `useBoard` (`err`) n'est lue nulle part (`Board.tsx:361`, `535`) : si le premier chargement échoue (429 `board_rate`,
  réseau, 403), l'écran reste sur « Chargement… » jusqu'au prochain `rev`. Frise et matrice affichent `err` seulement tant que
  `tl`/`m` est nul ; après un premier succès, un échec de rechargement est avalé sans bandeau « données peut-être périmées » (le
  bandeau `ws-stale` de `Workshop.tsx:182` ne couvre que le chargement général).
- Aucune garde d'ordre : deux rechargements rapprochés (`rev` change à chaque `loadAll`) peuvent se croiser et une réponse ancienne
  écraser la récente.
- `useBoard` ne vide pas `board` quand `sid` change : pendant la requête, l'ancien tableau reste affiché avec la nouvelle séance
  (une action donnerait `board_other_session`).
Correctif : factoriser un `useWorkshopFetch(load, key)` (numéro de requête incrémenté, résultat ignoré s'il n'est plus le dernier, remise à
zéro à chaque changement de clé, `err` rendu avec bouton « Réessayer »), utilisé par les trois écrans. `useResilientLoad` (`live.ts:204`) fait
déjà la reprise : le réutiliser plutôt que d'écrire une quatrième variante.

### C6. Écarts avec le contrat de la fiche de règle : listes écrites en dur
`rulecard-contrat.md` (« Méta pour l'éditeur ») : « Construire les listes déroulantes à partir de là [`rule_sheet`], pas en dur ».
Le front ne lit jamais `rule_sheet` (aucune occurrence dans `frontend/src`) :
`logic.ts` (`COND_OPS`, `ACTION_OPS`, `SEVERITIES`, `opArity`), `RuleCards.tsx:156` (5 lignes ET SI), `RuleCards.tsx:140-184` (`maxLength` 40, 120,
80, 1000, 2000 écrits dans le JSX) au lieu de `limits.text`. Aujourd'hui les valeurs coïncident ; un changement serveur ne sera pas suivi.
Correctif : typer `rule_sheet` dans `WorkshopView` (`wapi.ts:62-69`), lire `operators.condition|action`, `severities`, `limits`, et ne garder
les constantes que comme repli. Sinon, documenter dans `docs/dev/` que ces listes sont figées côté front et ajouter un test qui les compare à
la réponse du serveur.

## À corriger (priorité moyenne)

### M1. Typage contourné
- `RuleCards.tsx:118` : `setDraft(await wapi.ruleDraft(…) as never)` ; `draft.warnings.map` (`RuleCards.tsx:196`) planterait si le serveur
  omettait `warnings`. Typer `ruleDraft` dans `wapi.ts:219` (`RuleDraft {label, shacl, sparql, warnings: {code, message}[], …}`).
- `Sources.tsx:24` : `as unknown as Matrix` ; `Sources.tsx:29` : `l as unknown as Record<string, unknown>`. Déplacer `Matrix` et `Line` dans
  `wapi.ts`, typer `sourceMatrix`, et écrire `save` avec une clé typée (`keyof Line`).
- `Workshop.tsx:221` : `{ … } as never` pour `createSession`. Utiliser `Partial<Session>` avec des `participants` sans `id`.
- `wapi.ts:9` : `Participant.kind?: 'human' | 'krakie'` n'existe pas côté serveur (`model.py:59`, pas de champ `kind`) ; les filtres
  `p.kind !== 'krakie'` (`Participants.tsx:180`, `Disagreements.tsx:113`) sont du code mort. Retirer ou documenter.
- `wapi.ts:82-85` : `Link` n'a ni `created_at` ni `updated_at` (présents au contrat) ; `source`/`target` typés `string` : cohérent avec la réponse
  du serveur, mais `linkEnds` accepte aussi `CardEnd` : un seul des deux.

### M2. Participants : écriture de la liste entière
`Participants.tsx:18-21` : chaque modification renvoie toute la liste (`participants: […]`) ; deux onglets du scribe (ou un rechargement
tardif) s'écrasent mutuellement (dernier écrit gagne). Le serveur remplace la liste (`service.py:368-369`). Acceptable tant que seul le
scribe écrit ; le noter dans `docs/dev/` (pas de fusion).

### M3. Bruit et occlusion des étiquettes de liens (300 liens)
`board.css:52` (`.wb-lnk { z-index: 5 }`), `Board.tsx:236` : une étiquette interactive par lien, posée au-dessus des post-it (z-index 2) et
cliquable. Avec 300 liens, des étiquettes recouvrent des post-it et interceptent leurs clics (gommette, sélection). Correctif proposé :
au-delà d'un seuil (par exemple 60 liens) ou hors survol, n'afficher que les étiquettes de la carte survolée, sélectionnée ou en cours de
liaison ; garder la liste complète dans le panneau latéral.

### M4. Export : aperçu du logo, écritures cachées, libellés hors i18n
- `ExportBar.tsx:91` : `src=…/template/logo?t=1` (valeur constante) ; après « Remplacer le logo » l'URL est identique, l'`<img>` ne se recharge pas.
  Utiliser un compteur ou `updated_at` du gabarit.
- `ExportBar.tsx:61` : lancer un export écrit le gabarit du projet (`PUT …/template {use_logo}`) si `use_logo !== ownLogo` : un export
  « à lire » modifie un réglage de projet sans que l'utilisateur l'ait demandé ; si l'utilisateur n'a pas le droit d'écriture, `put` renvoie
  un message (`setMsg`) puis l'export continue avec l'ancien réglage (incohérence silencieuse). Passer `use_logo` en paramètre de l'export
  si le serveur le permet, sinon prévenir.
- `ExportBar.tsx:40` : `load` ignore une réponse non `ok` (pas de message).
- `ExportBar.tsx:1-3,15-35` : libellés fr/en écrits dans le composant (table `TX`), hors `i18n/*.json`. La parité tient (deux langues), mais
  c'est une exception à la règle « une clé i18n » du reste de l'écran et `lang !== 'en'` retombe sur le français. À aligner avec `i18n/`.

### M5. Texte de l'écran qui dit « Entrée pour renommer, Suppr pour supprimer » : suppression sans confirmation
`Board.tsx:283` : `Delete` ou `Retour arrière` sur l'étiquette d'un lien le supprime aussitôt (aucune confirmation, pas d'annulation).
Un `Retour arrière` accidentel détruit un lien nommé. Correctif : retirer `Backspace`, ou proposer « Annuler » dans le toast.

### M6. Annulation de la saisie d'un nom de lien (À CONFIRMER)
`Board.tsx:269-274` : `Échap` appelle `setEditing(false)`, ce qui démonte l'`<input>` ; si le navigateur émet alors `blur` sur l'élément
retiré, `onBlur → save()` enregistre le texte que l'utilisateur voulait annuler. De même `Entrée` : `save()` puis possible second `save()` par
le blur (deux `PUT`). Non vérifié ici (pas de navigateur dans ce lot). Correctif robuste : un drapeau `skipBlur` (ref) posé par Échap et Entrée.

### M7. Le panneau `Provenance` n'est pas un vrai dialogue
`Board.tsx:517` : `role="dialog"` sans `aria-modal` ni piège à focus ni retour du focus au bouton d'origine ; seul `Échap` (si le focus est
dedans) ferme. Voir aussi `Krakie.tsx:150-166` (retour du focus géré, piège absent). Factoriser un `useDialog(ref, onClose)` dans `common.tsx`.

### M8. `prompt()` et `confirm()` natifs
`Board.tsx:379, 395, 397, 504` (nom d'un groupe, renommer, suppression d'un groupe, d'un post-it), `RuleCards.tsx:203`, `Workshop.tsx:154`.
Bloquants pour le direct (le flux d'événements continue mais l'écran se fige), non stylés, non traduits par le kit, et inutilisables
si le navigateur les inhibe (fenêtre intégrée, iframe). Utiliser le composant de dialogue du kit. Note : le nom d'un groupe saisi par
`prompt` n'est pas limité à 120 caractères côté client (le serveur répond `too_long`).

## À noter (priorité basse)

- **Sélection périmée** : `Board.tsx:355,379-383` : `sel` garde l'id d'un post-it supprimé ailleurs ; « Grouper la sélection » envoie
  `note_ids` périmés (404 `note_not_found`). Purger `sel` quand `board.notes` change.
- **Filtre par nature** : `Board.tsx:362,365` : le mur reçoit `notes` filtrées mais tous les groupes ; la taille des cadres et le
  compte d'un groupe (donc `disabled={!count}` du bouton « terme », `Board.tsx:392`) dépendent du filtre. Calculer le compte sur `board.notes`.
- **Fenêtre de 50 ms** : `Board.tsx:179` (`setTimeout(() => setPos(null), 50)`) : un nouveau glisser lancé dans les 50 ms voit sa position
  effacée. Les `setTimeout(…, 0)` de `justDragged` (`:139,172`) ne sont pas nettoyés non plus (sans effet visible).
- **ARIA de la frise** : `Timeline.tsx:46-64` : `role="table"` avec `rowheader` et `cell` sans `row` ni `columnheader`, arbre ARIA invalide ;
  les lecteurs d'écran l'ignoreront. Retirer les rôles (liste de description) ou ajouter `role="row"` via `display: contents`.
- **Liste de fiches de règle** : `RuleCards.tsx:53-55` : `role="listbox"`/`option` avec `tabIndex=0` sur chaque option et sans flèches ; les
  options ne sont pas atteignables comme un listbox. Utiliser une liste de boutons (`aria-current`) comme `Disagreements.tsx:35-41`.
- **Complétude en direct** : `RuleCards.tsx:104-109` : pas de garde d'ordre (réponse périmée possible) ; pour une nouvelle fiche, `code: ''` est
  envoyé à `validate` alors que la création laissera le serveur attribuer `BR-xxx` : le contrôle annonce « code manquant » à tort.
  Retirer `code` du corps de `validate` s'il est vide.
- **Matrice des sources** : `Sources.tsx:160-165` : `Échap` n'annule pas la saisie d'une cellule (comme pour `PersonName`).
- **Astuces** : `Krakie.tsx:26-35` : interrogation toutes les 60 s même onglet masqué ; sauter l'appel si `document.hidden`. « Plus tard »
  (`:48`) ne fait que masquer jusqu'au prochain tour, la même astuce peut revenir (le serveur la rend tant qu'elle n'est pas écartée) :
  à confirmer avec devback ce que doit faire « Plus tard ».
- **Touches `1`, `2`, `3`** : `Disagreements.tsx:137-146` : raccourcis à caractère unique actifs même si un tiroir ou un dialogue est ouvert
  (WCAG 2.1.4) ; les limiter au focus dans le panneau de détail.
- **Couverture du contrat** : `PUT /settings {classification_levels}` (niveaux personnalisés) et `POST /inbox {kind: "rule"}` n'ont pas
  d'écran dans les fichiers relus ; `wapi.settings` n'accepte que `ai_enabled` (`wapi.ts:226`). À écrire dans `docs/dev/` comme « non exposé ».
- **Export `.krk`** : `KrkActions.tsx:9-21` + `api.ts:282` : `exportKrk(id)` n'envoie que `workshop=true` ; pas de case « sans atelier » ni
  « sans jeux locaux » à l'export, alors que l'import les offre (`KrkActions.tsx:46`) et que le contrat prévoit les deux options (§23 routes).
  L'import n'a pas de plafond de taille côté client (le serveur refuse avec `krk_too_big`, message affiché tel quel : acceptable).
- **Registre** : `registry.tsx:92` : l'entrée `atelier` n'a ni `editing` ni `desktop` ; sur téléphone l'écran gère lui-même la vue participant
  (commentaire en place) : cohérent, aucune remarque.

## Points vérifiés sans défaut

- **XSS** : aucun `dangerouslySetInnerHTML`, `innerHTML`, `eval` ni `new Function` dans le périmètre ; tout texte saisi (post-it, noms de
  groupe et de lien, fiches, désaccords, astuces de Krakie, résumés de l'IA) passe par React ; les `href` sont des chaînes fixes ou des
  `blob:` ; le nom de fichier d'une fiche est assaini (`cardFileName`, `logic.ts`).
- **Fuites** : `useLive` (`live.ts:129-190`) ferme l'`EventSource` et efface les trois minuteurs au démontage, `es.close()` retire les
  écouteurs ; `TipBanner` (`Krakie.tsx:26-35`) nettoie son `setInterval` ; `Wall` retire son écouteur `keydown` (`Board.tsx:155-159`) et
  déconnecte son `ResizeObserver` (`:191-197`) ; `KrakieDrawer` et `Disagreements.Detail` retirent leurs écouteurs ; `useFresh` efface ses
  minuteurs ; les URL `blob:` sont révoquées (`ExportBar.tsx:81`, `RuleCards.tsx:34`). Les captures de pointeur sont libérées par le navigateur à
  la fin du geste.
- **Contrats** : routes, corps et champs des liens (objet `{kind, id}`, repli chaîne pour groupe↔groupe, `reverse`, 403 `not_author` géré
  par `canEdit`), des astuces (`/krakie/tips`, `dismiss`), de l'IA (`/krakie/ai {session_id, role}`), des désaccords (`other_term_id`, fusion avec
  terme gardé en chemin), de la fiche (diff partiel, `logic` remplacé par emplacement, `validate`, `rulecard`, `draft`), de la matrice
  (`gaps`, `missing_pivot`, `data_gaps`) et du `.krk` (code `krk_local_data` → réimport sans jeux locaux) sont alignés sur §22 à §23.
  Les `EVENT_TYPES` contiennent tous les événements annoncés (hors C1 qui concerne le rechargement, pas l'abonnement).

## Performance du mur (200 post-it, 300 liens)

- Calcul : `layoutBoard` et la géométrie des 300 traits coûtent moins d'une milliseconde (mesure ci-dessus) ; `layoutBoard` est mémoïsé
  (`Board.tsx:86`). `cardRect` fait un `find` linéaire par extrémité (`logic.ts`, 600 recherches dans 200 cartes) : négligeable à cette échelle, à
  indexer par `Map` si les limites serveur montent (600 liens par projet).
- Rendu : le coût est dans React, pas dans le calcul. Chaque `pointermove` pendant un glisser appelle `setPos` (`Board.tsx:165`) et, pour un
  trait tiré, `setDraw` (`:135`) : tout le `Wall` se redessine (200 `Sticky`, 300 `<line>`, 300 `LinkLabel`) à la cadence des événements du pointeur
  (jusqu'à 120 Hz au stylet), sans `React.memo` ni regroupement par image. `Sticky` reçoit des fonctions et un objet `style` neufs à chaque rendu : même
  mémoïsé, il se redessinerait. **Non mesuré** (pas de navigateur dans ce lot) : à profiler avec le Profiler de React sur un projet de 200/300.
- Correctifs proposés, par ordre de gain : (1) regrouper `setPos`/`setDraw` par `requestAnimationFrame` ; (2) pendant un glisser, ne déplacer que
  le nœud concerné par `transform` via une `ref` et ne recalculer que les traits de cette carte ; (3) `React.memo` sur `Sticky` et `LinkLabel` avec
  des gestionnaires stables (`useCallback`, ids en paramètre) ; (4) M3 pour réduire le nombre d'étiquettes.
- Réseau : chaque événement (lot de 400 ms) recharge tout l'atelier, la file et, via `rev`, le tableau complet (`Workshop.tsx:56-61`,
  `Board.tsx:26`). Avec 200 post-it c'est supportable ; pour plus, préférer appliquer l'événement (`note.updated {id,x,y…}` est déjà diffusé).

## Réutilisation de composants

- Trois variantes de « charger, réessayer, afficher l'erreur » : `useResilientLoad` (`live.ts`), `useBoard` (`Board.tsx:20`), `load` de
  `Timeline`/`Sources` (C5). À fusionner.
- Les champs « enregistrer à la sortie du champ » existent en deux exemplaires : `PersonName` (`Participants.tsx:233`) et `Cell` (`Sources.tsx:160`),
  presque identiques ; un `BlurField` commun gérerait aussi Échap et le plafond de longueur.
- Trois ouvertures de dialogue maison (tiroir de Krakie, panneau de provenance, pastille d'aide) : un `useDialog` (focus, piège, Échap, retour).
- Les boutons à bascule `ws-tog` (`role="switch"`) sont répétés (`Workshop.tsx:171`, `Krakie.tsx:177,188`) : un `<Switch>` du kit.
- Le téléchargement d'un blob est écrit quatre fois (`ExportBar.tsx:81`, `RuleCards.tsx:30`, `api.ts:286`, `api.ts:297`) : une fonction `saveBlob`.
