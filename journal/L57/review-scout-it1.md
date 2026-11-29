verdict: KO

Relecture scout, it1, parcours du BA non ontologue et des participants. Basée sur : les captures `journal/L57/screens/` (poste du BA, vue projetée 1440 et 1920, participant, restitution), les captures du guide, le code des écrans (`frontend/src/screens/workshop/`), les clés `ws.*` de `fr.json`, le guide « Conduire un atelier métier », les maquettes et D-L55-01 à 05, D-L57-01 à 03. Je n'ai pas relancé l'appli ni la recette (45 contrôles verts selon le rapport) : tout ce qui suit vient des captures, du code et des textes, pas d'une séance jouée. Aucune correction faite.

Réponse à la question : pas encore. Un BA non ontologue sait tenir la saisie et promouvoir un terme (c'est bien fait). Mais rien ne le conduit à travers les 3 h 30 : les huit phases sont un fil de boutons, pas un déroulé.

## Bloquants (pour une première séance réelle)

- [`Workshop.tsx`, `BaDesk.tsx`, `fr.json` `ws.phase.*`] **Aucune consigne par phase.** Le BA voit « 4 Choses et liens » et le même écran à trois colonnes qu'en phase 2. L'exploration (§3) promettait pour chaque phase ce que fait le BA, ce que font les participants et la question à poser (« est-ce une chose, une caractéristique, un lien ? », « un ordre concerne-t-il toujours un seul véhicule ? »). Rien de tel n'est livré : les clés `ws.phase.*` ne portent que le nom. Un non-ontologue a besoin, par phase, de deux ou trois lignes (objectif, question à poser au groupe, ce qu'on doit avoir en sortant) et du minuteur prévu. → ajouter un bandeau repliable « Cette phase » sous le fil des phases (fr/en), contenu statique, sans LLM.
- [poste du BA, phases 1, 5, 6, 7] **L'écran ne change pas avec la phase, et trois phases n'ont pas de place.**
  - Cadrage (1) : l'objectif et les usages ne sont saisis qu'à la préparation ; aucune surface pendant la phase pour les relire ou les corriger.
  - Exemples (5) : pas de lieu dédié. Un exemple ne se met que dans le champ « Exemple » d'un terme ; pas de contre-exemple.
  - Règles (6) : un onglet de texte libre avec catégorie, sans lien avec un terme ni exemple ni question. Le trio règle, exemple, question n'existe pas.
  - Priorités (7) : on vote +1 et on classe indispensable, utile, plus tard, mais rien ne dit « voilà les indispensables » (ni tri ni liste), sans le « périmètre depuis les ★★★ » de la maquette C (hors lot, mais le tri par priorité devrait être là).
  
  Pour une séance honnête : au minimum, mettre en avant l'onglet utile selon la phase (phase 6 → Règles, phase 7 → questions triées par priorité puis votes), et dire dans la consigne où ranger un exemple.
- [`Projection.tsx`, `02-vue-projetee-*`] **Vue projetée : la bande du bas n'est pas lisible à distance et se coupe.** Sur la capture 1440, le dernier événement est tronqué (« Nouveau »), la pastille « En direct », le thème et « Plein écran » (≈ 11 px) se glissent dans le même bandeau que le fil d'événements et « Points ouverts : 0 ». À 1920, quatre événements répètent presque le même texte (« Nouveau terme : concerne le véhicule », « Dans le modèle : concerne le véhicule »). À 5 m, on ne lit que les titres. → ne garder que deux ou trois événements, plus gros, sans doublon, et sortir les contrôles du bandeau (D-L57-01 demande « bandeau d'événements », pas un bandeau chargé).
- [`Projection.tsx`, libellé `INDISP.`] **L'abréviation « INDISP. » sur les questions projetées** est un code de l'outil, pas un mot du métier ; à cinq mètres on lit « indisponible ». → « Indispensable » en entier (ou une étoile + mot), y compris sur le poste du BA et la restitution (`INDISP.` apparaît sur les trois).
- [captures versionnées, `docs/guide/img/fr/atelier-poste-ba.png`, `journal/L57/screens/01-*`, `03-*`] **Les captures du guide montrent la chaîne d'attaque** `<img src=x onerror="window.__pwned=1">` comme proposition rejetée (et chez le participant). La recette l'utilise à raison, mais ces captures partent dans le guide public et chez les clients. → régénérer les captures du guide sur un jeu propre (proposition rejetée avec un texte métier).

## Non-bloquants

Vocabulaire
- Le glossaire et la promotion sont bien traduits (« Chose suivie (classe) », « Lien (relation) », phrase de contrôle « un Ordre de travail concerne un Véhicule »), conformes à D-L57-01. Le mot « classe » n'est expliqué nulle part : OK, le BA n'a pas à le connaître, c'est le libellé du métier qui domine.
- « Questions de compétence » est du jargon d'ontologue (NeOn) sur le poste, le participant (« votez pour celles qui comptent ») et la restitution. Pour les experts : « Questions auxquelles le système doit répondre ». La projection dit déjà « Nos questions » : aligner.
- `ws.err.promotion_refused` : « Promotion refusée par les contrôles OWL 2 : {errors} » et `ws.err.already_promoted` avec `{iri}` : un message d'erreur est le seul endroit où le BA verra OWL et une IRI. À traduire en métier (« Ce lien est impossible : … »), le détail technique repliable.
- Guide : « note l'origine dans `dcterms:source` » dans le paragraphe du BA. À déplacer dans la partie architecte.
- La « couverture » (couverte / en partie / pas encore) est claire sur la projection (« le modèle sait y répondre »), moins sur le poste (« couverte ») ; mettre la phrase longue au poste aussi.

Prise de la saisie
- Le bouton « Vous tenez la saisie » est un état qui se lit comme un bouton d'action (« cliquer le rend » dans le guide). Un BA qui clique pour « vérifier » rend la main sans le vouloir en pleine séance. Libellé d'état et bouton « Rendre la saisie » à part, avec confirmation.
- Si un second compte essaie d'écrire, le message `ws.takeHint` est dans un bandeau discret (« notice soon ») : en séance de groupe avec un scribe séparé de l'animateur, vérifier qu'un onglet 409 est évident.

Poste du BA
- Dense mais lisible à 1440 : glossaire à gauche, fiche au centre, propositions à droite. L'espace vide sous la file de propositions à droite pendant que le panneau Questions est étroit ; le panneau Krakie s'insère en bas sans pousser le contenu : bien.
- « En faire un point ouvert » est à côté de l'icône poubelle sans confirmation visible : risque de suppression d'un terme validé par erreur (annuler ?). À vérifier.
- Krakie sans LLM : le panneau dit « Rien à signaler » ; correct et sobre, mais l'interrupteur local par navigateur n'est pas le « IA au choix du BA par projet » de D-L55-01 (écart connu, déclaré L58).

Participant
- La vue est claire : un seul terme en grand, quatre réactions, glossaire avec +1, formulaire « Proposer », « Mes propositions » avec raison du rejet. Le prénom pré-rempli puis modifiable est bien (D-L55-05).
- « Lecture seule » (pastille jaune en haut) et « Envoyer au scribe » côte à côte : un expert se demandera s'il peut écrire. Remplacer par « Vous participez » dans cette vue.
- Le compte lecteur impose une connexion ; l'accès par lien est hors lot (D-L56-01), mais c'est le premier frein d'une séance réelle : prévoir les comptes avant le jour J et le dire dans le guide (« Préparer »).
- Les réactions « Pas d'accord » sont affichées à tous les participants avec le total : à confirmer avec D-L57-01 (votes anonymes = totaux seulement : respecté).

Restitution
- Bien : synthèse en quatre cartes, aperçu de la première page, carte « Pour l'architecte ». Les boutons Word / PDF / Google Docs et Gabarit / Logo ont l'air actifs alors que l'export est désactivé (L59) : ils sont sélectionnables sans effet ; seul le bouton « Exporter en Word » est grisé avec la mention. Griser aussi les sélecteurs ou mettre « bientôt ».
- L'aperçu est tronqué à un seul document d'une page ; la section « Points ouverts » vide affiche « — ».

Écarts avec les maquettes validées
- Maquette C : colonnes « Réponse d'exemple », étoiles de priorité, votes en pastilles, « Termes ne servant à aucune question », « Créer le périmètre du POC depuis les ★★★ » : absents ou réduits (priorité en badge, votes en un nombre). La réponse d'exemple (utile pour la recette POC) n'existe pas.
- Maquette A : « Dit par : responsable atelier, 10:22, phase 2 » devient « Noté pendant la phase 'Cadrage' » (l'auteur et l'heure manquent) ; le bandeau Krakie « Appliquer / Ignorer » n'a que du déterministe.
- Maquette B : cardinalités sur les liens (« toujours 1 », « 0 ou plusieurs ») absentes de la carte projetée ; la carte ne montre que ce qui a été promu (choix déclaré, raisonnable, mais la phase 4 n'affiche donc rien avant la première promotion).

Écarts avec D-L57-01
- Votes anonymes sur la projection : conforme (totaux). Prénoms sur le poste du BA : conforme (« +1 : Karim »).
- Propositions « en attente » sur la projection : le code est là (`wsp-pending`) mais **aucune capture ne le montre** (elles sont à 0 dans toutes). Je n'ai pas pu vérifier le rendu ; à ajouter à la recette.
- Libellés « métier (technique) » : conformes sur la fiche (« Chose suivie (classe) »). Sur la carte du participant et les pastilles, seule la forme courte apparaît (« chose », « caract. », « lien ») : abréviation « caract. » à éviter.

## Questions pour Jerem (non bloquantes)
1. Le BA animateur et le scribe sont-ils la même personne pour la première séance ? Le guide suppose un seul poste ; la consigne par phase est d'autant plus utile si oui.
2. Souhaites-tu une phase « Cadrage » où l'objectif et les usages sont saisis à l'écran, plutôt qu'à la préparation seulement ?

## Idées pour L58 (sans élargir L57)
- **Tableau blanc à post-it** : une zone libre où chaque participant dépose un post-it (déplaçable), et le BA le « transforme » en terme, question, règle ou point ouvert d'un clic, avec la phrase d'origine conservée. Remplace le tableau physique des phases 1, 3 et 5, et alimente la file existante (aucune nouvelle logique de promotion).
- **Krakie, collègue virtuel** : un participant à part entière avec son avatar (le rapport prévoit déjà `Participant.kind = 'krakie'` et l'auteur réservé). Rôles possibles : poser la question de relance de la phase (« vous avez dit "dossier" : est-ce le même mot que "dossier client" ? »), proposer des contre-exemples en phase 5, lire à voix haute le temps restant, rédiger le brouillon de compte rendu. Garder la règle D-L55-01 : le BA décide, et Krakie est visible dans la file avec son badge « proposée ».
- **Rappel de phase** : à 80 % du minuteur, une alerte douce au BA (pas sur la projection) avec « passer à la phase suivante ? ».
- **Gabarit de consignes** exportable pour le BA (une page A4 par phase) : réutilise le contenu des consignes proposées plus haut.

skill: ajouter à `skills/product-discovery` : tout écran d'animation doit proposer une consigne par étape, et la projection se juge à 5 m (taille, pas d'abréviation, pas de doublon).
