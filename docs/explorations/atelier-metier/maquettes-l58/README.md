# Atelier métier : maquettes L58 (tableau blanc, frise, Krakie collègue, désaccords)

Auteur : agent `mobile` (conception d'interface), 29 nov. 2026. Statut : étape 1 du lot L58, à valider par Jerem avant tout code. Aucune ligne de l'application n'est modifiée.

Ouvrir `index.html` en `file://`. Les pages reprennent la feuille des maquettes L57 (`../maquettes/atelier.css`, jetons « Abysse ») et le chrome des écrans réels L57 (rail, en-tête, barre d'atelier, fil des phases). Polices, icônes et images de Krakie viennent de `frontend/` ; aucune ressource tierce, aucun réseau. Données fictives automaint, prénoms seulement. Recapturer : `node docs/explorations/atelier-metier/maquettes-l58/capturer.mjs` (Playwright, `file://`, aucun port ; le script signale toute requête externe, erreur de console ou débordement).

| Écran | Fichier | Captures (`captures/`, clair et sombre) |
|---|---|---|
| 1. Tableau blanc, poste du BA | `1-tableau-ba.html` | `1-tableau-ba-1440x900-*` |
| 1 bis. Réglages de Krakie | `1-tableau-ba.html?panneau=krakie` | `1-tableau-ba-reglages-krakie-1440x900-*` |
| 2. Tableau blanc, participant | `2-tableau-participant.html` | `2-tableau-participant-1440x900-*` |
| 3. Frise d'événements | `3-frise.html` | `3-frise-1440x900-*` |
| 4. Désaccords | `4-desaccords.html` (`?cas=2`) | `4-desaccords-meme-mot-1440x900-*`, `4-desaccords-deux-mots-1440x900-*` |
| 5. Écran projeté | `5-projection.html` (`?volume=discret`) | `5-projection-actif-{1920x1080,1440x900}-*`, `5-projection-discret-1920x1080-*` |

## Choix

**Post-it.** Cinq natures, chacune avec sa couleur, son icône et son mot écrits sur le post-it : chose (jaune, cube), événement (orange, éclair), règle (lilas, balance), question (bleu, point d'interrogation), irritant (rose, flamme). Les couleurs suivent l'usage de l'event storming ; la couleur n'est jamais seule. En sombre, le papier est un peu atténué et l'encre reste foncée.

**Le mur du BA.** Le mur à gauche, à droite « Dans la salle », « À décider » et Krakie. On glisse un post-it dans un cadre pour le regrouper. Un groupe devient un terme du glossaire en un clic (« En faire un terme ») : ses post-it sont alors l'origine du terme. La pastille « Terme » ouvre « D'où vient ce terme ? », qui liste chaque post-it, son auteur, et « accepté par Camille » pour ceux de Krakie. « Tracer un lien » relie deux groupes : le trait devient une relation candidate posée en question (« concerne ? »), qu'on envoie au glossaire comme lien entendu. Les gommettes sont limitées à 3 par personne ; le BA voit les prénoms au survol, l'écran projeté ne montre que des totaux (D-L57-01).

**Bac des arrivées.** Les post-it des participants et de Krakie arrivent hachurés, marqués « en attente », dans un bac en bas du mur. Le BA les place avec « Au mur » dans la file « À décider », ou les glisse lui-même.

**Frise.** Les événements se lisent au passé, de gauche à droite, en trois temps (arrivée, en atelier, sortie). Dessous, les règles, irritants et questions qui s'y rattachent. En bas, les choses manipulées : une ligne de vie par chose, avec un point par événement qui la touche. Une chose absente du glossaire (Facture, Devis) a une ligne pointillée orange et un bouton « Au glossaire ».

**Désaccords.** Un marqueur ≠ orange brûlé, distinct de l'ambre « nouveau ». Deux cas : même mot avec deux définitions (« clôture » : fin des travaux ou facture réglée), ou deux mots pour la même chose (« bon de travaux » et « ordre de réparation », mis dans le même groupe avec le même exemple). L'écran met les deux définitions côte à côte, avec qui l'a écrit et qui est du même avis, et montre où le mot apparaît et ce qui en dépend. Il propose trois issues : deux choses, un seul sens, ou ne pas trancher → point ouvert avec un responsable et une échéance. Le point ouvert garde sa provenance.

**Krakie collègue.** Il a sa ligne dans « Dans la salle » (avatar, volume, « ne vote pas ») et son avatar dans la barre d'atelier. Ses post-it et propositions sont signés et passent par la même file que ceux des humains. Deux badges le distinguent :
- **sans IA** (cadre, calculatrice) : doublons, couverture, désaccords, temps, calculés sur les objets de la séance ;
- **avec IA** (plein, baguette) : définitions, questions « et si ? », post-it, brouillon de synthèse, au choix du BA, avec le fournisseur affiché (Ollama local).

Volume : silencieux (il ne parle que si on lui demande), discret (file du BA seulement), actif (bulles sur l'écran projeté et post-it visibles des participants), comme le prévoit D-L57-03. Le bouton « Krakie, ton avis ? » marche aussi en silencieux. L'animation (relance d'un silencieux, tour de table, rythme) est une option de séance, éteinte par défaut. Sur l'écran projeté, ses bulles n'ont jamais de prénom : la relance nominative (« Nadia : rien posé depuis 18 min ») reste sur le poste du BA.

## Ce qui bouge, et pourquoi

Comme en L57, seul ce qui vient des autres bouge. Un post-it qui arrive se colle (petite chute avec une rotation, 0,5 s). Une gommette fait grossir le compteur un instant. Une proposition ou un groupe devenu terme reçoit le cadre ambre qui pulse deux fois. Un trait tracé se dessine. Une bulle de Krakie monte et l'ancienne pâlit ; l'avatar s'anime 2 s pendant qu'il « parle ». Le tiroir des réglages glisse. Avec `prefers-reduced-motion`, plus rien ne bouge (même l'anneau du minuteur avance par crans) ; le cadre ambre reste, fixe, pour garder l'information. Vérifié avec Playwright : zéro animation active en mouvement réduit.

## Garde-fous de Krakie

1. **Il propose, l'humain décide.** Rien de lui n'entre au mur, au glossaire ou dans le modèle sans le clic du scribe. Il ne vote pas et ne compte pas dans les critères de succès.
2. **Provenance tracée.** Ses post-it gardent « Krakie » même une fois acceptés (aussi sur l'écran projeté, alors que les prénoms des humains n'y figurent pas : on doit toujours voir ce qui ne vient pas d'un humain). « Proposé par Krakie, accepté par Camille » suit le terme jusqu'au compte rendu.
3. **Sans IA / avec IA visibles.** Chaque intervention porte son badge ; l'atelier reste complet sans modèle de langue.
4. **Volume.** Le BA règle combien Krakie parle et où (silencieux, discret, actif) ; l'animation est éteinte par défaut ; aucun prénom dans ce qui est projeté.

## Questions pour Jerem

1. **Post-it des humains : file ou mur direct ?** Les maquettes font passer tous les post-it par le bac « en attente », comme les propositions L56. À 5 personnes qui écrivent vite, le scribe risque de crouler. Variante : les post-it humains vont directement au mur (le scribe peut les retirer), et seuls ceux de Krakie attendent.
2. **Krakie signé sur l'écran projeté.** Garder la signature « Krakie » sur ses post-it projetés alors que les prénoms humains n'y sont pas, cela vous va ?
3. **Gommettes : 3 par personne et par phase ?** Ou un nombre réglable par le BA, remis à zéro à chaque vote ?
