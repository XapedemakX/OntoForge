# L54 : revue sécurité du site vitrine (it1)

verdict: OK
bloquants:
  - aucun

Vérifié le 29/11 sur lot/L54-site (HEAD d8ce554), par lecture et recette Playwright locale (file://), sans appel réseau externe.

Constats
- Requêtes tierces : aucune (recette : 16 pages x 4 contextes, zéro requête hors `file:`/`data:`). Aucun `fetch`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `iframe`, `form`, `input`, `textarea`, `@import`, `url(http` dans le JS, le CSS ni le HTML. Polices embarquées (OFL.txt présent).
- Traceurs et stockage : le seul accès `localStorage` est la clé `of-site-theme` (clair/sombre) dans `theme.js` et `site.js`. Pas de cookie, `sessionStorage`, `indexedDB`.
- Krakie : cinq questions fixes, réponses issues du JSON produit à la construction (`#kk-data`), aucune saisie libre, aucun envoi. `innerHTML` n'est alimenté que par ces chaînes déjà échappées par `build.mjs` (`esc`, `<` -> `<`).
- Secrets, clients, informations exploitables : recherche de motifs (clés, jetons, mots de passe, chemins `/home`, `/mnt`, `journal/`, `.claude`, noms de projets clients) dans `site/` (HTML, JS, CSS, articles) : rien. Les captures montrent l'exemple générique AutoMaint. Seule mention réseau : `http://localhost:8088`, port documenté du README (usage local). Aucune version de dépendance exposée.
- Images : WebP et PNG (dont `og-*.png`) sans EXIF ni métadonnées ; `og-fr.png` regardée : rien de sensible. Visuels réseaux (`journal/L54/site/social/`) : captures de l'exemple générique, sans donnée réelle.
- Indexation : `robots.txt` = `Disallow: /` et `<meta name="robots" content="noindex, nofollow">` sur chaque page ; `<meta name="referrer" content="no-referrer">`.
- Liens externes : uniquement vers `github.com/XapedemakX/ontoforge` (README et guides), sans `target="_blank"` donc sans risque `window.opener`.
- CSP en meta : possible (aucun style ni script en ligne exécutable ; le bloc `application/json` n'est pas exécuté).

non-bloquants:
  - [site/_src/build.mjs, layout] ajouter une CSP en meta : `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'">` (tester en file:// et sur l'hébergement ; `frame-ancestors` exige un en-tête HTTP, à demander à l'hébergeur avec HSTS et `X-Content-Type-Options`).
  - [site/_src/build.mjs, fonctions `btn`, pied de page, `small-links`] ajouter `rel="noopener noreferrer"` aux liens `https:` externes par défaut, même sans `target` (robustesse si un `target` est ajouté plus tard).
  - [site/_src/images.py:2, site/_src/build.mjs] le dossier `site/_src/` expose des chemins internes (`journal/L54/site/app-raw`) ; si l'hébergeur sert `site/` tel quel, exclure `_src/` au déploiement (ou ne publier qu'un artefact `dist`). Aucun secret dans ces fichiers.
  - [site/robots.txt] `Disallow: /` empêche les robots de lire le `noindex` ; adapté tant que rien n'est publié, à revoir avec Jerem au moment de la mise en ligne (retirer les deux d'un coup, décision hébergement).
  - info : le nom du compte GitHub (`XapedemakX`) apparaît dans les liens et dans les réponses de Krakie ; public par construction, à confirmer par Jerem avant mise en ligne.
skill: skills/site-vitrine-sobre : ajouter la CSP en meta recommandée et la règle « `_src/` non servi » à la liste de contrôle de publication.
