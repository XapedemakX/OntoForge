---
name: ligne-editoriale-calendrier
description: Préparer, sans rien publier, la ligne éditoriale et le calendrier de publication d'un projet technique (publics, piliers, canaux dont LinkedIn et Instagram, rythme, règles, indicateurs, calendrier Markdown et CSV) et les codes du web d'un site vitrine B2B. À utiliser pour planifier LinkedIn, Instagram, GitHub, blog et, en option, Mastodon/Bluesky, ou conseiller un webmaster sur promesse, preuve, appel à l'action, référencement et accessibilité. La partie voix et ton est maintenue par l'éditorialiste dans la section « Voix » ci-dessous.
---
# Ligne éditoriale et calendrier (partie community manager)

Partie « canaux et calendrier » maintenue par `cm`. La partie « voix et ton » est maintenue par `edito`, plus bas.

## Méthode en 8 étapes
1. **Lire ce que fait vraiment le produit** : README, guide utilisateur, page des limites. Tout contenu cite un fait du dépôt ; ce qui n'existe pas est dit comme tel.
2. **Codes du web d'abord** si un site existe ou se prépare (`docs/editorial/codes-web.md` sert de modèle) : promesse en une phrase en `h1`, preuve (capture réelle, extrait de sortie), un seul appel à l'action répété, 5 entrées de navigation au plus, pied de page sobre, référencement de base (title 50-60 car., description 120-155, canonical, hreflang, Open Graph avec image locale, URLs lisibles, sitemap, robots), WCAG 2.2 AA, mobile 400 et 1440 px. Terminer par une liste de contrôle de recette.
3. **Choisir deux canaux principaux** selon la demande (ici LinkedIn et Instagram), les autres en appui ou optionnels ; si le calendrier devient trop chargé, retirer d'abord les canaux optionnels, puis les Reels et stories.
   - **Codes d'Instagram** pour un produit B2B technique : carrousels pédagogiques et images en 1080x1350, Reels et stories en 1080x1920, texte de 40 px au moins et 12 mots par ligne au plus, zone centrale pour l'essentiel, légende de 1 à 3 phrases, 3 hashtags au plus, « lien en bio » (liens non cliquables en légende, pas de service tiers de lien en bio), sous-titres sur les Reels, texte alternatif sur les images, pas de logo tiers. Décliner les sujets LinkedIn en visuel plutôt que de les dupliquer. Une mascotte donne une série récurrente reconnaissable (ici « Krakie explique », gabarit fixe, une question par épisode).
4. **Ligne éditoriale** : publics (ce qu'ils cherchent, ce qui les convainc, canal principal), promesse, 5 à 6 piliers avec une part visée. Ne pas réduire l'outil à sa fonction la plus spectaculaire : ici la modélisation (concevoir, vérifier et valider) pèse au moins autant que la conversion ; compter les lignes par pilier dans le CSV avant de livrer, ton (renvoi vers la voix), formats par canal, fréquence réaliste, règles, indicateurs simples relevés à la main.
5. **Règles non négociables** : aucun nom de client, aucun chiffre non vérifié (le chiffre vient du dépôt, revérifié à la rédaction), aucune promesse non tenue (relire la page des limites), rien d'exploitable, aucune licence affirmée (jamais « open source » sans décision écrite), aucune URL de dépôt en dur (variable `{REPO}`), pas de citation inventée, pas de dénigrement, rien publié par un agent.
6. **Langue** : fixer une langue de base (ici l'anglais, racine du site, publications, accroches) et une règle simple pour les déclinaisons (ici : version française pour le blog et pour les publications LinkedIn des piliers de conception, de validation et de preuves, jamais de français seul). Le calendrier porte une colonne « langue » et une colonne « version FR ». Site : racine dans la langue de base, `/fr/`, `hreflang` réciproques et `x-default`. Simplicité : visuels épurés, légendes courtes, une idée par visuel (esprit curiosity.ai, sans copier).
7. **Calendrier** : au moins 8 semaines, à partir d'un lundi. Colonnes : date, jour, semaine, canal, format (avec les dimensions pour Instagram), pilier, sujet, accroche, visuel à produire, appel à l'action (« lien en bio » sur Instagram), langue, version FR, vérification, statut (« à rédiger »). Un seul fichier source (CSV) et une vue Markdown regroupée par semaine, générés par un script, pour qu'ils ne divergent pas. Alléger les semaines de fêtes. Décliner un sujet entre canaux au lieu de le copier.
8. **Contrôler** : dates ouvrées, jours cohérents, 8 semaines couvertes, aucun nom de client (recherche), aucun chiffre dans les accroches, chaque ligne a une source de vérification, rythme tenable (environ 4 publications par semaine pour une petite équipe).

## Pièges
- Rédiger des accroches avec des chiffres ou des superlatifs : les garder pour la rédaction, avec source.
- Un calendrier trop dense : mieux vaut sauter une date que publier sans exemple réel.
- Deux fichiers qui divergent (Markdown et CSV) : toujours générer l'un depuis l'autre.
- Publier ou programmer : interdit tant que la personne responsable n'a pas validé ; les statuts vont de « à rédiger » à « publié » et seul l'humain passe à « publié ».
- Inviter à un réseau social non existant dans le pied de page du site.

## Voix et ton (maintenue par `edito`)
### Langue (28/11)
L'anglais est la langue source du site, des articles, des posts et des visuels « Krakie explique » ; le français est la traduction. On écrit l'anglais d'abord, puis on traduit en reformulant. Style : très peu de texte, titres courts, une phrase par capacité, 12 mots au plus par ligne de visuel. Voir `docs/editorial/voix.md` (règles en anglais, équivalents français).

### Quand l'appliquer
Avant d'écrire ou de relire un texte public d'OntoForge : site, article, publication de réseau, titre de calendrier, accroche.

### Règles de voix
1. Vérifiable : chaque affirmation produit renvoie à `README.md`, `docs/guide/` ou au code. Sinon on la retire.
2. Honnête : on dit ce qui n'est pas vérifié (C# Curiosity non compilé, Cypher non exécuté sur une base réelle, LLM réels non éprouvés) au même endroit que ce qui marche.
3. Pédagogique : un terme défini à sa première apparition, avec un exemple court (règle `C07`, extrait Turtle, fichier généré).
4. Ton : direct, neutre, phrases de 25 mots au plus, voix active, pas de superlatif, pas d'emoji, pas de tiret long, gras rare.
5. Pas de nom de client, de citation inventée, de comparaison avec un concurrent, de promesse future sans trace dans `docs/BACKLOG.md` ou `docs/PLAN.md`.
6. Ne pas écrire « open source » : aucune licence pour l'instant. Écrire « code source consultable sur GitHub ».
7. Positionnement : atelier de modélisation d'abord (concevoir, vérifier, versionner), transposition arbitrée vers Curiosity ou Neo4j comme point fort.

### Méthode en cinq étapes
1. Trouver la source dans le dépôt (fichier et section) avant d'écrire.
2. Écrire en anglais, puis en français en reformulant plutôt qu'en traduisant mot à mot.
3. Ajouter la limite pertinente et son lien (`docs/guide/limites.md`).
4. Passer l'humaniseur (`skills/humanizer`).
5. Vérifier que les faits, chiffres, noms de fichiers et commandes n'ont pas bougé.

### Pour le calendrier
- Chaque ligne d'accroche suit la voix : un fait précis, pas une promesse.
- Piliers conseillés (à valider avec `cm`) : comprendre OWL → property graph ; les pertes et leur arbitrage ; Curiosity et Neo4j ; coulisses du projet ; démonstration.
- Les articles de fond (plans et brouillons) sont dans `docs/editorial/articles/`.
