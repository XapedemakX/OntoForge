# L60 : échanges serveur ↔ écrans (et questions à Jerem)

| Qui | Quoi | Réponse |
|---|---|---|
| devback → Jerem | Questions d'or « passeport ou tampon » (`framework.granularity_questions`, `granularity.lifecycle`) : elles parlent de cycle de vie et restent affichées option éteinte (ce sont les questions du framework, pas le cycle de vie détaillé). Faut-il les masquer ou les reformuler quand l'option est éteinte ? | Jerem, D-L60-06 : masquées option éteinte (serveur et écrans), inchangées allumée ; fait sur la branche `lot/L60-masquage`. |
| devback → Jerem | Entité fantôme : retenu « terme promu en classe (ou relié à une classe) sans cycle de vie » ; un terme promu en attribut, relation ou valeur de liste n'est pas visé. | Jerem, D-L60-07 : validé tel quel (terme promu en classe ou relié à une classe, option active). |
| devback → devfront | Chemins des instantanés : `…/snapshots/{item_id}` (et non `{snap_id}`), pour suivre la convention du garde. Instantanés manuels classés `contribute` (pas d'If-Match exigé), mais éditeur + main du scribe requis. | contrat mis à jour |
| devback → devfront | `markers.changed` suit tout changement de désaccord : l'écran peut s'y abonner au lieu de relire la vue projetée. | — |
| devfront → devback | Vue projetée : `agenda[].label` est le libellé résolu (« 1 · Découverte et glossaire »), on ne distingue pas une phase intégrée renommée d'une phase par défaut. L'écran retire le préfixe et compare au libellé par défaut ; un champ `renamed: bool` (ou le libellé brut) simplifierait. | à voir |
| devfront → devback | `markers.changed` : écouté (dans `EVENT_TYPES`) ; l'écran participant et la projection relisent leur vue, comme pour les autres événements. | fait |
| devfront → Jerem | Pause de la SÉANCE (« Mettre la séance en pause » / « Reprendre la séance ») et pause du MINUTEUR (« Pause du minuteur » / « Lancer le minuteur », icône chronomètre) ont des libellés et des icônes distincts ; pendant une pause de séance les boutons du minuteur se cachent. | pour relecture |
| devfront → Jerem | Téléphone : déroulé en lecture et changement de phase seulement (l'écran renvoie l'éditeur à la tablette ou à l'ordinateur). Pas de maquette préalable : disposition reprise du tiroir de Krakie (L58), captures `journal/L60/screens/40` à `65` à relire. | pour relecture |
