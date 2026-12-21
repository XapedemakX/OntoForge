# L83 : revue mobile, accessibilité et ergonomie de `<qgi-view>` (agent mobile, 20/12)

Branche `revue/L83` (copie de `lot/L83-qgi-view`, 7058dfb). Le code du lot n'est pas modifié : cette revue liste des corrections **demandées**, à appliquer par l'agent du lot.

Comment : démo autonome (`qgi/packages/ui`, `npm run build` puis serveur de démo sur un port à part), Chromium de Playwright en émulation tactile (`hasTouch`, `isMobile`). Relevé automatique et captures produits par `tools/recette/l83_revue_mobile.mjs` (relevé brut : `journal/L83/screens-revue/releve.json`), captures regardées une par une, contrôles du clavier et du focus faits à la main dans le même navigateur.

Couvert : téléphone 390 × 844, petit téléphone 360 × 780, tablette 768 × 1024, paysage 844 × 390, refusion 320 px (zoom 400 %) et 640 × 450 (zoom 200 %) ; clair, sombre, auto ; fr et en ; barre libre et autocomplétion, résultats, recherche guidée (ET / OU, groupe, condition liée, menu d'ajout, colonnes), individus ambigus, requêtes prédéfinies, SPARQL libre, chargement lent, vocabulaire en échec, exécution en cours et en échec, tableau large (6 colonnes, 40 lignes, adaptateur de démonstration remplacé pour l'occasion), mouvement réduit.

Limites : pas de WebKit ni d'appareil réel ; le clavier virtuel est simulé (hauteur utile ramenée à 55 %) ; pas de lecteur d'écran réel (arbre d'accessibilité de Playwright et régions `aria-live` observées) ; les rôles admin / éditeur / lecteur et la reproduction Cloud Run ne s'appliquent pas à une démo autonome sans OntoForge.

## Ce qui va bien

- Aucun débordement horizontal de page, sur tous les formats.
- Toutes les cibles mesurées font au moins 44 px (cases à cocher comprises, par leur libellé).
- Texte des champs à 16 px, sauf les deux zones SPARQL (voir I5).
- Contraste du texte d'au moins 4,5:1 en clair et en sombre, désactivés exceptés.
- Focus visible sur chaque arrêt de tabulation. Ordre de tabulation conforme au DOM, onglets au clavier (flèches, Début, Fin).
- Mouvement réduit appliqué (transitions à 0 s).
- Annonces `aria-live` : nombre de suggestions, « Analyse en cours… », « Exécution… », nombre de lignes, ajouts et retraits de critères, erreur d'exécution (`role=alert`).
- Aucune erreur de console ni violation de CSP.
- Tablette, paysage et zoom 200 % sont lisibles.

## Bloquant

**B1. Recherche guidée rognée à droite sur téléphone (≤ 390 px).**

Dès qu'un groupe contient une condition liée, les boîtes imbriquées dépassent le composant : 351 px dans 328 px à 360 px de large. Le contenu qui dépasse est **coupé sans défilement**, parce que `:host{contain:content}` inclut le confinement de peinture. Résultat : la puce « Marque », les champs « contient » et « Renault » et les boutons de droite sont coupés.

- Captures : `screens-revue/telephone360-fr-light-6-guidee-groupes.png`, `reflow320-fr-light-6-guidee-groupes.png`.
- Correction demandée :
  - `.qgi-box{grid-template-columns:minmax(0,1fr)}` et `min-width:0` sur les enfants de `.qgi-box`, `.qgi-group`, `.qgi-related` et `.qgi-filter` ;
  - champs de `.qgi-filter` en `flex:1 1 8rem; min-width:0` ;
  - dans `@container (max-width:640px)`, retrait réduit à chaque niveau (padding 4 px, bordure gauche seule) ;
  - `contain: layout style` au lieu de `content`, pour qu'un débordement résiduel reste visible ;
  - ajouter à la recette L83 un contrôle « aucun descendant ne dépasse le composant » à 360 et 320 px.

**B2. Tableau de résultats illisible sur téléphone.**

Avec 6 colonnes, le tableau garde `width:100%` et coupe les mots n'importe où (`overflow-wrap:anywhere` sur toutes les cellules) : la première colonne fait 60 px, chaque ligne 200 px, et les en-têtes sont coupés lettre par lettre (« m/ar/qu/e »). Il n'y a pas de défilement horizontal confiné. À la place, un défilement vertical **imbriqué** de 8 152 px s'ouvre dans une boîte de 504 px (`max-height:60vh`) : sur téléphone, c'est un piège à doigt.

- Capture : `screens-revue/telephone390-fr-clair-14-tableau-large.png`.
- Correction demandée :
  - sous 640 px de conteneur, afficher les résultats en **cartes** (une carte par ligne, `dl` colonne / valeur), comme OntoForge depuis L44 (`frontend/src/screens/queries/Results.tsx`, `.qcards`), avec une bascule « Tableau » pour qui le veut ;
  - en mode tableau : `min-width` par colonne (environ 8 rem), `overflow-wrap:anywhere` réservé aux IRI, défilement horizontal confiné à `.qgi-table-wrap` ;
  - pas de `max-height` sous 640 px (la page défile, pas la boîte).

## Important

**I1. Suggestions cachées sous le clavier virtuel.**

La liste s'ouvre toujours sous le champ, sur 320 px au plus. Une fois le champ remonté au-dessus du clavier, la liste tombe dessous : sur 390 × 844, le haut de la liste est à 691 px et le clavier commence vers 464 px. En paysage, il ne reste qu'environ 150 px utiles.

- Capture : `telephone390-fr-light-2-suggestions.png`.
- Correction demandée :
  - `max-height: min(320px, 40dvh)` ;
  - placer la liste au-dessus du champ quand `visualViewport` manque de place dessous ;
  - au focus sur écran tactile, faire défiler le champ vers le haut de la zone visible (`scrollIntoView({block:'start'})`, en respectant le mouvement réduit).

**I2. Focus perdu après une action de la recherche guidée.**

Après le choix de la classe racine, l'ajout d'un critère depuis le menu ou « Retirer », le focus retombe sur `<body>`. Au clavier ou avec un lecteur d'écran, on repart du haut de la page.

- Correction demandée : après ajout, focus sur le premier champ du nouveau critère ; après retrait, sur le critère précédent (sinon « + ET ») ; après le choix de la classe, sur « Ajouter un critère ».

**I3. Individus ambigus indiscernables au doigt.**

Les deux puces s'appellent « Renault ». L'IRI qui les distingue n'est que dans `title`, que l'on ne voit pas au toucher. Le choix à faire n'est pas annoncé non plus : la région n'est pas `aria-live`, et la note n'a `role=status` que si l'analyse est élargie.

- Capture : `telephone360-en-light-7-ambigus.png`.
- Correction demandée :
  - sous chaque libellé en double, une ligne secondaire visible (IRI abrégée `am:…`, ou classe ou source) ;
  - une annonce polie « “renault” désigne 2 individus : choisissez » quand le choix apparaît.

**I4. Bordures des champs trop pâles (WCAG 1.4.11, contraste non textuel ≥ 3:1).**

`--qgi-border` donne 1,6:1 en clair (`#c4ccd6` sur blanc) et 1,9:1 en sombre (`#3a4555` sur `#0f141b`). C'est la seule limite visible des champs de saisie et des listes déroulantes.

- Correction demandée : un jeton `--qgi-border-strong` pour les champs (par exemple `#7b8794` en clair, `#6b7787` en sombre, à vérifier à 3:1), en gardant la bordure pâle pour les panneaux.

**I5. Zoom automatique d'iOS dans l'éditeur SPARQL.**

`.qgi-code` est à 0,85 rem (13,6 px) : l'éditeur SPARQL libre (modifiable) déclenche le zoom d'iOS au focus. Le SPARQL produit est lui aussi une `textarea`, en lecture seule.

- Correction demandée :
  - `font-size:max(16px, .85rem)` pour `.qgi-editor` sous 640 px ;
  - SPARQL produit en `<pre tabindex=0>` plutôt qu'en `textarea` ;
  - à envisager, comme OntoForge L44 : éditeur libre en lecture seule sur téléphone, avec « plus confortable sur ordinateur ».

**I6. Barre libre trop chargée sur téléphone.**

Entre le champ et la première ligne de résultat, il y a « Résultats en direct », le curseur de pause, « Rafraîchir les individus », l'aide clavier (« Flèches pour parcourir… », inutile au doigt), la lecture de la phrase, les notes et deux replis : environ 630 px. Avec le clavier ouvert, on ne voit aucun résultat. S'y ajoutent, au-dessus du champ, les onglets, la source et « Requêtes prêtes » (environ 200 px).

- Capture : `telephone360-fr-light-3-resultats.png`.
- Correction demandée :
  - sous 640 px, regrouper le direct, la pause et le rafraîchissement dans un repli « Réglages » fermé par défaut ;
  - masquer l'aide clavier quand `(pointer: coarse)` ;
  - placer la ligne d'état des résultats juste sous la lecture de la phrase.

**I7. Régressions par rapport à l'écran Requêtes d'OntoForge sur téléphone (L44).**

| OntoForge (aujourd'hui) | `<qgi-view>` | Demande |
|---|---|---|
| Résultats en cartes sur mobile (`.qcards`) | tableau seul | B2 |
| Bouton « Exécuter » collant en bas, 52 px, pleine largeur (`.qrun.mob`) | bouton sous le champ (libre) ou après les colonnes (guidée), qui disparaît en défilant | barre d'action collante en bas sous 640 px, avec marge `env(safe-area-inset-bottom)`, en mode guidé au moins |
| Téléchargement CSV | « Copier le tableau » (TSV) seul ; un échec du presse-papiers est muet (`() => {}`) | message d'échec visible ; CSV via un événement ou une option de l'hôte |
| SPARQL libre en lecture seule sur téléphone | éditeur modifiable | I5 |
| Vue graphe des résultats, bibliothèque des requêtes enregistrées, Krakie | absents | hors périmètre v1 (`journal/L83/plan.md#perimetre`) : à garder pour la migration (D-L83-01) |

**I8. Rôle des mots invisible au doigt et au lecteur d'écran.**

La lecture de la phrase pose `aria-label` sur des `<mark>` et sur un `<p>`. Ces noms sont ignorés : l'arbre d'accessibilité ne donne que « mark: modèles ». Le rôle (classe, relation, valeur) n'est porté que par la couleur, le style du soulignement et un `title`, que l'on ne voit pas au toucher.

- Correction demandée :
  - texte masqué visuellement après chaque mot (`<span class="qgi-sr">(classe)</span>`) ;
  - mini-légende repliable des quatre rôles ;
  - au toucher, détail du mot dans une bulle ou une ligne d'aide.

## Confort

- **C1.** Les onglets passent sur deux lignes à 360 et 390 px (« Recherche / libre »). Proposer des libellés courts sous 400 px de conteneur (« Libre », « Guidée », « SPARQL »), avec le nom complet en `aria-label`.
- **C2.** Le vocabulaire en échec n'offre pas de bouton « Réessayer » (`telephone390-fr-clair-11-erreur-vocabulaire.png`). Ajouter un bouton qui relance `provider.load`.
- **C3.** Quand le formulaire d'une requête prédéfinie est ouvert, deux boutons « Exécuter » de même nom se suivent (celui de la prédéfinie et celui de la barre), et deux zones de résultats coexistent (`telephone360-fr-clair-8-predefinies.png`).
  - Nommer le premier « Exécuter “Modèles d'une marque” ».
  - Envisager une seule zone de résultats.
- **C4.** « Analyse en cours… » est une région `role=status` montée à la volée, souvent non annoncée. La région devrait exister en permanence et seul son texte devrait changer. Le compte des suggestions, annoncé à chaque frappe, gagnerait à un léger délai.
- **C5.** Avec un groupe et une condition liée, le mode guidé compte environ 45 arrêts de tabulation, dont trois paires « + ET / + OU ». Envisager un seul bouton « Ajouter » par boîte, avec choix ET / OU dans le menu.
- **C6.** Formulaire de requête prédéfinie : un grand vide entre le titre et la description (marges de `.qgi-lead` et `.qgi-muted`).
- **C7.** Le menu d'ajout est déjà déplié dans la page, ce qui convient au doigt. Sur téléphone, une feuille montant du bas (principe mobile d'OntoForge) éviterait de pousser le reste de la page de 800 px (`telephone360-fr-light-5-guidee-menu.png`).

## Ordre conseillé

1. B1, puis B2.
2. I2, I3 et I4, qui sont petits.
3. I1, I5 et I6.
4. I7 et I8, avec la recette.

La recette `tools/recette/l83_revue_mobile.mjs` relève, sans échouer, les débordements, les cibles, les polices, les contrastes, la tabulation et le tableau large. Une fois les corrections faites, ses mesures peuvent devenir des assertions dans `tools/recette/l83_qgi_view.mjs` : aucun élément hors du composant à 320 px, `scrollWidth` du tableau large supérieur à `clientWidth` (ou cartes affichées), focus jamais sur `<body>` après une action du mode guidé.
