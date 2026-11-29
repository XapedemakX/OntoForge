# L54 : revue devfront du site vitrine (it1)

verdict: OK
bloquants:
  - aucun

Vérifié le 29/11 sur la branche lot/L54-site (HEAD d8ce554).

Constats positifs (mesurés)
- `node journal/L54/site/capture.mjs it4` (sans enregistrer de captures) : 16 pages x desktop 1440 / mobile 400 x clair / sombre, « all OK » : aucune erreur JS, aucune requête hors `file:`, aucun fichier manquant, aucun débordement horizontal.
- Liens internes : 0 lien cassé (href/src relatifs résolus sur disque), aucune ancre `#` orpheline, un seul `h1` par page.
- Parité en/fr : mêmes 16 pages (7 pages + blog + article x 2 langues), mêmes clés dans `content.mjs`. Seule différence : `blog.inFrench`, présente en `en` seulement, jamais utilisée tant que les deux articles sont appariés.
- hreflang : paires en/fr + x-default présentes sur chaque page, y compris l'article (en <-> fr).
- Générateur `site/_src/build.mjs` : aucun import hors `node:`, HTML échappé (`esc`), JSON de Krakie avec `<` neutralisé.
- Poids : CSS 14 Ko, JS 5 Ko au total, polices 89 Ko (4 woff2 locales), pages HTML 5 à 15 Ko, images produit WebP 47 à 92 Ko, accueil 534 Ko transférés (17 requêtes). Largeur, hauteur et `loading="lazy"` présents.
- Accessibilité : lien d'évitement, `lang`, `aria-current`, `aria-expanded` du menu, `aria-pressed` du thème, `alt` descriptifs fr/en sur les captures, `alt=""` sur le décoratif, `:focus-visible`, `prefers-reduced-motion`, Échap ferme menu et bulle avec retour du focus.
- Bulle Krakie : bouton `aria-expanded` + `aria-controls`, panneau `role="region"` nommé, boutons de questions `aria-pressed`, bouton de fermeture nommé.
- Contrastes calculés (WCAG) : clair, encre 15,97, doux 8,95, atténué 5,65, accent 6,05, ambre 5,93, rouge 6,57 ; sombre, tous >= 7,7 ; accent sur accent-soft 5,21 (clair) et 5,6 (sombre) ; bouton plein 6,05 (clair) et 7,96 (sombre). Tout >= 4,5.

non-bloquants:
  - [site/assets/img/app/*/*/{requetes,tableau,mobile-analyse}.webp] 12 fichiers (environ 0,9 Mo sur 2,6 Mo d'images) ne sont référencés par aucune page → les retirer de `KEEP` dans `site/_src/images.py` ou les utiliser.
  - [site/_src/build.mjs, fonction `shot`] avec `eager`, la capture sombre est aussi chargée en thème clair (constaté : `ontologie.webp` clair et sombre demandées sur l'accueil) → environ 60 Ko inutiles ; poser `fetchpriority`/`loading="lazy"` sur la variante non active, ou une `<picture>` avec `media="(prefers-color-scheme)"` (limite : le bouton de thème manuel).
  - [site/_src/build.mjs, layout] les `hreflang` sont des chemins relatifs ; la spécification attend des URL absolues → à régler quand l'hébergement est choisi (ajouter une constante `ORIGIN` dans `config.mjs`).
  - [site/assets/krakie.js:`answer`] la zone `aria-live="polite"` est créée `hidden` puis affichée en même temps que son contenu : les lecteurs d'écran n'annoncent pas toujours la réponse → rendre la zone visible (vide) dès l'ouverture, ou déplacer le focus sur la réponse.
  - [site/_src/build.mjs] les pages HTML générées sont versionnées avec la source : ajouter un contrôle (`node build.mjs && git diff --exit-code site`) à la recette pour éviter les écarts.
  - [site/_src/content.mjs] `README.en` pointe sur `README.en.md` alors que `README.fr` utilise une ancre ; vérifier que la cible en existe bien quand le dépôt sera public.
skill: skills/site-vitrine-sobre : ajouter la vérification « images non référencées » et « variante sombre eager » à la liste de contrôle.
