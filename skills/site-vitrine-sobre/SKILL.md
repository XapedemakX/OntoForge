---
name: site-vitrine-sobre
description: Concevoir et intégrer un site vitrine statique, sobre et épuré (beaucoup de blanc, typographie nette, captures du produit), bilingue, clair/sombre, accessible, sans traceur ni ressource tierce, avec une mascotte limitée à une bulle de questions fixes. État L54 it4.
---
# Site vitrine sobre (L54, itération 4 : corrections des revues)

## Quand l'utiliser
Présenter un outil en quelques pages statiques, sans framework, hébergeable n'importe où (ou ouvert en `file://`).

## Méthode
1. **Principes avant pixels** : regarder une référence de style, en tirer 5 à 7 principes abstraits (fond, typographie, couleurs, rythme des sections, visuels, appels à l'action), et noter ce qu'on fait autrement. Ne rien copier (logo, texte, image, nom, mise en page exacte). Exemple : `journal/L54/site/principes.md`.
2. **Accueil d'abord** : en-tête (titre ≤ 8 mots, appui ≤ 25 mots, 1 bouton plein + 1 lien, capture du produit), rangée de 4 faits vérifiables, principe, parcours en étapes (une capture par étape), limites connues, appel final, pied de page court.
3. **Chaque affirmation a une source dans le dépôt** ; pas de logos clients, de témoignages ni de chiffres de performance non prouvés. L'éditorialiste tient une table « Preuves ».
4. **Premiers visuels tôt** : script Playwright qui ouvre `site/index.html` en `file://`, capture desktop 1440 et mobile 400, clair et sombre, page pleine + écran + mascotte ouverte, et échoue s'il voit une erreur JS, une requête non `file:` ou un débordement horizontal (`journal/L54/site/capture.mjs`). Forcer `loading=eager` et attendre les images avant la capture pleine page.
5. **Échanges** : poser au community manager les questions web (structure, appel à l'action, Open Graph, référencement) et à l'éditorialiste les textes ; lire le fichier d'échanges avant de figer une page.

## Structure du code (générateur sans dépendance)
- `site/_src/config.mjs` : l'adresse du dépôt et des guides, **un seul endroit** à changer quand le dépôt déménage.
- `site/_src/content.mjs` : tous les textes fr et en, mêmes clés (parité garantie par construction), repris de `docs/editorial/textes-site(.en).md`.
- `site/_src/build.mjs` : gabarit commun, pages fr à la racine et en dans `en/`, article de blog depuis un Markdown d'edito (titres, listes, tableaux, blocs de code). Les HTML générés sont commités : `site/` s'ouvre sans build ni serveur.
- `site/_src/images.py` : captures brutes de l'appli → WebP (`assets/img/app/<langue>/<clair|sombre>/`). `RAW_DIR` choisit le dossier brut (L79 : `journal/L79/site/app-raw`, écran Requêtes et panneau OGS) ; un nom absent de `USED` est ignoré.
- Fonctionnalités : `features.groupShots` ([légende, capture, alt]) ajoute sous la grille une paire de captures avec `figcaption` (L79 : Interroger, Générer). Pour capturer un écran défilant de l'appli, faire défiler son conteneur, jamais le document (sinon le bandeau latéral se décale et laisse une bande vide).
- Données de la mascotte dans un `<script type="application/json">` de la page ; `krakie.js` ne contient aucun texte.

## Positionnement (leçon d'it1)
Présenter **tout l'atelier** avant la fonction phare : un site qui ne parle que de la fonction la plus originale réduit le produit. Ordre qui a marché : promesse large, faits, blocs « modéliser / valider / versionner », puis le point fort en section à part, puis limites et appel final.

## Simplicité (leçon d'it2 → it3)
- Accueil en **4 sections** : en-tête centré (titre ≤ 6 mots, appui ≤ 20 mots, deux actions, une ligne de repères discrète, un grand visuel produit dessous) ; capacités (une rangée par capacité : titre de 1 à 3 mots, une phrase ≤ 15 mots, grande capture) ; fonction phare (titre court, une phrase, trois pastilles, capture pleine largeur) ; appel final.
- Pas de chiffres en cartes, pas de listes à puces sur l'accueil ; les limites ont leur page, liée depuis l'appel final et le pied de page.
- Fonctionnalités : une grande capture puis une grille 3×3, une phrase par famille.
- La mascotte : un simple bouton rond, sans libellé visible.

## Langues
- Langue de base à la racine, l'autre sous `/fr/` (ou `/en/`) : `LANGS` dans `content.mjs`, le premier est la racine. Mêmes noms de fichiers dans les deux langues (le sélecteur pointe sur la page jumelle). `hreflang` + `x-default`, `og:locale`, image de partage par langue.
- Les textes de la langue de base pilotent ; l'autre suit.

## Captures du produit
- Jamais les captures annotées de la documentation (repères numérotés) : relancer l'appli (backend jetable en mode simulé, données temporaires, `vite preview` sur un port libre) et capturer un exemple fourni, en clair **et** en sombre, dans chaque langue (`journal/L54/site/app-captures.mjs`, variable `LANG_UI`).
- Paire clair/sombre dans la page (`.only-light` / `.only-dark`), le thème du site choisit ; `loading="lazy"` évite de charger l'image cachée.
- Dans l'en-tête sur ordinateur, la capture remplit la colonne de droite (léger débord) et la mascotte la chevauche.

## Visuels réseaux
`journal/L54/site/social.mjs` : 1080×1350 et 1080×1920, marges de sécurité 8 %, polices et images locales ; série « Krakie explique » paramétrée (texte de l'éditorialiste).

## Publication : brouillon ou en ligne (variable SITE_URL)
- `SITE_URL` dans `site/_src/config.mjs` (ou la variable d'environnement du même nom) : vide = brouillon (chemins relatifs, `noindex`, `robots.txt` en `Disallow: /`, pas de `sitemap.xml`) ; renseignée = `canonical`, `og:url`, `hreflang` et `og:image` absolus, `sitemap.xml` avec les alternates, `robots.txt` ouvert avec `Sitemap:`. Les deux modes se testent : `SITE_URL=https://exemple node site/_src/build.mjs`, puis on reconstruit sans.
- Hébergement : ne publier que `site/` **sans `_src/`** (sources, chemins internes) ; `robots.txt` l'exclut aussi. Demander à l'hébergeur les en-têtes HTTP que la balise meta ne peut pas porter : `frame-ancestors`, HSTS, `X-Content-Type-Options`.
- CSP en meta sur chaque page : `default-src 'none'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'` (aucun style ni script en ligne ; le JSON de la mascotte n'est pas exécuté). Liens externes avec `rel="noopener noreferrer"`.

## Mettre en ligne sur un hébergement mutualisé (sous-dossier)
- Le site peut vivre dans un sous-dossier (`https://www.ajlx.fr/ontoforge/`) : tous les liens sont relatifs, et `SITE_URL` porte le chemin (canonical, hreflang, og:image, sitemap le suivent).
- Dossier prêt à déposer, sans `_src/` : `SITE_URL=<adresse> node site/_src/build.mjs --out site-dist`. C'est un brouillon par défaut (`noindex`, `X-Robots-Tag`, `Disallow`) ; l'option explicite `--index` ouvre l'indexation, sur décision du propriétaire seulement. Le dossier `site-dist/` est ignoré par git.
- `.htaccess` généré pour Apache mutualisé : `nosniff`, `Referrer-Policy`, `frame-ancestors` par l'en-tête CSP, `X-Frame-Options`, cache des images et polices, types MIME woff2 et webp, `ErrorDocument 404` vers une page 404 aux liens absolus sous le chemin de base, `_src` refusé, HSTS commenté avec l'explication (il vaut pour tout l'hôte). Chaque bloc est dans `<IfModule>`.
- Sous un sous-dossier, `robots.txt` n'est pas lu par les moteurs (seul celui de la racine de l'hôte compte) : le brouillon repose sur `noindex` et `X-Robots-Tag`.
- Recette sur le dossier produit : `SERVE_DIR=site-dist node journal/L54/site/capture.mjs` le sert sous `/ontoforge/` sur un port libre. Elle vérifie que les requêtes restent sur la même origine, que toute réponse est < 400, que la page 404 répond et que `_src` est refusé.
- Script de dépôt lancé par le propriétaire (`tools/site/deposer-site.ps1`, `.sh`) : construit, contrôle le contenu, archive une version datée, demande confirmation, dépose, puis vérifie en HTTPS. **Aucun identifiant chez les agents** : SFTP avec OpenSSH (le mot de passe est demandé par `sftp`, avec `-oBatchMode=no` avant `-b`), ou FTPS avec curl (`--ssl-reqd`, mot de passe lu sans écho et passé par `curl --config -` sur l'entrée standard, jamais en argument ni sur disque). FTP en clair refusé sans option explicite. Retour arrière par `-FromArchive`. Test de garde : `bash tools/site/test_deposer.sh` (faux `curl` et `sftp` qui enregistrent leurs arguments).

## Captures lisibles sur téléphone
- Jamais une capture de bureau de 1440 px réduite à 350 px : sous 600 px, `<picture><source media="(max-width: 600px)">` sert une capture de **la mise en page téléphone de l'appli** (400 px CSS, rendue à 2,26x), recadrée sur le haut utile. Une `<picture>` par thème ; toutes en `loading="lazy"` pour que le thème caché ne soit jamais téléchargé (vérifier les requêtes : seules les images du thème et de la taille actifs doivent partir).
- Liste de contrôle : aucune image non référencée dans `assets/` ; pas de variante sombre chargée en clair.

## Visuels réseaux : zones sûres et lisibilité
- Stories 1080×1920 : tout texte et le logo entre y=270 et y=1580 (l'interface couvre environ 250 px en haut et 340 px en bas). Fil 1080×1350 : marges de 8 %. Marges latérales 88 px des deux côtés.
- Capture dans un visuel : un recadrage de la mise en page téléphone de l'appli à l'échelle 1, pour que le texte de l'appli fasse au moins 24 px sur 1080 ; jamais de texte coupé au bord ; la mascotte à côté du titre, jamais sur la capture.

## Fonction en cours de développement (L54b, atelier métier)
- Ne jamais la présenter comme disponible : badge « In development / En cours de développement », visuels tirés des maquettes avec la légende « Preview: mock-up, not the final screen » sous le cadre, phrase au présent sur ce que l'atelier fera, sans date.
- Sur l'accueil : une rangée de plus dans le bloc des capacités, pas une nouvelle section. Dans Fonctionnalités : un bloc à part, sous la grille.
- `site/_src/previews.py` tire les aperçus des captures de maquettes (avec un recadrage pour téléphone) ; `shot(..., { preview })` les sert depuis `assets/img/preview/`. À la livraison : capturer l'appli, retirer `preview`, le badge et la légende.

## Ergonomie
- Cibles tactiles d'au moins 44 px (boutons d'en-tête, liens du pied de page en `inline-block` avec marge interne), textes d'au moins 14 px.
- En-tête : menu à bouton dès 900 px ; vérifier le français (libellés les plus longs) à 768, 820, 900, 960 et 1024 px (`capture.mjs` le contrôle).
- Zone `aria-live` de la mascotte rendue vide dès le départ, pas créée cachée.
- La recette reconstruit le site et échoue si les pages commitées ne correspondent plus aux sources.

## Technique
- `assets/theme.js` chargé dans `<head>` (sans `defer`) pour appliquer le thème avant le premier rendu ; seul le choix du thème est gardé en `localStorage`.
- Polices embarquées en woff2 (licence OFL jointe) ; jamais de CDN.
- Pas de `style=""` en ligne (prépare une CSP stricte).
- Mascotte : bouton `aria-expanded`, panneau `role="region"`, réponses `aria-live="polite"`, Échap ferme et rend le focus, l'apparition de la réponse la fait défiler dans la vue (mobile). Pixel art : `image-rendering: pixelated`.
- Typographie française : espace insécable avant `? : ; »` et après `«`, et dans les expressions à garder sur une ligne.
- Tant que rien n'est publié : `robots.txt` `Disallow: /` et `meta robots noindex`.
- Image Open Graph 1200×630 composée localement par Playwright (`journal/L54/site/og.mjs`) ; `og:image` devra devenir une URL absolue à la mise en ligne.

## Pièges rencontrés
- `page.setContent` part de `about:blank` : les images `file://` ne se chargent pas. Écrire le HTML dans un fichier temporaire et `goto`.
- Les captures du guide portent des repères numérotés : refusées par Jerem en it1, remplacées par des captures propres.
- Captures pleine page : les images `lazy` restent blanches ; forcer `loading=eager`, faire défiler la page, puis `img.decode()` avant la capture.
- Liens vers les guides sur GitHub : pas d'ancre `{#id}` (GitHub ne les reprend pas), lien vers le fichier seulement.
