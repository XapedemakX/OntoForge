# Ligne éditoriale d'OntoForge

Auteur : `cm` (publics, piliers, canaux, rythme, règles, indicateurs). La voix et le ton sont définis avec `edito` dans `docs/editorial/voix.md` : ce document y renvoie sans le dupliquer. Brouillon de lot L54, rien n'est publié.

## 1. Promesse
OntoForge aide à concevoir une ontologie OWL 2 / SHACL, à la vérifier (conformité, bonnes pratiques, versions), puis à la transposer en modèle property graph prêt à l'emploi (Curiosity en priorité, Neo4j aussi) : ce qui passe tout seul est transposé, ce qui se perd ou risque de se perdre est mis en avant, recommandé, puis arbitré par une personne.
Ligne de conduite éditoriale : montrer le raisonnement et les compromis, pas vanter un outil. Notre crédibilité vient de la franchise sur les limites.

## 2. Publics
| Public | Ce qu'il cherche | Ce qui le convainc | Canal principal |
|---|---|---|---|
| Architectes de données | Modéliser proprement, savoir ce qui se perd entre OWL et un property graph | Exemples de constats, règles expliquées, limites assumées | LinkedIn, blog |
| Équipes graphe (Curiosity, Neo4j) | Un schéma et un code de départ fiables | Sorties réelles, différences entre cibles, mentions « À VÉRIFIER » | GitHub, Instagram, blog |
| Consultants | Gagner du temps de cadrage, expliquer un choix à un client | Méthodes réutilisables, parcours de démo court | LinkedIn, Instagram |
| Avant-vente | Une démonstration claire et sans risque de promesse excessive | Parcours de 10 minutes, ce que l'outil fait et ne fait pas | LinkedIn, Instagram (Reels de démo) |

## 3. Piliers de contenu
OntoForge est d'abord un outil de modélisation : concevoir une ontologie, la vérifier, la tenir dans la durée. La transposition vers un property graph est un pilier fort, pas le seul. La part de la modélisation (P1 et P2) est volontairement au moins égale à celle de la conversion et des cibles (P3 et P4).

| Code | Pilier | Contenu type | Part visée |
|---|---|---|---|
| P1 | Concevoir | Conception rapide d'ontologie, périmètre, questions de compétence, nommage, cardinalités, clés, carte métier pour présenter un modèle aux métiers, brouillon depuis un CSV ou un schéma SQL, import d'un fichier existant | 25 % |
| P2 | Vérifier et valider | Conformité OWL 2 (profils DL, EL, QL, RL), SHACL (shapes, validation de données), bonnes pratiques (fiches complètes, dépréciation), versions de l'ontologie, `owl:imports` (signalés, non résolus) | 25 % |
| P3 | Transposer et arbitrer | Ce qui passe tout seul, ce qui se perd, comment décider ; règles de transposition ; compensations | 15 % |
| P4 | Curiosity et Neo4j | Différences entre cibles, schéma et fichiers générés, arêtes, énumérations, contraintes | 10 % |
| P5 | Preuves et limites | Ce qui est vérifié, ce qui ne l'est pas, ce qui est marqué `À VÉRIFIER` ; transparence | 15 % |
| P6 | Coulisses | Comment l'outil est construit (équipe d'agents, revues croisées, recettes), nouveautés du dépôt | 10 % |

Répartition réelle du calendrier de 9 semaines (39 lignes) : P1 10, P2 9, P3 5, P4 4, P5 6, P6 5. Chaque publication relève d'un pilier principal. Tout contenu P3 ou P4 montre un exemple concret (un constat, un extrait de sortie, une capture) ; tout contenu P1 ou P2 montre un écran ou un exemple automaint ou trap.

## 4. Ton
Défini par `edito` dans `voix.md` ; principes communs : précis, pédagogique, sans jargon inutile, sans superlatif, tutoiement ou vouvoiement unique et constant (anglais courant et direct sur tous les canaux ; en français, vouvoiement par défaut sur le site et LinkedIn, ton plus direct et plus court sur Instagram). Une idée par publication. Un exemple avant une explication. Dire ce qui n'existe pas encore comme tel.

## 5. Canaux et formats
LinkedIn et Instagram sont les deux canaux principaux. GitHub et le blog du site sont en appui : ils hébergent la référence durable vers laquelle les deux canaux renvoient. Mastodon/Bluesky sont optionnels (voir plus bas).

| Canal | Rôle | Formats | Longueur indicative | Rythme |
|---|---|---|---|---|
| LinkedIn (principal) | Consultants, architectes, avant-vente : le raisonnement et les compromis | Publication texte avec image, carrousel PDF court (5 à 8 pages), lien vers l'article en premier commentaire | 800 à 1 300 caractères, accroche en 2 lignes | 1 par semaine |
| Instagram (principal) | Visibilité du produit, de Krakie et des démonstrations ; public technique plus jeune et curieux | Carrousel pédagogique, image de la série Krakie, Reel de démo, story | Légende de 1 à 3 phrases, 3 hashtags au plus | 2 par semaine, 1 pendant les fêtes |
| GitHub (appui) | Équipes graphe et développeurs | Notes de version, discussions, issues « bon premier ticket », README, exemples | Court, factuel, versionné | 1 par semaine au plus, selon les changements réels |
| Blog du site (appui) | Référence durable, repérable en recherche | Article de fond, tutoriel, note de méthode, en puis fr | 800 à 1 500 mots, un schéma ou une capture | 1 toutes les 2 semaines en moyenne (pause pendant les fêtes) |
| Mastodon / Bluesky (optionnel) | Communauté ontologie et web sémantique | Message court ou fil de 3 à 5 messages, en anglais ou en français | 300 à 500 caractères par message | Retirés du calendrier de 9 semaines pour le garder tenable ; à rouvrir si LinkedIn et Instagram tiennent leur rythme |

### Codes d'Instagram pour un produit B2B technique
- Format des visuels : carrousels et images en 1080 x 1350 px (4:5, occupe le plus d'écran sur téléphone) ; Reels et stories en 1080 x 1920 px (9:16). Garder les éléments importants dans la zone centrale : l'interface d'Instagram recouvre le haut et le bas des stories et des Reels, et la grille de profil recadre en carré ou en 3:4.
- Lisibilité sur téléphone : corps de texte 40 px au moins sur un visuel de 1080 px, 12 mots par ligne au plus, une idée par page, fort contraste dans les deux thèmes, pas de capture d'écran brute illisible : recadrer sur la zone utile et agrandir.
- Carrousels pédagogiques : 5 à 8 pages. Page 1 : l'accroche (une question ou un constat). Pages suivantes : une idée, un exemple, une capture recadrée. Dernière page : ce qu'il faut retenir et où lire la suite (« lien en bio »). C'est le format principal.
- Reels de démonstration : 30 à 45 secondes, enregistrement d'écran recadré en vertical, sous-titres incrustés (beaucoup de gens regardent sans le son), un seul parcours, exemple automaint ou trap uniquement. Pas de musique sous licence ; musique libre ou aucun son.
- Stories : 2 ou 3 écrans, sondages et questions pour recueillir des retours (quelle étape vous bloque, quel exemple manque).
- Légende : courte (1 à 3 phrases), la première ligne porte l'idée car la suite est repliée. Pas de lien cliquable dans une légende : écrire « lien en bio ».
- Hashtags sobres : 3 au plus, précis (par exemple #OWL, #PropertyGraph, #Neo4j), à la fin de la légende. Pas de liste de 30 étiquettes.
- Lien en bio : une seule URL, vers la page d'accueil du site ou, à défaut, vers la Documentation. Elle change selon l'actualité seulement si Jerem le décide ; pas de lien sur un service tiers de « lien en bio », qui poserait un traceur. Chaque ligne du calendrier dit vers quelle page renvoyer.
- Texte alternatif sur chaque image (champ d'accessibilité d'Instagram) et sous-titres sur chaque Reel.
- Logos de tiers : ne pas afficher les logos de Curiosity ou de Neo4j dans les visuels (étiquettes en texte), sauf décision écrite de Jerem.
- Krakie, atout naturel : une mascotte en pixel art se reconnaît d'un coup d'œil dans un fil. Série récurrente : « Krakie explique », une image en 1080 x 1350 par semaine environ, où Krakie répond à une seule question en 2 ou 3 phrases (par exemple : une question de compétence, « À VÉRIFIER », ce qui est perdu). Même gabarit à chaque fois (Krakie à gauche, question en haut, réponse en bas, numéro de l'épisode) pour que la série se reconnaisse. Krakie reste un guide pédagogique : elle ne fait pas de promesse produit, et ses réponses sont écrites à l'avance par `edito`, comme sur le site.

### Règles communes à tous les canaux
- Un message = une idée, une image ou un extrait, un chemin vers la suite (lien, ou « lien en bio » sur Instagram).
- Étiquettes : 3 au plus.
- Le même sujet est décliné, pas copié : un article de blog devient un message LinkedIn, un carrousel Instagram et, si pertinent, une discussion GitHub. Instagram reprend les sujets LinkedIn de la semaine avec un format visuel, pas le texte.
- Langue : voir la section « Langue » ci-dessous.
- Simplicité (à la curiosity.ai, sans rien copier) : visuels épurés, beaucoup d'air, deux couleurs au plus avec celles du site, une idée par visuel, peu de texte ; légendes courtes, une idée, pas d'emoji décoratifs en série, pas de jargon superflu. Une capture montre une seule zone utile, recadrée.
- Aucune publication automatique, aucun outil tiers de planification à ce stade : le calendrier est un fichier du dépôt.

## Langue
L'anglais est la langue de base du site et de toute la communication : textes, légendes, visuels, accroches, blog, GitHub. Le français est une déclinaison, jamais l'inverse.

Règle simple pour décider quand publier aussi en français :
1. Tout est d'abord écrit et publié en anglais (colonne « langue » du calendrier = `en`).
2. Une version française suit (colonne « Version FR » = `yes`) pour :
   - tous les articles du blog (fr sous `/fr/`, publié après la version anglaise) ;
   - les publications LinkedIn des piliers P1 (Concevoir), P2 (Vérifier et valider) et P5 (Preuves et limites) : un seul post bilingue, anglais d'abord, puis un séparateur et la version française, si le texte fait moins de 1 300 caractères au total ; sinon deux posts distincts, le français le lendemain.
3. Pas de version française (`no`) pour : Instagram (visuels en anglais seulement), GitHub (anglais seulement, la documentation du dépôt reste bilingue), les autres piliers sur LinkedIn (P3, P4, P6) et Mastodon/Bluesky.
4. Jamais de français seul. Pas de traduction automatique brute : `edito` écrit les deux versions, l'humaniseur relit.
Le site suit la même règle : racine en anglais, `/fr/` pour le français (voir `codes-web.md`).

## 6. Fréquence
Environ 4 à 5 publications par semaine au total : 1 LinkedIn, 2 Instagram (dont une image de la série Krakie), 1 GitHub, plus 1 article de blog toutes les 2 semaines. Semaines de fêtes allégées. Si la production visuelle devient trop lourde, garder en priorité LinkedIn, le carrousel Instagram de la semaine et l'image « Krakie explique », et retirer les Reels et les stories. Mieux vaut sauter une date que publier sans exemple réel.

## 7. Règles
1. Aucun nom de client, de personne tierce, de projet confidentiel ou de donnée d'entreprise. Exemples génériques uniquement (automaint, trap).
2. Aucun chiffre non vérifié. Un chiffre cité vient du dépôt (par exemple les 66 règles de transposition) et est revérifié le jour de la rédaction ; la colonne « vérification » du calendrier indique la source.
3. Aucune promesse que le produit ne tient pas. À proscrire : « prêt pour la production », « sans perte », « compatible avec toute version », « raisonneur complet ». À dire : le code Curiosity généré n'est pas compilé, le Cypher Neo4j n'a pas été exécuté sur une base réelle, `owl:imports` n'est pas suivi (voir `docs/guide/limites.md`).
4. Rien d'exploitable : pas de clé, pas d'adresse interne, pas de configuration de sécurité détaillée, pas de capture montrant une donnée réelle.
5. Pas de dénigrement d'un produit ou d'un concurrent. Comparer des approches, pas des marques. Ne rien copier d'un tiers (texte, image, mise en page).
6. Pas de citation, de témoignage ni d'avis inventé.
7. Toute publication passe par `edito` (fond) puis l'humaniseur (dernière passe), puis validation de Jerem. Rien n'est publié par un agent ; pour Instagram, aucun compte n'est créé ni utilisé par un agent.
8. Réponses aux commentaires : factuelles, courtes, en reconnaissant ce qu'on ne sait pas.
9. Signaler honnêtement le statut : projet en développement.
10. Licence : aucune pour l'instant. Ne jamais écrire « open source » ni « libre » dans une accroche, une légende ou un texte du site. Aucune adresse du dépôt écrite en dur : dans les brouillons, utiliser `{REPO}` (l'adresse va changer).

## 8. Indicateurs simples
À relever à la main chaque mois dans un tableau, sans outil de suivi tiers sur le site (aucun traceur).
| Indicateur | Où | Lecture |
|---|---|---|
| Étoiles, forks, tickets ouverts, clones | GitHub (page Insights) | L'intérêt technique réel |
| Visiteurs de la page Documentation | Journaux d'hébergement si Jerem les active, sinon rien | À défaut, ne pas mesurer |
| Réactions et commentaires utiles par publication | LinkedIn, Instagram | Qualité, pas volume |
| Enregistrements et partages des carrousels Instagram, durée de visionnage des Reels | Statistiques natives d'Instagram | Un carrousel enregistré est un carrousel utile |
| Visites depuis le lien en bio | Journaux d'hébergement si Jerem les active (pas de traceur) | À défaut, ne pas mesurer |
| Questions reçues et reprises dans la FAQ | Tickets, messages | Besoins non couverts |
| Publications tenues par rapport au calendrier | Calendrier (statuts) | Tenue du rythme |
Revue mensuelle de 30 minutes : garder ce qui suscite des questions précises, abandonner ce qui n'attire que des réactions superficielles.

## 9. Circuit de validation
`cm` planifie, `edito` rédige (légendes, textes des visuels, réponses de Krakie), un visuel est produit à partir des captures du site ou du produit (avec `web` quand il est réutilisable), l'humaniseur relit, `web` intègre le blog, Jerem valide et publie. Les statuts du calendrier : à rédiger, rédigé, relu, validé, publié.
