# Codes du web pour le site vitrine OntoForge

Auteur : `cm`. Destinataire principal : `web`. Brouillon de lot L54, rien n'est publié.
Public du site : architectes de données, équipes graphe, consultants, avant-vente. Ils sont techniques, pressés, et méfiants envers les promesses. Un site B2B technique est jugé en dix secondes sur trois questions : qu'est-ce que c'est, est-ce que c'est vrai, que fais-je maintenant.

## 1. La promesse en une phrase
- Une phrase, au-dessus de la ligne de flottaison, en `h1`. Elle dit ce que fait l'outil, pour qui, avec quel résultat. Pas de slogan abstrait.
- Piste (à valider avec `edito`), en anglais d'abord : "Design an OWL ontology, convert it to a property graph for Curiosity or Neo4j, and decide what gets lost." Version française : « Concevez une ontologie OWL, transposez-la en property graph pour Curiosity ou Neo4j, et arbitrez ce qui se perd. »
- Un sous-titre de deux lignes au plus : le parcours (Concevoir, Vérifier, Transposer, Générer) et la cible.
- Pas de superlatif (« le meilleur », « révolutionnaire »), pas de « solution » sans complément.

## 2. La preuve
La preuve prime sur l'adjectif. Sources autorisées : uniquement ce que le dépôt vérifie.
- Une capture réelle de l'écran Analyse & arbitrage (constats auto / à arbitrer / perdus). C'est le point qui distingue l'outil.
- Un extrait court de sortie réelle (Cypher ou C# généré) avec la mention honnête : code non compilé ou non exécuté sur une base réelle (voir `docs/guide/limites.md`). Cette franchise est un atout auprès de ce public.
- Des chiffres tirés du dépôt et relus avant publication : 66 règles de transposition, deux cibles, exemples automaint et trap. Aucun chiffre sans source dans le dépôt.
- Un lien « Voir le code » vers GitHub et un lien « Lire le guide ».
- Interdits : témoignages ou logos clients, « utilisé par », statistiques de performance, comparatifs chiffrés.

## 3. L'appel à l'action
- Un appel principal, toujours le même : « Essayer en local » (démarrage Docker, 3 commandes) ou « Lire le guide ». Un secondaire : « Voir sur GitHub ».
- Libellé verbal et concret. Pas de « En savoir plus » ni « Cliquez ici ».
- Répété : en haut (en-tête), après la preuve, en bas de page. Même libellé, même destination.
- Pas de formulaire d'inscription, pas de newsletter, pas de chat libre : cohérent avec « Krakie très limitée » et l'absence de traceur.

## 4. Structure des pages
Navigation fixe (libellés anglais d'abord : Features, How it works, Documentation, About ; en français : Fonctionnalités, Comment ça marche, Documentation, À propos), bascule EN/FR, bascule clair/sombre. Cinq entrées au plus, dans cet ordre.

| Page | Contenu attendu |
|---|---|
| Accueil | Promesse, capture, trois blocs (concevoir, vérifier, transposer et arbitrer), preuve, appel à l'action |
| Fonctionnalités | Une section par capacité réelle (éditeur, conformité OWL et SHACL, analyse et arbitrage, exports, requêtes guidées, assistant). Chaque section : un titre verbal, deux phrases, une capture |
| Comment ça marche | Le schéma OWL vers property graph en 4 étapes, avec un exemple de constat « à arbitrer » et la décision humaine |
| Documentation | Liens vers `docs/guide` et GitHub, démarrage Docker, limites connues |
| À propos | Pourquoi l'outil existe, qui le fait (sans nom de client), licence si elle est décidée par Jerem, contact (à décider) |

Règles de mise en page :
- Un seul `h1` par page, hiérarchie `h2`, `h3` sans saut de niveau.
- Sections courtes, une idée chacune, 60 à 75 caractères par ligne de texte courant, beaucoup d'espace.
- Une capture par section au plus, avec légende et texte alternatif.
- Le visiteur arrive souvent sur une page interne (via une recherche) : chaque page rappelle en haut où l'on est et propose l'appel à l'action.

## 5. Pied de page
- Liens : GitHub, Documentation, Limites connues, Mentions légales (si requises par l'hébergement choisi par Jerem), version EN/FR.
- Une ligne de licence ou « Projet en cours de développement » selon la décision de Jerem. Aucune licence pour l'instant : ne jamais écrire « open source ». Les liens vers le dépôt passent par une seule variable (`{REPO}`) à remplacer à la mise en ligne, l'adresse allant changer.
- Pas de réseaux sociaux affichés tant qu'aucun compte n'existe. Pas d'adresse e-mail personnelle ni nom de client.
- Aucun traceur, pas de bannière de cookies nécessaire s'il n'y a ni cookie ni traceur : le dire dans la page « À propos » ou la doc.

## 6. Référencement de base
- `title` : 50 à 60 caractères, unique par page, forme « Sujet de la page | OntoForge ». Accueil en anglais : « OntoForge: from OWL ontology to property graph » ; en français : « OntoForge : de l'ontologie OWL au property graph ».
- `meta description` : 120 à 155 caractères, une phrase qui donne envie de cliquer, unique par page, sans guillemets droits.
- Langue de base : l'anglais. La racine (`/`) est en anglais (`<html lang="en">`), le français vit sous `/fr/` (`<html lang="fr">`). Chaque page déclare `link rel="alternate" hreflang="en"`, `hreflang="fr"` (réciproques, une page pointe vers elle-même et vers son équivalent) et `hreflang="x-default"` vers la version anglaise. Un visiteur n'est jamais redirigé automatiquement selon la langue de son navigateur ; la bascule EN/FR est un lien visible, qui conduit à la page équivalente (pas à l'accueil).
- `link rel="canonical"` par page (adresse absolue, à renseigner quand l'hébergement sera décidé).
- Open Graph et carte sociale : `og:title`, `og:description`, `og:type=website`, `og:url`, `og:image` (1200 x 630, texte lisible, sans nom de client), `og:locale` (`en_US` à la racine, `fr_FR` sous `/fr/`, avec `og:locale:alternate` pour l'autre langue), `twitter:card=summary_large_image`. Image locale uniquement, aucune ressource tierce.
- URLs : minuscules, sans accent, tirets, courtes, stables. Anglais à la racine : `/features/`, `/how-it-works/`, `/documentation/`, `/about/`, `/blog/`. Français sous `/fr/` : `/fr/fonctionnalites/`, `/fr/comment-ca-marche/`, `/fr/documentation/`, `/fr/a-propos/`, `/fr/blog/`. Ne jamais changer une URL publiée sans redirection.
- `sitemap.xml` listant toutes les pages (anglais à la racine, `/fr/`) et leurs alternates `hreflang` ; `robots.txt` à la racine. En l'état de brouillon (non publié), `robots.txt` interdit l'indexation (`Disallow: /`) ; à inverser à la mise en ligne, par décision de Jerem.
- Visuels et aperçus : les images Open Graph et les visuels réutilisables existent en version anglaise (celle de la racine) et française ; l'anglais est la version par défaut partout, y compris sur Instagram et LinkedIn. Les images de partage restent sobres : peu de texte, grand, beaucoup d'espace, comme sur le site.
- Prise en compte d'Instagram et des canaux principaux (LinkedIn, Instagram) :
  - Instagram n'affiche pas d'aperçu de lien : les légendes ne sont pas cliquables, le public passe par le lien en bio. La page de destination est donc l'accueil (ou la Documentation) : elle doit se comprendre seule, en quelques secondes, depuis un téléphone.
  - L'aperçu Open Graph reste utile pour LinkedIn (et pour les messageries). Image 1200 x 630, avec le titre court bien lisible, car LinkedIn recadre.
  - Prévoir des visuels réutilisables : captures de l'écran Analyse & arbitrage, de l'éditeur et du modèle cible en haute définition, et planches de Krakie sur fond uni, exportables en 1080 x 1350 (carrousels) et 1080 x 1920 (Reels et stories). Marges de sécurité d'au moins 8 % sur les bords ; l'élément clé dans la zone centrale.
  - Un dossier de visuels source, avec nom explicite et texte alternatif associé, évite de refaire les captures à chaque publication.
  - Aucun pixel de suivi, aucun paramètre de suivi dans les liens (pas de `utm_`) : cohérent avec l'absence de traceur.
- Données structurées : facultatif. Si utilisées, `SoftwareApplication` en JSON-LD local, avec uniquement des champs vérifiables (nom, description, `applicationCategory`). Pas de note ni d'avis inventés.
- Texte des liens explicite, images avec `alt`, titres qui contiennent les termes réels du public (ontologie OWL, property graph, SHACL, Curiosity, Neo4j, transposition).
- Performance : pages légères, images en WebP ou SVG avec `width` et `height` (pas de décalage de mise en page), `loading="lazy"` sous la ligne de flottaison, polices système.

## 7. Accessibilité
Objectif : WCAG 2.2 niveau AA.
- Contraste texte 4,5:1 (3:1 pour le gros texte et les éléments d'interface) en clair et en sombre ; tester les deux thèmes.
- Navigation entière au clavier, focus visible et jamais supprimé, ordre de tabulation logique, lien d'évitement « Aller au contenu » en premier.
- Repères sémantiques : `header`, `nav`, `main`, `footer`, un seul `main`. Boutons pour les actions, liens pour la navigation.
- Texte alternatif utile sur chaque capture (ce qu'elle montre, pas « capture d'écran »). Images décoratives : `alt=""`.
- Respect de `prefers-color-scheme` et `prefers-reduced-motion` ; aucune animation indispensable ni clignotement.
- Cibles tactiles d'au moins 44 x 44 px (24 minimum selon WCAG 2.2).
- Ne pas transmettre une information par la couleur seule (les constats auto / à arbitrer / perdus ont aussi une étiquette textuelle).
- Bascule de langue : `lang` correct sur la page et sur les passages dans l'autre langue.
- Krakie : bouton avec nom accessible, bulle fermable au clavier (Échap), focus piégé seulement si c'est une boîte de dialogue, réponses lisibles par lecteur d'écran (`aria-live` poli), questions en vrais boutons.

## 8. Mobile
- Conception mobile d'abord, vérifiée à 400 px et 1440 px, sans défilement horizontal.
- `meta viewport` standard, pas de blocage du zoom.
- Texte de 16 px au moins, interlignage 1,5, grandes zones tactiles, menu replié accessible au clavier et au toucher.
- Captures : version réduite lisible ou recadrée sur la zone utile ; ne pas imposer une capture de 1440 px réduite à 400 px, illisible.
- Blocs de code défilables sans casser la page ; pas de tableau qui déborde (le transformer en cartes empilées sous 600 px).

## 9. Ce qu'il faut éviter
- Les superlatifs, le jargon marketing (« solution de bout en bout », « révolutionnaire », « IA de pointe »).
- Toute promesse que le produit ne tient pas : par exemple « code prêt pour la production » alors que le code généré n'a pas été compilé ni exécuté sur une base réelle ; « sans perte » alors que certains constats sont `lost` ; « raisonneur complet » alors que les `owl:imports` ne sont pas suivis.
- Les noms de clients, logos, témoignages, chiffres de performance non vérifiés.
- Le carrousel automatique, la vidéo en lecture automatique, les fenêtres surgissantes, les bannières intrusives.
- Les ressources tierces (polices, scripts, analytics, iframes) : le contrat exige aucune requête vers un tiers.
- Les images de banque générique ; préférer de vraies captures et le visuel de Krakie.
- Une copie de curiosity.ai : logo, textes, images, mise en page exacte, nom de marque. S'en inspirer pour la sobriété (beaucoup d'air, peu de couleurs, typographie nette), rien de plus.
- Les pages orphelines et les liens morts : vérifier chaque lien interne avant livraison.
- La traduction automatique brute : fr et en sont rédigés, avec parité des pages.

## 10. Liste de contrôle pour la recette
1. Un `h1` par page, une promesse lisible sans défiler.
2. Un appel à l'action principal identique partout.
3. `title`, `description`, `canonical`, `hreflang` (en, fr, x-default), Open Graph présents et uniques, dans la langue de la page.
4. `sitemap.xml` et `robots.txt` cohérents avec l'état (brouillon ou publié).
5. Contraste, clavier, focus, `alt`, lien d'évitement vérifiés en clair et en sombre.
6. 400 px et 1440 px sans défilement horizontal.
7. Aucune requête réseau vers un tiers, aucune erreur JavaScript.
8. Aucune affirmation produit sans source dans le dépôt ; limites visibles sur la page Documentation.
9. Aucun nom de client, aucune clé, aucune adresse interne.
