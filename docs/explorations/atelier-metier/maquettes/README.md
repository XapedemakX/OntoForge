# Atelier métier : maquettes haute fidélité (L57)

Auteur : agent `mobile` (conception d'interface), 29 nov. 2026. Statut : maquettes à valider par Jerem avant le code des écrans L57. Aucune ligne de l'application n'est modifiée.

Ouvrir `index.html` dans un navigateur (en `file://`, sans serveur). Chaque page simule le direct de la séance (une proposition arrive, des votes tombent, une question devient couverte) et ses boutons réagissent : accepter ou rejeter, voter +1, changer de statut ou de format. Thème : `?theme=dark` ou `?theme=light`, ou le bouton en bas à droite. Polices et icônes viennent de `frontend/node_modules` (déjà installé pour l'appli), avec un repli système s'il manque. Aucune ressource tierce, aucune dépendance ajoutée. Données fictives de l'exemple automaint.

| Écran | Fichier | Captures (`captures/`) |
|---|---|---|
| 1. Poste du BA (animateur et scribe) | `1-poste-ba.html` | `1-poste-ba-1440x900-{clair,sombre}.png` |
| 2. Vue projetée | `2-vue-projetee.html` | `2-vue-projetee-1920x1080-{clair,sombre}.png`, `2-vue-projetee-1440x900-{clair,sombre}.png` |
| 3. Participant sur PC portable | `3-participant.html` | `3-participant-1440x900-{clair,sombre}.png` |
| 4. Restitution de fin de séance | `4-restitution.html` | `4-restitution-1440x900-{clair,sombre}.png` |

Recapturer : `node docs/explorations/atelier-metier/maquettes/capturer.mjs` (Playwright de `frontend/node_modules`, pages ouvertes en `file://`, aucun port).

## Choix

**Mode atelier.** Le menu des quatre étapes disparaît. Il reste une barre courte (projet, séance, direct, minuteur, « Vous tenez la saisie ») et le fil des huit phases. Le BA ne voit pas d'OWL : il choisit entre « chose suivie », « caractéristique », « lien » et « valeur de liste », avec le terme technique en petit entre parenthèses pour l'architecte. Les liens se lisent comme des phrases : « un Ordre de réparation *concerne* un Véhicule · toujours un seul ».

**Hiérarchie du poste du BA.** Trois colonnes, dans l'ordre où le regard en a besoin. À gauche, le glossaire, la matière qu'on enrichit. Au centre, le terme en discussion : son statut, sa fiche, ce qu'il devient dans le modèle, et en dessous la couverture des questions. À droite, ce qui arrive et attend une décision : les propositions des participants, puis Krakie. Krakie a sa propre couleur (bleu « info ») et le badge « propose » ; on peut l'éteindre par projet, et l'atelier reste complet sans elle. La mention « jamais projeté » est écrite sous ses propositions.

**Lisibilité à distance (vue projetée).** Tout est en `rem` et 1 rem suit la largeur de l'écran : 24 px sur 1920, 18 px sur 1440. Le texte courant fait au moins 1 rem, le terme en discussion 1,9 rem et le minuteur 2,6 rem, en police à chasse fixe pour que les chiffres ne sautent pas. On n'y voit que du vocabulaire métier : pas d'IRI, pas de « classe ». La carte reprend les zones de la Carte métier (Atelier, Parc, Constructeur), et les cardinalités y sont écrites en mots (« toujours 1 », « 1 ou plus »).

**Statuts et couverture sans dépendre de la couleur.** Chaque statut a sa forme et son mot : entendu (cercle vide), défini (demi-cercle), validé (plein). Même principe pour la couverture : couverte (plein, « oui »), en partie (demi, « en partie »), pas encore (pointillé, « pas encore »). Sur la carte, une chose validée a un trait plein et une chose à valider un trait pointillé.

**Ce qui bouge, et pourquoi.** Chaque mouvement signale un changement venu de quelqu'un d'autre :
- une proposition ou un terme arrive : glissement de 8 px, puis cadre ambre qui pulse deux fois (« c'est nouveau ») ;
- un vote : le compteur grossit un instant, et « +1 » flotte sur la vue projetée ;
- une chose apparaît sur la carte : elle grandit, un halo l'entoure, puis le lien se trace ;
- une question devient couverte : l'icône se remplit et le bandeau du bas l'annonce ;
- le minuteur : un anneau qui se vide, puis « +mm:ss » en ambre en cas de dépassement.

Les animations restent courtes (0,3 à 1,4 s), sans boucle sauf le point « en direct ». Pour ses propres saisies, le BA n'a qu'une confirmation brève : le mouvement est réservé à ce qui vient des autres. Avec `prefers-reduced-motion`, toutes les animations sont coupées et le cadre ambre reste fixe, ce qui garde l'information.

**Participants.** Sur PC portable, on garde un écran et une tâche : suivre le terme en discussion, réagir (+1, d'accord, pas d'accord, pas clair, important), voter pour les termes et les questions, proposer un terme ou une question. Le statut de chaque proposition se suit en direct : en attente, retenue (et sous quelle forme), ou non retenue (avec la raison). Les votes sont anonymes à l'écran, seuls les totaux s'affichent, pour éviter l'effet de suivisme. Les champs de saisie sont en 16 px, avec un compteur de caractères (limites du §21).

**Restitution.** À gauche, la synthèse : quatre chiffres clés, les points ouverts avec leur responsable, les termes clés, les questions indispensables, et le passage à l'architecte. À droite, l'aperçu fidèle de la première page du compte rendu. La page reste blanche dans les deux thèmes, puisque c'est un document à imprimer. On y choisit le format (Word, PDF, Google Docs) et l'en-tête (gabarit OntoForge ou votre logo). La maquette rappelle aussi que le logo est chargé pour l'export et jamais enregistré dans le dépôt, et que l'envoi vers Google Docs demande l'accord de l'utilisateur.

**Accessibilité.** Rôles et noms ARIA (`timer`, `listbox`, `switch`, `tablist`, `aria-pressed`), zones `aria-live="polite"` pour les arrivées. La carte a une description textuelle complète (`<desc>`). Le focus est visible (ambre sur fond sombre). Chez les participants, les cibles font au moins 32 px (40 px pour les réactions) ; le poste du BA, utilisé à la souris, reste dense comme le reste de l'appli. Les contrastes reprennent ceux des jetons « Abysse ».

## Questions pour Jerem

1. **Votes visibles par nom ou anonymes ?** Les maquettes affichent des totaux anonymes, au poste du BA comme à l'écran. Le BA doit-il voir qui a voté, par exemple pour relancer quelqu'un ?
2. **Projeter les propositions en attente ?** Aujourd'hui, la vue projetée ne montre que ce que le scribe a accepté (« Nouvelle chose : … »). Faut-il aussi afficher, à l'écran ou chez les participants, un compteur ou la liste des propositions en attente pour donner plus de vie, au risque de projeter des mots pas encore validés ?
3. **Le libellé des types d'élément.** « Chose suivie / caractéristique / lien / valeur de liste », avec le mot technique entre parenthèses, vous convient-il pour un BA, ou préférez-vous d'autres mots ?
