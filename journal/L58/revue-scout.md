# L58 / L59 : revue produit et usage de l'atelier Data Therapy (scout)

Relecteur : scout, 7 déc. 2026, branche `integration/L58-L59` (HEAD ac09a58). Lu : `docs/explorations/atelier-metier/maquettes/` (L57) et `maquettes-l58/` (README, HTML, CSS), `journal/L58/` (contrats, défauts, échanges, 31 captures) et `journal/L59/`, `docs/guide/utilisateur.md` (sections atelier et Data Therapy), le Data Therapy Framework V1.1 et la Rule Capture Sheet V1.0 de Jerem (texte extrait, hors dépôt), et le code utile (`workshop/krakie.py`, `tips.py`, `model.py`, `Disagreements.tsx`, `Projection.tsx`, `fr.json`). Je n'ai pas rejoué l'appli : les constats d'écran viennent des captures livrées, ceux de comportement du code. Aucun contenu de domaine du framework n'est cité ici.

```
verdict: OK avec réserves
bloquants:
  - B1 [frontend/src/screens/workshop/Disagreements.tsx:14-21] Les désaccords entendus et signalés à la main (« Signaler ») sont gardés dans `sessionStorage` de l'onglet du scribe, pas sur le serveur. Ils disparaissent à la fermeture de l'onglet ou si la main passe à un autre poste, ne sont ni dans le .krk, ni dans le compte rendu, ni visibles des autres, et ne comptent pas dans le badge de l'onglet pour un autre éditeur. Seule la décision (point ouvert, synonymes, deux choses) laisse une trace. Le texte « reste sur ce poste jusqu'à la décision » le dit, mais une séance d'une demi-journée, une coupure ou une reprise par un collègue suffisent à perdre ce que la salle a justement mis au jour. → enregistrer côté serveur (objet de séance, événement direct, entrée du .krk), ou à défaut retirer « Signaler » tant que ce n'est pas fait.
non-bloquants: voir §4
skill: skills/product-discovery : « un état saisi en séance vit dans la séance (serveur), jamais dans le navigateur » ; vérifier à chaque revue que le texte d'aide n'excuse pas une perte de données.
```

## 1. Fidélité au framework

| Élément du framework | Livré | Écart |
|---|---|---|
| 4 phases (Découverte, Brouillon, Sources, Règles) + durées du playbook 45 / 30 / 30 / 45 | Oui : fil de 6 (Cadrage et Restitution ajoutés), durées reprises, consigne à 3 colonnes (objectif et durée, question à poser, ce qu'on a en sortant) | Cadrage et Restitution sont des ajouts assumés. Voir F1 (numérotation). Le guide de l'animateur du framework donne 30 / 30 / 30 pour trois étapes : le playbook l'emporte, bien. |
| Phase 1 : glossaire à définition unique, questions d'ouverture, ressources externes qui définissent les sujets | Glossaire, statuts, synonymes, exemple, « pas à confondre avec ». La question sur les ressources est dans la consigne | Aucun champ « référence officielle » (norme, manuel) sur le terme. Or le framework s'en sert pour trancher un désaccord de mots (vote sur le terme des manuels). Voir F2. |
| Passeport et tampon, 2 questions d'or | Complet : les 2 questions Oui / Non, suggestion, décision, tampon rattaché à son passeport, repris au compte rendu | Bon. La métaphore n'est pas expliquée sur l'écran lui-même (seulement dans l'astuce et la consigne). |
| 4 profils et composition conseillée (2 experts, 1 responsable des données, 1 néophyte, animateur ; 5 à 6 personnes) | Rôles, pastilles de comparaison, conseil au-delà de 6, rien de bloquant | Bon. La pastille ne dit pas pourquoi le néophyte compte (le framework le dit : c'est le testeur de clarté). Voir U5. |
| Phase 2 : sujet, verbe, objet ; « pas de tables » | Traits nommés au milieu, relation candidate, phrase de contrôle lisible | Le « Flow Check » du guide (« toujours ? ») n'a pas de place sur le mur : un trait n'a qu'un nom, pas « toujours / parfois ». La cardinalité n'apparaît qu'à la promotion. Voir F3. |
| Phase 3 : matrice des sources (système, pivot, responsable, sécurité) | Oui, plus Data Gap et lien avec les fiches | « Concepts couverts : 1 sur 1 » sur la capture alors que 3 termes existent : le compteur ne compte que les concepts décidés et rassure à tort. Voir U6. |
| Phase 4 : SI / ALORS / PARCE QUE, livrable JSON | Fiche à 14 champs + RuleCard JSON + brouillon SHACL / SPARQL « à relire » | Voir §2. |
| 8 signaux d'alerte | Les 8 existent (`krakie.py`) : flèche sans verbe, fourre-tout, fantôme, jargon, tableur, comment au lieu de quoi, pivot manquant, tout est critique | Écart de sens sur « entité fantôme » (F4). Le sous-titre du panneau n'en cite que 6 (U7). Aucun nom de signal n'est dans le guide. |
| 9 astuces | Les 9 existent avec déclencheurs, pourquoi maintenant, une toutes les 3 min, « Fait » / « Plus tard » | Bien pensé (posture : un conseil à l'animateur, pas une alarme). Seule la règle des 30 secondes n'a pas de chrono : l'astuce se déclenche sur les deux mots, pas sur 30 s de discussion. |
| Rule Capture Sheet V1.0 | Rubriques dans l'ordre, cases sévérité et classification, brouillon, Data Gap | Écarts décidés par Jerem (niveaux neutres à la place de Rouge / Ambre / Militaire, « tout critique » à 3 fiches). Pas d'écart non décidé. |

## 2. Fiche de règle : ce qui manque ou surprend

- La capture montre bien les rubriques de la feuille. Le ton « comme à un nouveau venu » est dans l'aide du champ : bon.
- Une règle de contrôle (`must_*`) et une inférence (`becomes`) se distinguent par l'opérateur, mais la différence n'est pas expliquée à un BA ; il choisit « devient » sans savoir ce que cela change au brouillon. À dire en une phrase sous la liste.
- Le brouillon SHACL / SPARQL est présenté à un BA qui n'en veut pas : le bouton est au même niveau que « Enregistrer ». Pour le BA, c'est l'architecte qui en a besoin ; à replier ou à réserver au poste d'architecte (la règle du framework : ne pas parler jargon devant les experts).
- Le bouton « Enregistrer » est grisé sur une fiche « Complète » sans indiquer pourquoi (aucune modification) ; un état « Enregistré » le dirait.

## 3. Cohérence maquettes et écrans livrés

- **Marqueur ≠** : la maquette L58 définit une couleur dédiée (`--dis`) et la README annonce « un marqueur ≠ orange brûlé, distinct de l'ambre nouveau ». Dans les maquettes, il n'existe que sur l'écran Désaccords (fichiers 1, 2, 3 et 5 : zéro occurrence). Livré : seulement l'icône ≠ et le badge de l'onglet. Rien sur le mur (groupe ou post-it concerné), rien dans le glossaire (deux fiches du même nom côte à côte sans signe), rien sur la projection, rien chez le participant. La maquette ne l'y mettait pas non plus ; c'est donc moins un écart qu'un oubli de conception qui se voit à l'usage : le groupe ne voit pas qu'un désaccord existe tant que le BA n'ouvre pas l'onglet.
- **« Demander au groupe »** ne met à l'écran qu'un terme (`focus: term a`). Pour deux mots, la salle voit un seul mot sans l'autre ni les deux définitions : la question posée (« sont-ils la même chose ? ») n'est pas lisible à distance.
- **Désaccords, deux mots** : la maquette annonçait « qui est du même avis ». Livré : auteur et nombre de +1, et sur la capture les deux fiches disent « pas encore de définition » et « auteur non noté ». L'écran compare deux cases vides : sans définition, rien à trancher. Il faudrait demander d'abord les définitions (ou proposer de les écrire ici).
- **Responsable pré-rempli** : sur la capture, « Responsable » est « Karim » (auteur d'un des post-it). Désigner quelqu'un par défaut revient à lui coller le point ouvert sans qu'il le sache. Laisser vide et proposer les participants.
- **Format de date** : l'échéance s'affiche « 12/20/2026 » (format américain du navigateur) dans une appli en français.
- **File d'attente** : la maquette faisait passer tous les post-it par le bac ; l'écran participant livré dit « il va directement au mur » (variante de la question 1 de la README). Bon choix, mais à noter dans la décision et le guide (le guide dit encore « arrivent à droite » pour les propositions de glossaire seulement : cohérent).
- **Frise** : la capture montre « Bon de travaux » absent du glossaire alors que les autres captures le montrent présent comme terme « entendu ». Capture prise sur un état différent ou règle de calcul à vérifier (À VÉRIFIER, je n'ai pas rejoué).
- **Krakie sur la projection** : cohérent avec la maquette (bulles sans prénom, signature Krakie, badge « sans IA »).

## 4. Ce qu'un business analyste novice comprend ou non

Comprend : le mur (cinq couleurs plus l'icône plus le mot), l'ordre des phases avec la consigne sous le fil, le passeport ou le tampon, les trois issues d'un désaccord avec leur conséquence écrite, la fiche de règle (elle suit la feuille qu'il connaît), les astuces qui disent pourquoi elles arrivent.

Ne comprend pas, ou risque de mal comprendre :

- U1 **Statuts et mots du modèle** : « Terme · entendu », « défini », « validé », « relation candidate », « Promouvoir », « Chose suivie (classe) ». Les mots de l'architecte restent sur le poste du BA, malgré la posture du framework. Le « (classe) » entre parenthèses aide l'architecte, pas le BA. Prévoir un survol qui explique chaque statut.
- U2 **Gommettes, « p. » à droite des prénoms** (nombre de post-it) : jamais expliqués ; peut se lire comme un classement et mettre la salle sous pression. Le framework veut l'inverse (aucun suivisme). Écrire « post-it posés » et le réserver au BA, comme prévu.
- U3 **Natures « règle » et « irritant »** : ce ne sont pas des notions du framework (qui ne parle que d'objets, de verbes et d'attributs). Utiles (event storming), mais le BA novice ne sait pas ce qu'il doit en faire ni où elles vont (une règle posée au mur n'est pas une fiche de règle). Dire où elles vont (phase 4) ou les masquer avant.
- U4 **Participant sans cadre** : l'écran participant (03) n'affiche ni la phase en cours, ni la question posée au groupe, ni ce qu'on attend de lui. Le framework insiste sur le cadre pour des experts qui découvrent la méthode. Reprendre la version courte de la consigne.
- U5 **Pourquoi un néophyte** : les pastilles comparent la salle à la composition sans dire à quoi sert chaque rôle. Une ligne par rôle (la phrase du framework sur le rôle) évite de le lire comme un contrôle d'effectif.
- U6 **« Concepts couverts 1 sur 1 »** (matrice) : donne l'impression que la phase est finie ; compter les termes à ancrer, pas seulement ceux déjà décidés.
- U7 **Les 8 signaux** : le panneau Krakie n'en annonce que 6 et ne les appelle jamais « signaux d'alerte du framework » ; le guide ne les décrit pas. Un BA ne sait pas que « pivot manquant » ou « tout est critique » existent avant de les voir.
- U8 **Numérotation** : le fil dit « 2 Découverte et glossaire » pendant que l'intitulé long dit « 1 · Découverte », et la projection écrit « Phase 2 sur 6 · 1 · Découverte ». Deux numérotations (séance et framework) côte à côte. Garder une seule numérotation visible (celle du framework, avec Cadrage et Restitution non numérotés).

## 5. Écarts de fond et oublis

- F1 **Guide utilisateur périmé** (`docs/guide/utilisateur.md:330, 344, 371`) : « fil des huit phases (cadrage, glossaire, cas d'usage…) », « phase 8 », « un panneau par phase : Exemples, Priorités ». Ce sont les phases L57, remplacées par six en L58. Le guide en anglais est à vérifier de la même façon.
- F2 Pas de « référence officielle » sur un terme (norme, manuel, fournisseur) : sert à la règle des 30 secondes et à l'ancrage de la phase 3.
- F3 Pas de « toujours / parfois » sur un trait du mur (le « Flow Check » et la lecture inverse du framework). L'astuce « lecture inverse » pose la question mais n'a nulle part où enregistrer la réponse.
- F4 **« Entité fantôme »** : le framework décrit un concept créé pour une chose sans cycle de vie (exemple : un cercle « vrai / faux »), c'est-à-dire un terme promu comme chose alors que le test passeport donne « non / non ». Le code (`krakie.py:128-129`) signale un groupe sans aucun post-it, ce qui est autre chose (un groupe vide). Le vrai signal est donc absent. Corriger la règle : terme décidé « concept » ou promu en classe avec les deux réponses « non », ou plus simplement un groupe devenu terme dont la décision est « tampon ».
- F5 Le fourre-tout est repéré par le nombre de post-it (8) ou une liste de noms : correct pour les noms du framework (info, détails…), à garder, mais le seuil de 8 post-it signale aussi un bon gros concept central ; à mesurer en séance.
- F6 **Fiches de règle sans lien avec le mur** : une règle posée au mur ne devient pas une fiche (seule la proposition `kind: rule` le fait). Le geste « du post-it règle à la fiche » est l'équivalent, pour la phase 4, du « En faire un terme » de la phase 1.
- F7 Défaut déjà noté dans `defauts.md` (astuces et appel IA gardés en mémoire du processus, justes à une seule instance) : juste en l'état, à garder dans le guide de déploiement.
- F8 **Compte rendu** : il ne dit pas les désaccords entendus mais non tranchés (cf. B1), ni les signaux d'alerte que le BA a écartés avec « Fait ». Or le framework les présente comme matière à reporter à l'équipe projet (Data Gap) : seul le Data Gap est repris.

## 6. Carnet priorisé

Échelle valeur 1 à 5, effort S / M / L, risque faible / moyen / élevé. Inspirations : event storming (post-it typés), les outils de glossaire d'entreprise (statut et définition par terme), le Hackolade / Grafo pour la lecture en phrases.

### Maintenant (avant la première séance réelle)

| # | Idée | Problème réglé | Valeur | Effort | Risque |
|---|---|---|---|---|---|
| M1 | Désaccords signalés : enregistrés côté serveur (objet de séance, événement direct, .krk, compte rendu) | B1 : perte silencieuse de ce que la salle a repéré | 5 | M | faible |
| M2 | Mettre à jour le guide (six phases, plus de « huit », « phase 8 », Exemples, Priorités) FR et EN | F1 : un BA suit un guide faux | 4 | S | faible |
| M3 | Une seule numérotation de phase (fil, consigne, projection) | U8 | 3 | S | faible |
| M4 | « Demander au groupe » : mettre les deux mots et les deux définitions à l'écran | Le groupe ne peut pas trancher ce qu'il ne voit pas | 4 | S | faible |
| M5 | Responsable laissé vide au départ, choix parmi les participants ; date au format local | Un point ouvert attribué à quelqu'un par défaut | 3 | S | faible |
| M6 | Si une des deux fiches n'a pas de définition, le dire en tête de l'écran Désaccords et proposer de l'écrire | Écran inutile sans définitions | 3 | S | faible |
| M7 | Cadre sur l'écran participant (phase, question posée, durée) | U4 | 4 | S | faible |

### L60

| # | Idée | Problème réglé | Valeur | Effort | Risque |
|---|---|---|---|---|---|
| L1 | Marqueur ≠ (couleur `--dis` déjà définie) sur la fiche du glossaire, le groupe du mur et la projection (sans prénom), avec compte dans la barre | Un désaccord existe mais personne ne le voit | 4 | M | faible |
| L2 | Corriger « entité fantôme » selon le framework (terme promu sans cycle de vie), garder « groupe vide » comme signal distinct « à nettoyer » | F4 | 3 | S | faible |
| L3 | Survol explicatif sur chaque statut et chaque mot du modèle (entendu, défini, validé, relation candidate, Promouvoir) ; les mots techniques restent mais en second | U1 | 4 | S | faible |
| L4 | Du post-it « règle » à une fiche en un clic (comme « En faire un terme »), avec la provenance | F6 | 4 | M | moyen |
| L5 | Champ « référence officielle » sur le terme (texte libre), repris au compte rendu et à la matrice | F2 | 3 | S | faible |
| L6 | « Toujours / parfois » sur un trait, alimentant la lecture inverse et la cardinalité à la promotion | F3 | 3 | M | moyen |
| L7 | Compte rendu : section « Désaccords et signaux » (non tranchés, écartés avec leur raison) | F8 | 3 | M | faible |
| L8 | Matrice : compter les termes à ancrer, pas seulement les concepts décidés | U6 | 2 | S | faible |
| L9 | Sous-titre du panneau des signaux : les 8, avec le nom du framework ; une page du guide qui les décrit | U7 | 3 | S | faible |
| L10 | Brouillon SHACL / SPARQL replié, visible au poste d'architecte seulement ; une phrase sur « devient » contre « doit être » | §2 | 2 | S | faible |

### Plus tard

- Mode « séance guidée pour un premier atelier » : les astuces et les signaux visibles en clair avec le texte du framework, à destination d'un animateur qui découvre la méthode (compétence d'animation, pas de modèle).
- Chronomètre de 30 secondes sur un désaccord de mots, avec vote parmi les deux (framework : tranche selon le mot des documents officiels).
- Revue « néophyte » : la phrase de la fiche est relue par la personne au rôle néophyte, qui la valide (ou non) comme « comprise ».
- Rejouer une séance : transformer un .krk en séance de démonstration à blanc pour former un BA.
- Après Google Docs : vérifier réellement l'import (le guide le marque À VÉRIFIER).

## 7. Points favorables à garder

Posture « Krakie propose, l'humain décide » tenue partout (rien d'IA au mur sans clic, badge sans IA / avec IA, aucun prénom projeté) ; astuces avec « pourquoi maintenant » ; trois issues d'un désaccord avec conséquences écrites avant le clic ; fiche de règle fidèle à la feuille et brouillon jamais appliqué ; neutralité vis-à-vis de la cible (Curiosity ou Neo4j disparaît pendant l'atelier) ; vocabulaire métier seul sur la projection ; exports Word et PDF avec mention BROUILLON.

## 8. Questions pour Jerem

1. Le marqueur ≠ doit-il apparaître sur la projection (et chez les participants), ou seulement chez le BA ? Je recommande oui, sans prénom, avec le seul compte.
2. « Entité fantôme » : êtes-vous d'accord pour la lire comme un terme promu sans cycle de vie (votre définition), et non comme un groupe vide ?
3. Les natures « règle » et « irritant » : les garder en phase 1 ou les réserver à la phase 4 (les règles) pour rester au plus près du framework (objets, verbes, attributs) ?
