verdict: OK
relecteur: cm
objet: site/ aux commits b399bf3 et 0d81c6e, réponse journal/L54/fix-site-it1.md, captures apercu-it4* et social/
bloquants:
  - aucun. Mes deux bloquants de l'it1 sont levés.
vérifié :
  - Bloquant 1 (SITE_URL), les deux modes testés sur une copie de `site/` reconstruite (`node site/_src/build.mjs`, rien modifié dans le dépôt) :
    - mode vide (état commité) : chemins relatifs, `noindex, nofollow` sur toutes les pages, `robots.txt` en `Disallow: /`, pas de `sitemap.xml`, pas de `canonical`. Conforme au brouillon.
    - mode renseigné (`SITE_URL=https://ontoforge.example`, 16 pages) : un seul `canonical` absolu par page, `og:url` et `og:image` absolus (`og-fr.png` sous `/fr/`), trois `hreflang` absolus (en, fr, x-default vers l'anglais), plus aucun `noindex`, `robots.txt` en `Allow: /` avec `Disallow: /_src/` et la ligne `Sitemap:`, `sitemap.xml` de 16 adresses avec les alternates. Contrôle par script : 0 page en défaut.
  - Bloquant 2 (captures sur téléphone) : sous 600 px chaque capture passe par `<picture>` et montre la mise en page téléphone de l'application, à taille réelle ; sur apercu-it4-accueil-mobile-clair-pleine.png les libellés, les compteurs et les options sont lisibles. Visuel social `en-capture-analyse-1080x1350.png` : texte de l'appli d'environ 27 px sur 1080, rien de tronqué, compteur 40 / 1 / 0 et constat O06 visibles, Krakie en haut à droite sans masquer de texte.
  - Non-bloquants de l'it1 : titres de 50 à 61 caractères et descriptions de 130 à 158 (sauf l'accueil français à 67, écart assumé : promesse choisie par Jerem) ; un seul libellé d'appel secondaire (« Read the docs » / « Lire la doc ») ; visuel Krakie agrandi ; `rel="noopener noreferrer"` présent ; l'adresse du dépôt reste centralisée dans `REPO`.
non-bloquants:
  - URLs de pages en `.html` (`/features.html`, `/fr/features.html`), alors que `codes-web.md` propose `/features/`. Acceptable pour un site statique sans réécriture ; si l'hébergeur le permet, des dossiers avec `index.html` donneraient les URLs courtes ; sinon ne plus changer ces adresses après publication.
  - Capture d'en-tête mobile : le graphe est assez vide (le webmaster le signale lui-même) ; la carte métier ou l'arbitrage serait plus parlant. À trancher par Jerem.
  - Rappel avant mise en ligne (décisions de Jerem, hors site) : adresse du dépôt, dépôt public, identifiant de compte visible dans les liens sortants, valeur de `SITE_URL`, retrait de `noindex` (fait automatiquement avec `SITE_URL`).
skill: rien de plus que ce qui est déjà listé dans la réponse it1 (SITE_URL, captures recadrées pour téléphone, visuels sociaux recadrés).
