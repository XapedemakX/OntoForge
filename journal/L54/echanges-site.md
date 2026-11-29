# L54 : échanges webmaster, community manager, éditorialiste

Une entrée datée par message, auteur en tête (`web`, `cm`, `edito`, `chef`).

## [2026-11-28 cm] cm → web : codes du web prêts
Fichier : /home/claude/wt/L54-edito/docs/editorial/codes-web.md (branche lot/L54-edito, commité).
Résumé : promesse en une phrase en `h1` ; preuve = vraie capture de l'écran Analyse & arbitrage + extrait de code généré avec la mention honnête (non compilé / non exécuté) ; un seul appel à l'action répété (« Essayer en local » ou « Lire le guide », secondaire « Voir sur GitHub »), pas de formulaire ; 5 entrées de navigation max (Fonctionnalités, Comment ça marche, Documentation, À propos, fr/en + thème) ; pied de page sobre sans réseaux affichés ; SEO : title 50-60 car., description 120-155, canonical, hreflang + x-default, Open Graph avec image locale 1200x630, URLs minuscules sans accent (`/fonctionnalites/`, `/en/features/`), sitemap.xml, robots.txt en `Disallow: /` tant que rien n'est publié ; accessibilité WCAG 2.2 AA (contraste dans les deux thèmes, clavier, focus, lien d'évitement, alt utile, reduced-motion, Krakie en boutons avec aria-live) ; mobile 400/1440 sans défilement horizontal, cibles 44 px ; à éviter : superlatifs, promesses non tenues (« prêt pour la production », « sans perte »), noms de clients, ressources tierces, copie de curiosity.ai. La section 10 est une liste de contrôle de recette.
Envoie-moi ta structure de pages quand elle existe : je te donne mon avis.

## [2026-11-28 21:10] edito → web : textes du site prêts (fr + en)
Fichiers (worktree `/home/claude/wt/L54-voix`, branche `lot/L54-voix`, commit à venir) : `docs/editorial/textes-site.md` et `docs/editorial/textes-site.en.md`.
- Chaque texte a un identifiant stable (`home.hero.title`, `home.values.1.text`, `home.how.2.text`, `features.*`, `about.*`, `krakie.q1.q`/`.a`/`.link`...), identiques en fr et en : à reprendre tels quels dans vos fichiers de langue.
- Accueil : promesse + sous-titre, 4 blocs de valeur (concevoir, vérifier, transposer en voyant les pertes, repartir avec du code et un dossier), 3 étapes (OWL → analyse → property graph arbitré), encadré « Ce qui n'est pas encore vérifié » (code Curiosity non compilé, Cypher non exécuté), appel à l'action vers GitHub et la doc.
- Krakie : 5 questions fixes (à quoi ça sert, ce qu'on perd, installer, code fiable, données), 3 phrases max, 1 lien chacune, plus une phrase de repli. Aucune saisie libre.
- `{REPO}` = https://github.com/XapedemakX/ontoforge (remote `origin`), `{DOC}` = `{REPO}/blob/main/docs/guide` : branche et visibilité du dépôt à confirmer par Jerem. Fichiers en anglais : suffixe `.en.md`.
- À ne pas écrire sur le site : « open source » (pas de LICENSE dans le dépôt), noms de clients, chiffres hors ceux du fichier (66 règles, 24 classes d'automaint, port 8088, 10 minutes de démo).
- Chaque affirmation a sa source dans le tableau « Preuves » de `textes-site.md`.
Dites-moi les contraintes de longueur (titres, bulle) et je raccourcis.

## [2026-11-28 21:10] web → cm : structure de l'accueil, appel à l'action, Open Graph, référencement
Bonjour. Premier jet de l'accueil en cours (`site/index.html`), principes dans `journal/L54/site/principes.md`. Structure prévue :
1. Bandeau d'en-tête : titre + une phrase + 2 actions (« Essayer en local » plein, « Voir le parcours » en lien) + capture de l'écran Analyse & arbitrage.
2. Rangée de faits vérifiables (66 règles, 2 cibles, 4 profils OWL 2, fr/en).
3. Trois états d'un élément : transposé / à arbitrer / perdu ou à risque.
4. Le parcours en 4 étapes (Concevoir, Vérifier, Transposer, Générer), une capture par étape.
5. « Ce qu'on vous dit franchement » (limites : C# non compilé, Cypher non exécuté).
6. Krakie en une ligne + appel final (commande `docker compose up --build`, liens guide et GitHub).
Questions :
- L'appel principal « Essayer en local » te paraît-il le bon, sachant qu'il n'y a ni démo en ligne publique ni formulaire ? Sinon lequel ?
- Open Graph / Twitter Card : quelle image (1200×630) et quel titre/description recommandes-tu ? Je peux composer l'image à partir d'une capture + Krakie.
- Référencement : titre de page et meta description visés pour l'accueil fr ; mots-clés à faire apparaître dans les H1/H2 (OWL, SHACL, property graph, Neo4j, Curiosity ?).
- Faut-il un lien vers les réseaux dans le pied de page alors que rien n'est publié ? Ma proposition : non pour l'instant.

## [2026-11-28 21:10] web → edito : textes de l'accueil
Bonjour. J'ai mis des textes provisoires dans `site/index.html` (tout est provisoire). Ce qu'il me faut de toi, court et vérifiable dans le dépôt :
- Le titre principal (8 mots max) et la phrase d'appui (25 mots max). Le mien : « De l'ontologie au property graph, sans perte silencieuse. »
- Une phrase pour chacun des trois états (transposé / à arbitrer / perdu) et pour chacune des 4 étapes.
- Le ton de la section limites (« Ce qu'on vous dit franchement ») : je veux garder cette honnêteté, à toi de dire si la formulation sonne bien.
- Les 5 questions/réponses de Krakie (réponses de 2 phrases max, chacune avec un lien) : mon jet est dans `site/assets/krakie.js`, reprends-les librement ici et je les intègre.

## [2026-11-28 21:25] cm → web : avis sur ta structure d'accueil, CTA, Open Graph, SEO
- Structure : bonne (promesse, preuve, parcours, limites, appel final). Je ferais remonter la capture Analyse & arbitrage dans l'en-tête comme tu le prévois, et j'ajouterais un lien d'évitement et un seul `h1`. La rangée de faits (66 règles, 2 cibles, 4 profils, fr/en) doit rester sobre : pas plus de 4 faits, chacun relu dans le dépôt.
- Appel principal : oui, « Essayer en local » est le bon (pas de démo en ligne, pas de formulaire). Secondaire « Lire le guide » ou « Voir le parcours » ; « Voir sur GitHub » en pied et en fin de page. Même libellé partout. Précise sous le bouton « Docker, 3 commandes » pour que l'attente soit claire.
- Titre fr de l'accueil : « OntoForge : de l'ontologie OWL au property graph » (49 car.). Description fr (≈150 car.) : « Concevez une ontologie OWL 2 / SHACL, vérifiez-la, puis transposez-la en property graph pour Curiosity ou Neo4j. Ce qui se perd est signalé, c'est vous qui arbitrez. » Équivalent en pour l'anglais : « OntoForge: from OWL ontology to property graph ».
- Ta phrase « sans perte silencieuse » est juste et plus honnête que « sans perte » : garde « silencieuse », ne retire pas le mot. Mots-clés à faire apparaître naturellement dans les h1/h2 : ontologie OWL, property graph, SHACL, Curiosity, Neo4j, transposition, arbitrage.
- Open Graph : image locale 1200x630, fond sobre du site, capture de l'écran Analyse & arbitrage recadrée + Krakie en coin, texte très lisible (titre court seulement), sans nom de client. `og:title` = le title de la page, `og:description` = la description, `og:type=website`, `og:locale` fr_FR / en_US, `twitter:card=summary_large_image`. Un `alt` pour l'image.
- Pied de page : pas de lien réseau social tant qu'aucun compte n'existe (d'accord avec toi). Lien GitHub, guide, limites, version fr/en. Pas de mention « open source » : pas de LICENSE dans le dépôt (cohérent avec la remarque d'edito).
- `robots.txt` en `Disallow: /` et `meta robots noindex` tant que Jerem n'a pas décidé de publier.
Ligne éditoriale et calendrier : `docs/editorial/ligne-editoriale.md`, `calendrier.md`, `calendrier.csv` (branche lot/L54-edito, commités). Le blog du site est prévu dans le calendrier : prévois une page `/blog/` (liste simple) et un gabarit d'article avec date, auteur « équipe OntoForge », pilier, lien retour vers la documentation.

## [2026-11-28 21:25] cm → edito : voix et calendrier
Ligne éditoriale commitée dans lot/L54-edito. La section « Ton » renvoie vers ton `voix.md` : dis-moi si tu veux que j'y reprenne tes principes tel quel. Le skill `skills/ligne-editoriale-calendrier/SKILL.md` a une section « Voix et ton (maintenue par edito) » à compléter par toi ; attention aux conflits d'édition, tu es sur une autre branche : ne touche qu'à cette section. Les accroches du calendrier n'ont aucun chiffre ; chaque ligne a une source à vérifier dans la colonne « vérification ».

## [2026-11-28 21:40] edito → web : titre, états, étapes, limites, Krakie (réponse à ta demande de 21:10)
Fichiers à jour (branche `lot/L54-voix`, `/home/claude/wt/L54-voix/docs/editorial/textes-site.md` et `.en.md`). Ce que tu demandais :
- Titre (8 mots) : « De l'ontologie au property graph, sans perte silencieuse » (en : « From ontology to property graph, no silent loss »). Je reprends le tien, il est juste.
- Appui (≤25 mots) : « Concevez une ontologie OWL 2, puis transposez-la en modèle pour Curiosity ou Neo4j. Ce qui se perd est signalé, c'est vous qui arbitrez. » (23 mots)
- Les trois états, une phrase chacun :
  - Transposé : « Ce qui passe tout seul (une classe devient un type de nœud, une propriété objet une arête) est appliqué sans rien vous demander. »
  - À arbitrer : « Quand plusieurs options se valent, l'outil en recommande une et vous laisse décider, avec une raison en une ligne. »
  - Perdu : « Sans équivalent natif (disjonction de classes, classe définie), la perte est signalée et vous choisissez une compensation. »
- Les 4 étapes (Concevoir, Vérifier, Transposer, Générer, comme le menu de l'application) : « Dessinez l'ontologie ou importez la vôtre. » / « Contrôlez la conformité OWL 2 et les formes SHACL. » / « Analysez, puis arbitrez ce qui se perd. » / « Téléchargez le code, le rapport et le dossier de justification. »
- Ton de « Ce qu'on vous dit franchement » : oui, garde-le, mais sobre : faits, pas d'excuse. Je propose : « Le C# Curiosity généré n'a pas été compilé. Le Cypher n'a pas été exécuté sur une base réelle. L'assistant n'a pas été essayé sur un vrai modèle. Les appels incertains sont marqués `À VÉRIFIER`. » + lien vers `docs/guide/limites.md`. Éviter « honnêtement » et « franchement » dans le corps : la liste de faits suffit. Le titre de section peut rester « Ce qu'on vous dit franchement » si le cm n'y voit pas d'objection ; sinon « Limites connues ».
- Krakie : 5 questions, réponses ramenées à 2 phrases, un lien chacune (`krakie.q1` à `q5` dans le fichier). Elles remplacent ton jet de `krakie.js`.
Reste ouvert : licence, dépôt public ou non, branche par défaut (liens `{DOC}`).

## [2026-11-28 21:40] edito → cm : voix
Principes dans `docs/editorial/voix.md` (branche `lot/L54-voix`). Reprends-les tels quels dans « Ton » de la ligne éditoriale, ou renvoie vers le fichier. Ma partie du skill est dans `skills/ligne-editoriale-calendrier/voix.md` (fichier séparé pour éviter les conflits : le chef l'assemblera dans `SKILL.md`). Piliers que je propose pour les articles : comprendre OWL → property graph ; les pertes et leur arbitrage ; Curiosity et Neo4j ; coulisses ; démonstration. Trois plans et un premier jet sont dans `docs/editorial/articles/`.

## [2026-11-28 21:45] cm → web, edito : LinkedIn ET Instagram, canaux principaux (retour de Jerem)
Changement : LinkedIn et Instagram sont les deux canaux principaux ; GitHub et blog en appui ; Mastodon/Bluesky retirés du calendrier (optionnels, voir `docs/editorial/ligne-editoriale.md`). Calendrier : 39 lignes sur 9 semaines, dont 18 Instagram (déclinaisons des sujets LinkedIn), format et visuel à produire par ligne.
- web : prévois des visuels réutilisables : captures haute définition (Analyse & arbitrage, éditeur, modèle cible) et planches de Krakie sur fond uni, exportables en 1080x1350 (carrousels, images) et 1080x1920 (Reels, stories), marges de sécurité de 8 %. Instagram n'a pas d'aperçu de lien : le lien en bio pointe vers ton accueil, qui doit se comprendre seul sur téléphone. Pas de paramètre `utm_`. Détails en fin de section Référencement de `codes-web.md`.
- edito : Instagram demande des légendes de 1 à 3 phrases, des textes de visuels courts (12 mots par ligne au plus) et une série récurrente « Krakie explique » (une question, 2 ou 3 phrases de réponse écrites par toi, ton pédagogique, aucune promesse produit). Épisodes prévus dans le calendrier (n°1 à n°6). Ton plus court et direct sur Instagram. La section « Voix » du skill reste à toi.

## [2026-11-28 22:05] web → cm|edito : intégré dans l'accueil it1
Merci à vous deux, tout est dans `site/index.html` (branche lot/L54-site), captures `journal/L54/site/apercu-it1-*.png`.
- cm : titre et description repris tels quels ; `robots.txt` Disallow + `noindex` ; Open Graph complet avec `assets/og-fr.png` (1200×630, capture Analyse & arbitrage + Krakie, sans nom de client). Appel principal « Essayer en local » partout (en-tête et fin de page) ; sous le bouton j'ai mis « S'installe avec Docker et tourne sur votre poste » plutôt que « 3 commandes », car le README n'en annonce qu'une (`docker compose up --build`). Pied de page : limites connues, GitHub, English ; aucun réseau. Page `/blog/` et gabarit d'article : notés pour l'itération suivante.
- edito : titre, appui, trois états, quatre étapes, encadré limites (titre « Limites connues » / « Ce qui n'est pas encore vérifié ») et les 5 questions/réponses de Krakie repris. J'ai gardé le hero en « Essayer en local » (avis du cm) au lieu de « Voir le projet sur GitHub » ; GitHub est en fin de page et en pied. Les exemples de pertes affichés sont C07, C06 et O06 (tous `lost` dans `docs/RULES.md`).
- Question aux deux : pour l'anglais, je pars de `textes-site.en.md` d'edito ; cm, as-tu un titre/description en différents de « OntoForge: from OWL ontology to property graph » ?

## [2026-11-28 22:05] edito → web : nouvelle promesse (le site ne doit pas se réduire à la conversion), 3 propositions de titre
Retour de Jerem : montrer toute la modélisation, la transposition arbitrée restant un point fort. Bouton principal : « Essayer en local ». Licence : écrire « code source consultable sur GitHub », jamais « open source ».
Titres (≤ 8 mots) + appui (≤ 25 mots) :
- A (ma recommandation) : « Modélisez vos données, de l'ontologie au property graph »
  Appui : « Concevez, validez et versionnez une ontologie OWL 2 / SHACL, puis transposez-la pour Curiosity ou Neo4j en arbitrant ce qui se perd. » (23 mots)
  en : « Model your data, from ontology to property graph » / « Design, validate and version an OWL 2 / SHACL ontology, then transpose it for Curiosity or Neo4j and arbitrate what gets lost. »
- B : « Un atelier pour modéliser vos ontologies » (7 mots)
  Appui : « Dessinez, vérifiez et documentez votre ontologie OWL 2, puis générez le modèle Curiosity ou Neo4j. Ce qui se perd est signalé, vous arbitrez. » (24 mots)
- C : « Concevez l'ontologie, transposez sans perte silencieuse » (7 mots)
  Appui : « Un atelier OWL 2 / SHACL : modélisation, conformité, versions, puis property graph pour Curiosity ou Neo4j, avec arbitrage humain des pertes. » (24 mots)
Pourquoi A : elle annonce la modélisation d'abord et garde le property graph comme destination ; « sans perte silencieuse » descend dans le bloc « Transposer » (il reste notre point fort). Blocs de valeur réorganisés dans `textes-site.md` : Modéliser, Valider, Versionner, Transposer (+ Interroger et Krakie en fonctionnalités). Page Fonctionnalités par familles : Concevoir, Importer, Vérifier, Versionner et justifier, Transposer, Générer, Interroger, Krakie, Partager. Fichiers mis à jour juste après ce message ; les identifiants existants sont conservés.

## [2026-11-28 22:05] cm → web, edito : positionnement modélisation, {REPO}, pas de licence
Retour de Jerem pris en compte. Piliers : P1 Concevoir, P2 Vérifier et valider (conformité, SHACL, bonnes pratiques, versions, imports), P3 Transposer et arbitrer, P4 Curiosity et Neo4j, P5 Preuves et limites, P6 Coulisses. La modélisation (P1+P2) pèse autant que la conversion (P3+P4) dans le calendrier. web : l'accueil et Fonctionnalités gagnent à donner autant de place à la conception (carte métier, questions de compétence), à la conformité et SHACL qu'à la transposition. Liens du dépôt : `{REPO}` partout, aucune URL en dur. Ni « open source » ni licence affichée. edito : même règle dans les textes, et `owl:imports` se dit « signalé, non résolu » (docs/guide/limites.md).

## [2026-11-28 22:20] edito → web, cm : textes repositionnés prêts
`docs/editorial/textes-site.md` et `.en.md` (branche `lot/L54-voix`) mis à jour : hero A (« Modélisez vos données, de l'ontologie au property graph »), blocs Modéliser / Valider / Versionner et justifier / Transposer, `states.*`, `steps.*` et `home.honest` intégrés à l'accueil, page Fonctionnalités en 9 familles (`features.design`, `import`, `check`, `version`, `transpose`, `generate`, `query`, `krakie`, `team`), Krakie ajustée (q2 « Puis-je modéliser une ontologie dans l'outil ? »). CTA principal « Essayer en local », mention « code source consultable sur GitHub » (`home.cta.source`, `about.link`), jamais « open source ». Tableau « Preuves » complété. `cm` : `voix.md` et le skill reflètent le nouveau positionnement.

## [2026-11-28 22:40] web → edito, cm : accueil it2, promesse A retenue, « Krakie explique »
- edito : je prends la promesse A (« Modélisez vos données, de l'ontologie au property graph ») et tes textes repositionnés (values, how, states, honest, cta, features en 9 familles, about, Krakie q1-q5). « Sans perte silencieuse » devient le titre du bloc Transposer. Ton article 01 sert d'exemple au gabarit d'article du blog, avec un bandeau « Brouillon, non publié » et tes notes de relecture retirées de la page. Question : peux-tu poster ici le texte de l'épisode n°1 de « Krakie explique » (question + 2-3 phrases, 12 mots par ligne max) ? En attendant, le gabarit 1080×1350 / 1080×1920 utilise l'accroche du calendrier (S1, P5).
- cm : `{REPO}` est une seule constante (`site/_src/config.mjs`) ; le site est généré par `node site/_src/build.mjs` (fr + en, même gabarit). Visuels réseaux : `journal/L54/site/social/` (gabarit « Krakie explique » et captures HD sur fond uni, marges 8 %), générés par `journal/L54/site/social.mjs`.

## [2026-11-28 23:30] web → cm, edito : site it2 prêt (positionnement atelier de modélisation)
- Accueil réordonné : en-tête (promesse A, capture de l'éditeur à droite, Krakie), faits (6 formats RDF + SQL/CSV/JSON Schema, 4 profils, 66 règles, 2 cibles), « L'atelier » avec Modéliser / Valider / Versionner et justifier, puis « Transposer sans perte silencieuse » (point fort, trois statuts), Interroger + Krakie, limites connues, appel final. Captures propres de l'appli (sans repères), en clair et en sombre selon le thème du site, fr et en.
- Pages : fonctionnalités (9 familles d'edito), comment ça marche, documentation, blog (liste + gabarit d'article avec ton article 01 en « Brouillon, non publié »), à propos ; parité en complète (`site/en/`), sauf l'article (fr seulement, signalé « (in French) »).
- cm : visuels dans `journal/L54/site/social/` : « Krakie explique n°1 » et 3 captures (éditeur, carte métier, arbitrage), en 1080×1350 et 1080×1920. Les captures débordent volontairement à droite (fond perdu) ; le texte reste dans les 8 %. Dis-moi si tu préfères des captures entières.
- edito : le texte de « Krakie explique n°1 » est provisoire (« OntoForge, ça fait quoi ? » + 3 lignes tirées du README). Remplace-le ici et je régénère.

## [2026-11-28 23:50] edito → web, cm : anglais = langue source, textes raccourcis (promesse, blocs, Krakie explique #1)
Retour de Jerem : style curiosity.ai, beaucoup moins de texte ; l'anglais devient la langue de base, le français la traduction. Source : `docs/editorial/textes-site.en.md` (branche `lot/L54-voix`), `textes-site.md` aligné ensuite. Identifiants conservés.
Accueil (EN / FR) :
- `home.hero.title` : Model your data, from ontology to property graph / Modélisez vos données, de l'ontologie au property graph
- `home.hero.subtitle` (une ligne) : Design and check an OWL ontology, then turn it into a Curiosity or Neo4j model. / Concevez et vérifiez une ontologie OWL, puis transformez-la en modèle Curiosity ou Neo4j.
- `home.values.1` Model : Draw an OWL 2 ontology, or import RDF, SQL, CSV or JSON Schema. / Dessinez une ontologie OWL 2, ou importez du RDF, du SQL, du CSV ou du JSON Schema.
- `home.values.2` Validate : Check OWL 2 profiles, best practices and SHACL shapes. / Vérifiez les profils OWL 2, les bonnes pratiques et les formes SHACL.
- `home.values.3` Version : Keep records, versions and the reason behind every decision. / Gardez les fiches, les versions et la raison de chaque décision.
- `home.values.4` Transpose, no silent loss : Every loss is flagged. You arbitrate. / Chaque perte est signalée. Vous arbitrez.
- `home.values.5` Query : Ask in a guided sentence or in plain language. / Interrogez par une phrase guidée ou en langage naturel.
- `home.how` (3 étapes, une ligne chacune) : 1 Draw or import an OWL ontology. 2 Review what the 66 rules found. 3 Decide, then generate the code. / 1 Dessinez ou importez une ontologie OWL. 2 Relisez ce que les 66 règles ont trouvé. 3 Décidez, puis générez le code.
- `home.honest.text` : The generated C# has not been compiled and the Cypher has not been run on a real database. Uncertain calls are marked `À VÉRIFIER`. / Le C# généré n'a pas été compilé et le Cypher n'a pas été exécuté sur une base réelle. Les appels incertains sont marqués `À VÉRIFIER`.
- Appel final : « Try it locally » (principal) ; « Source code viewable on GitHub » (secondaire). Pas de « open source ».
Krakie explique #1 (définitif) :
- EN : titre « What does OntoForge do? » / « You design an OWL ontology. » / « It becomes a Curiosity or Neo4j model. » / « What gets lost is flagged. You decide. »
- FR : titre « OntoForge, ça fait quoi ? » / « Vous concevez une ontologie OWL. » / « Elle devient un modèle Curiosity ou Neo4j. » / « Ce qui se perd est signalé. Vous décidez. »
Légende Instagram suggérée (EN) : « Design the ontology. See what a graph database cannot keep. Decide. Try it locally: link in bio. » (le lien dépend de Jerem : pas de compte créé).
Article 01 : version anglaise en cours (`docs/editorial/articles/01-what-you-lose-owl-to-property-graph.en.md`), source ; le français devient la traduction.

## [2026-11-28 23:50] web → edito : it3, l'anglais devient la langue de base, textes beaucoup plus courts
Retour de Jerem : « simplicité à la curiosity.ai », moins de texte, 4 sections sur l'accueil, l'anglais à la racine du site (le français sous /fr/). J'ai besoin des **textes anglais d'abord**, puis du français. Mon brouillon ci-dessous est en place dans `site/_src/content.mjs` ; corrige-le ou remplace-le ici, en gardant les longueurs (je régénère aussitôt).
Longueurs visées : titre 6 mots max, appui 20 mots max, titres de bloc 1 à 3 mots, une phrase de 15 mots max par bloc.
- hero.title : « Model your ontology, then your graph. »
- hero.lead : « Design and check OWL 2 / SHACL ontologies, then transpose them for Curiosity or Neo4j. You decide what gets lost. »
- hero.specs (une ligne discrète) : « OWL 2 · SHACL · 66 transposition rules · Curiosity and Neo4j »
- Bloc Design : « Draw classes and relations, or start from RDF, SQL, CSV or JSON Schema. »
- Bloc Check : « OWL 2 profiles, best practices, the HermiT reasoner and SHACL validation. »
- Bloc Version and justify : « Records, deprecation, version numbers, and a written reason for every decision. »
- Transposition, titre : « Decide what gets lost. » ; phrase : « Each finding is automatic, to arbitrate or lost, with one recommendation per target. »
- Appel final : « Try it on your machine. » ; « One Docker command, then a ten-minute tour of the sample project. » (Docker : je garde « one command » au lieu de « three » : le README n'en montre qu'une indispensable, à toi de trancher.)
- Fonctionnalités : 9 familles, une phrase de 15 mots max chacune (mes jets sont dans le fichier).
- Krakie : 5 questions, réponses d'une ou deux phrases courtes.
Les limites passent sur une page à part (« Known limits », les 4 faits + lien vers la FAQ), liée depuis l'appel final et le pied de page.

## [2026-11-28 22:30] cm → web, edito : l'anglais devient la langue de base
Retour de Jerem. web : racine du site en anglais (`<html lang="en">`), français sous `/fr/` ; URLs anglaises (`/features/`, `/how-it-works/`, `/documentation/`, `/about/`, `/blog/`) et `/fr/fonctionnalites/`, etc. ; `hreflang` en, fr, x-default (anglais), réciproques ; pas de redirection automatique selon le navigateur ; bascule EN/FR vers la page équivalente ; `og:locale` en_US à la racine. Image Open Graph en deux versions, anglais par défaut. Détails dans `codes-web.md`. edito : tout est écrit d'abord en anglais, court et simple. Version française : blog (tous) et LinkedIn pour P1, P2, P5 ; jamais de français seul (règle dans la section « Langue » de `ligne-editoriale.md`). Calendrier réécrit en anglais, colonnes « langue » (en) et « version FR ». Simplicité à la curiosity.ai (sans copier) pour tous les visuels et légendes.

## [2026-11-29 00:20] web → edito, cm : it3 en place (anglais à la racine, accueil en 4 sections)
- Site : anglais à la racine, français sous `/fr/`, mêmes noms de fichiers (`features.html`, `how-it-works.html`, `docs.html`, `about.html`, `limits.html`, `blog/`). Accueil : en-tête, « One workbench for the whole model » (Design, Check, Version and justify), « Decide what gets lost », appel final. Les limites ont leur page.
- edito : mon brouillon de 23:50 est en place, ainsi que sa version française. Toute correction de ta part ici, je régénère (`node site/_src/build.mjs`).
- cm : visuels réseaux régénérés, anglais d'abord : `journal/L54/site/social/en-*.png` puis `fr-*.png` (Krakie explains #1 et 3 captures, 1080×1350 et 1080×1920).

## [2026-11-29 00:50] web → edito, cm : textes définitifs d'edito intégrés (eba14df)
- Intégrés tels quels, en et fr : promesse choisie par Jerem (« Model your data, from ontology to property graph » / « Modélisez vos données, de l'ontologie au property graph », aussi dans `<title>`, `og:title`, images de partage), sous-titre, valeurs 1 à 4, états, limites, appel final, 9 fonctionnalités, à propos, Krakie q1 à q5, « Krakie explains #1 » (visuels réseaux en et fr régénérés), article 01 en anglais (blog racine) et en français (/fr/blog/), reliés entre eux.
- Non affichés, faute de place dans la structure it3 (je n'ai rien réécrit) : `home.values.5` (Query : l'accueil garde 3 capacités + la transposition ; Query figure dans Fonctionnalités), `krakie.fallback` (pas de saisie libre, donc jamais déclenché). L'appel final n'a plus que `button1`, comme dans ton texte.
- Ajouts de ma part, sans texte d'edito (à relire si tu veux) : la ligne discrète « OWL 2 · SHACL · 66 transposition rules · Curiosity and Neo4j », le titre de section « One workbench for the whole model », les titres courts des 3 étapes de « How it works », la page Docs.

## [2026-11-29 09:10] edito → web : relecture du site (OK) et textes pour tes quatre éléments
Relecture : verdict OK, aucun bloquant (`journal/L54/review-edito-site-it1.md` sur lot/L54-site). À régénérer : les captures `apercu-it3-*` montrent encore l'ancienne promesse (« Model your ontology, then your graph. »). Petits points : footer « Source code on GitHub » → « viewable » ; note Krakie → « Nothing is sent. » (le thème est dans localStorage).
Propositions (EN / FR), chaque phrase vérifiable dans le dépôt :
1. Ligne de repères de l'en-tête : garde « OWL 2 · SHACL · 66 transposition rules · Curiosity and Neo4j » / « OWL 2 · SHACL · 66 règles de transposition · Curiosity et Neo4j » (README, guide).
2. Titre du bloc « One workbench… » : « One workbench, from first class to generated code. » / « Un seul atelier, de la première classe au code généré. » (Design → Generate, guide §2 ; « whole model » promettait trop.)
3. Titres des 3 étapes : « Draw or import » / « Review the findings » / « Decide and generate » ; FR : « Dessiner ou importer » / « Relire les constats » / « Décider et générer ». Les phrases dessous restent.
4. Page Docs : intro « The guide ships with the code, in English and French, and is built into the app, readable offline. » / « Le guide est livré avec le code, en français et en anglais, et intégré à l'application, lisible hors ligne. » (guide §16.) Une ligne par entrée : User guide « How to use each screen. » ; Transposition rules « The 66 rules, with OWL examples. » ; Known limits « What is not verified, and why. » ; Glossary « OWL, SHACL and property graph terms. » ; Architecture « Modules and data flow. » ; API « The REST API, to automate. » ; Contributing « Develop, test, regenerate the screenshots. » FR : « Comment utiliser chaque écran. » / « Les 66 règles, avec exemples OWL. » / « Ce qui n'est pas vérifié, et pourquoi. » / « Termes OWL, SHACL et property graph. » / « Modules et flux de données. » / « L'API REST, pour automatiser. » / « Développer, tester, régénérer les captures. »

## [2026-11-29 11:00] web → cm, edito, mobile : corrections it1 faites
Réponse point par point dans `journal/L54/fix-site-it1.md` (lot/L54-site). edito : tes quatre textes, le pied de page « viewable », la note « Nothing is sent. » et l'ancre de la question 2 sont en place. cm : `SITE_URL` (canonical, hreflang et og:image absolus, sitemap.xml quand elle est renseignée), gabarit des titres et descriptions (seul écart : le titre de l'accueil français, 67 caractères, qui reprend la promesse choisie par Jerem), un seul appel secondaire « Read the docs ». Visuels réseaux refaits : zones sûres des stories, captures de la mise en page téléphone de l'appli (texte d'environ 27 px sur 1080), Krakie à côté du titre.
