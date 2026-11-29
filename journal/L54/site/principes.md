# L54 : principes de style du site vitrine (webmaster)

Source : lecture de la page d'accueil de curiosity.ai le 28/11/2026 (WebFetch, extraction texte, donc couleurs et polices déduites). On s'inspire de l'esprit, on ne reprend rien : ni logo, ni texte, ni image, ni nom, ni enchaînement de sections à l'identique.

## Ce qu'on retient (esprit)
1. **Le blanc porte la page.** Fond clair et neutre, sections hautes, beaucoup d'air entre elles. Rien ne se dispute l'attention.
2. **La hiérarchie vient de la typographie, pas de la couleur.** Gros titres graisse forte, sous-titres moyens, corps léger et lisible. Une seule famille sans empattement, une chasse fixe pour le code.
3. **Très peu de couleurs.** Encre sombre sur fond clair, un seul accent. Chez nous, l'accent est le sarcelle de l'application (`#0b6e6e` clair, `#3cc4bb` sombre). L'ambre et le rouge n'apparaissent que là où ils ont un sens produit (à arbitrer, perdu).
4. **Le produit plutôt que l'illustration.** Les visuels sont de vraies captures de l'application, encadrées sobrement (fenêtre simplifiée, ombre légère). Aucune image décorative de banque d'images.
5. **Une idée par section, sur toute la largeur.** Titre court, une phrase d'appui, un visuel. Les étapes sont numérotées.
6. **Deux appels à l'action au plus, et toujours les mêmes** : un bouton plein (essayer en local) et un lien secondaire (comprendre le parcours).
7. **Pied de page simple** : quelques liens, pas de badges ni de réseaux tant que rien n'est publié.

## Ce qu'on fait autrement (et pourquoi)
- **Pas de bandeau de logos clients, pas de témoignages, pas de chiffres de performance** : nous n'en avons pas de vérifiables, et aucun nom de client ne doit apparaître. À la place, des chiffres tirés du dépôt (66 règles de transposition, deux cibles, quatre profils OWL 2) et une section franche sur les limites (code généré non compilé, Cypher non exécuté sur une base réelle).
- **Pas de méga-menu** : cinq pages, une barre de navigation courte.
- **Pas de formulaire de démo ni de contact** : aucune donnée collectée.
- **Krakie, très limitée** : une seule bulle en bas à droite, fermée par défaut, qui propose 5 questions aux réponses écrites à l'avance, chacune avec un lien vers la page utile. Pas de modèle, pas de saisie libre, rien d'enregistré (seul le thème choisi est gardé dans le navigateur).
- **Polices embarquées** (IBM Plex Sans et Mono, licence SIL OFL 1.1, les mêmes que l'application) : aucune requête vers un tiers.

## Règles techniques
- HTML/CSS/JS sans dépendance, chemins relatifs, s'ouvre en `file://`.
- Thème clair/sombre : suit le système, bouton pour forcer (préférence dans `localStorage`).
- Responsive testé à 400 px et 1440 px ; navigation clavier, focus visible, contrastes AA, `alt` descriptifs, `prefers-reduced-motion` respecté.
- Aucun traceur, aucun script ou ressource tiers, aucune affirmation absente du dépôt (chaque chiffre a sa source dans `README.md`, `docs/RULES.md` ou `docs/guide/`).

## Itération 2 (retours de Jerem du 28/11)
- Positionnement : OntoForge est d'abord un **atelier de modélisation** ; la transposition arbitrée reste le point fort, dans sa propre section, après « Modéliser », « Valider », « Versionner et justifier ».
- Captures : propres (sans repères), refaites sur l'exemple AutoMaint, en clair et en sombre, fr et en. Le thème du site choisit la capture.
- En-tête sur ordinateur : capture de l'éditeur à droite, Krakie qui la chevauche, plus de vide.
- Licence : aucune ; le site dit « code source consultable sur GitHub », jamais « open source ».
- Dépôt : adresse dans `site/_src/config.mjs` uniquement.

## Itération 3 (retour de Jerem : « la simplicité de curiosity.ai »)
Relu le 28/11 : titre d'environ 6 mots centré, appui d'une vingtaine de mots, deux actions, un grand visuel produit dessous ; chaque section fait un seul point en peu de mots ; les visuels portent l'explication. Appliqué :
- accueil en 4 sections (en-tête, capacités, transposition arbitrée, appel final) ; chiffres réduits à une ligne discrète ; limites sur une page à part ;
- anglais à la racine, français sous `/fr/` ;
- Krakie réduite à un bouton rond.
