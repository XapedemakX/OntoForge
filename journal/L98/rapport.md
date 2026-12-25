# L98 : refonte du site vitrine

Demande de Jerem : refaire le site, retirer le « test local » et le lien vers le dépôt, mettre les captures à jour. Rien n'est publié.

## Ce qui change
- **Dépôt et installation** : plus aucun lien ni mention, dans aucune page. Le bouton principal mène à « Comment ça marche ».
- **Accueil** : trois exemples de constat (automatique, à arbitrer, perdu), la décision humaine, les quatre étapes, Data Therapy, les fichiers obtenus.
- **Documentation** : 12 pages par langue, tirées de `docs/guide/` à la construction. Démarrage, sécurité, comptes, paramètres, architecture et API ne sont pas publiés.
- **Limites connues** : page écrite à la main, `docs/guide/limites.md` cite trop de comptes rendus internes.
- **Blog** : les articles restent des brouillons étiquetés, liés dans le pied de page seulement.
- **Captures** : toutes refaites sur l'application actuelle (exemple AutoMaint, en et fr, clair et sombre, ordinateur et téléphone).

## Contrôles
- `node site/_src/verify.mjs` : 43 pages, 258 vues (1440, 820, 400 et 340 px, clair et sombre), aucun écart. Même résultat sur `site-dist` servi sous `/ontoforge/`.
- `tools/site/test_deposer.sh` : tout passe, avec de faux serveurs.

## Non vérifié
- `deposer-site.ps1` : contrôles du texte du script seulement, pas de PowerShell ici.
- Dépôt réel, en-têtes de l'hébergeur, Safari et Firefox, lecteur d'écran.

## À décider par Jerem
1. Quelle adresse de contact afficher ? Aucune pour l'instant.
2. Faut-il un lien vers l'instance en ligne ? Aucun pour l'instant.
3. Les articles du blog peuvent-ils perdre l'étiquette « Brouillon » (`BLOG_DRAFT`) ?
4. Le site s'ouvre-t-il aux moteurs de recherche (`-Index`) ? Non par défaut.
5. L'adresse reste-t-elle `https://www.ajlx.fr/ontoforge/` ?

## Vu dans l'application, non touché
- Modèle cible : les étiquettes du diagramme se chevauchent. La capture d'ordinateur montre le tableau.
- Éditeur : les noms de classe sont tronqués dans le graphe.
