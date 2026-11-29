# L54 : corrections du site après les revues it1 (webmaster)

Revues traitées : `review-edito-site-it1.md` (OK), `review-cm-site-it1.md` (KO), `review-devfront-site-it1.md` (OK), `review-secu-site-it1.md` (OK), `review-mobile-site-it1.md` (KO), et l'entrée d'edito du 29/11 à 09:10 dans `echanges-site.md`.
Recette : `node journal/L54/site/capture.mjs it4`. Résultat : 16 pages × (1440 et 400 px) × (clair et sombre), plus l'en-tête à 768, 820, 900, 960 et 1024 px en anglais et en français : `all OK`. Aucune erreur JavaScript (CSP comprise), aucune requête vers un tiers, aucun fichier manquant, aucun débordement, pages à jour de leurs sources.

## Bloquants

| # | Revue | Constat | Ce qui a été fait |
|---|---|---|---|
| 1 | cm | Pas de `canonical` ni de `sitemap.xml`, `hreflang` et `og:image` relatifs | Ajout de `SITE_URL` dans `site/_src/config.mjs` (la variable d'environnement du même nom la remplace). **Vide** (état actuel) : chemins relatifs, `noindex`, `robots.txt` en `Disallow: /`, pas de sitemap. **Renseignée** : `canonical`, `og:url`, `hreflang` (en, fr, x-default) et `og:image` absolus ; `sitemap.xml` avec les alternates `xhtml:link` ; `robots.txt` en `Allow: /`, avec `Disallow: /_src/` et `Sitemap:`. Les deux modes ont été vérifiés (`SITE_URL=https://ontoforge.example node site/_src/build.mjs`, puis reconstruction sans). Documenté dans le skill. |
| 2 | cm, mobile | Captures de 1440 px illisibles sur téléphone | Sous 600 px, chaque capture passe par `<picture><source media="(max-width: 600px)">` et montre **la mise en page téléphone de l'application** : 400 px CSS rendus à 2,26x, recadrés sur le haut utile, en 720×1115 WebP. Le texte de l'appli s'affiche donc à sa taille réelle. Captures refaites sur AutoMaint, en anglais et en français, en clair et en sombre (`app-captures.mjs` avec `MOBILE_ONLY=1 MOBILE_DSF=2.26`, puis `site/_src/images.py`). Le `alt` est conservé, `width` et `height` sont donnés par source. |
| 3 | mobile | En-tête français sur 2 ou 3 lignes entre 761 et 900 px | Menu à bouton dès 900 px, plus `white-space: nowrap` sur les liens. La recette mesure maintenant l'en-tête à 768, 820, 900, 960 et 1024 px, en anglais et en français (hauteur ≤ 70 px, aucun lien sur deux lignes). Capture : `journal/L54/site/apercu-it4-entete-fr-768-clair.png`. |
| 4 | mobile | Stories 1080×1920 : accroche et logo dans les zones masquées | Gabarit refait : en 1920, le texte et le logo restent entre y=270 et y=1580 ; en 1350, les marges sont de 8 %. Marges latérales de 88 px des deux côtés. |
| 5 | mobile, cm | Visuels avec capture : texte coupé à droite, texte de l'appli d'environ 11 px sur 1080, Krakie sur un bouton | La capture est un recadrage de la mise en page téléphone de l'appli à l'échelle 1 (904 px entre les marges de 88 px). Le texte de l'appli fait environ 27 px sur 1080 et rien n'est tronqué ; on voit le compteur 40 / 1 / 0 et le constat O06 avec ses options. Krakie est à côté du titre, plus jamais sur la capture. La mention « App screenshot » est retirée. |

## Non-bloquants

| Revue | Constat | Suite |
|---|---|---|
| edito | Captures `apercu-it3-*` dépassées | Remplacées par `apercu-it4-*`. |
| edito | Pied de page en « Source code on GitHub » | Fait : « Source code viewable on GitHub ». |
| edito | Note de Krakie trop large | Fait : « Answers written in advance. Nothing is sent. » / « Réponses écrites à l'avance. Rien n'est envoyé. » |
| edito | Lien de la question 2 sans ancre | Fait : lien vers la section de l'éditeur. L'ancre est calculée comme GitHub le fait (`ghSlug` dans `config.mjs`), car GitHub ignore les marqueurs `{#id}` du guide. |
| edito | Mes quatre textes | Repris : « One workbench, from first class to generated code. », les étapes « Draw or import / Review the findings / Decide and generate » et la page Docs (intro et une ligne par entrée), en anglais et en français. La ligne de repères est gardée, comme edito le propose. |
| cm | Longueurs des titres et descriptions | Gabarit « Sujet \| OntoForge » : titres de 50 à 60 caractères, descriptions de 120 à 155. L'article de blog a un titre court dédié et une description coupée à la fin d'une phrase. **Écart assumé** : le titre de l'accueil français fait 67 caractères, parce qu'il reprend la promesse choisie par Jerem. |
| cm | Plusieurs libellés pour l'appel secondaire | Un seul libellé : « Read the docs » / « Lire la doc » (en-tête, Fonctionnalités, Comment ça marche). |
| cm | Adresse du dépôt et liens sortants | L'adresse est dans `config.mjs` (`REPO`) ; une reconstruction suffit quand elle change. Liens sortants : uniquement `REPO`, `REPO/blob/main/README.en.md`, `REPO#démarrer-docker` et `REPO/blob/main/docs/guide/*.md` (fr) ou `*.en.md` (en). Il faut que le dépôt soit public avant la mise en ligne (question pour Jerem). |
| cm | Lien vers le dernier article depuis l'accueil | Pas fait : l'accueil reste en 4 sections, à la demande de Jerem. Le blog est dans la navigation. |
| cm | Visuel « Krakie explains » : tiers inférieur vide | Krakie et la bulle sont agrandies (bulle en 42 px). |
| devfront | 12 WebP non référencés | Retirés. Les fichiers `requetes`, `tableau`, `assistant` et `mobile-analyse` (16 au total, `assistant` compris) ne sont plus produits : `images.py` ne garde que les captures utilisées. |
| devfront | Capture sombre chargée en thème clair | Toutes les captures sont en `loading="lazy"` (`fetchpriority="high"` pour l'en-tête) dans une `<picture>` par thème. Vérifié en mesurant les requêtes : à 1440 px en clair, seules les 5 `clair/*.webp` partent ; à 400 px en sombre, seules les 5 `sombre/*-m.webp`. |
| devfront | `hreflang` relatifs | Absolus dès que `SITE_URL` est renseignée (bloquant 1). |
| devfront | Zone `aria-live` de Krakie créée cachée | Elle est rendue vide dès le départ (`aria-atomic="true"`), et `:empty` la rend invisible sans la retirer de l'arbre d'accessibilité. |
| devfront | Contrôle des pages générées | Fait : `capture.mjs` reconstruit le site et échoue si les pages commitées ne correspondent plus aux sources. |
| devfront | `README.en` sans ancre, `README.fr` avec | Volontaire : le README anglais est un fichier à part. À vérifier quand le dépôt sera public. |
| secu | CSP en meta | Fait, avec la politique proposée, sur toutes les pages. Aucune violation dans la recette (`file://`). `frame-ancestors`, HSTS et `nosniff` sont à demander à l'hébergeur (noté dans le skill). |
| secu | `rel="noopener noreferrer"` | Fait sur tous les liens `https:` (boutons, Docs, pied de page, appel final). Les liens vers les guides dans les réponses de Krakie sont créés par `krakie.js` sans `target`, donc sans risque `window.opener`. |
| secu | `_src/` exposé | Le skill indique de ne publier que `site/` sans `_src/`, et le `robots.txt` du mode publié l'exclut. |
| secu | `Disallow: /` et `noindex` | Les deux sont retirés ensemble en mode publié (`SITE_URL`), sur décision de Jerem. |
| secu | Nom du compte GitHub visible | Remonté au chef : à confirmer par Jerem avant mise en ligne. |
| mobile | Cibles tactiles de 40 à 43 px | Boutons d'en-tête et fermeture de Krakie à 44 px, questions de Krakie avec `min-height: 44px`. Liens du pied de page, des petits liens et du retour d'article en `inline-block` avec 12 px de marge interne. |
| mobile | Textes de 12,5 à 13,6 px | Passés à 14 px : étiquettes FR/EN, « × », note de Krakie, ligne de repères, badges. |
| mobile | Bulle de Krakie trop haute à 360 px | `max-height: calc(100dvh - 140px)`, avec un repli en `vh`. |
| mobile | Capture téléphone de l'appli inutilisée | Elle est maintenant servie partout sous 600 px (bloquant 2). |
| mobile | Menu qui ne se ferme pas au clic dehors | Fait : un clic hors du menu le ferme. |

## Points restants (hors du site)
- Recadrage du graphe : sur téléphone, la capture d'en-tête (éditeur) montre une partie du graphe assez vide. Je peux la remplacer par la carte métier ou l'arbitrage si Jerem préfère.
- Les captures brutes (`journal/L54/site/app-raw/`) ne sont pas commitées. Pour les régénérer : `app-captures.mjs`, puis `images.py` et `social.mjs`.
