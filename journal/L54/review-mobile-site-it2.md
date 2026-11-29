# L54 : revue mobile du site vitrine (it2)

verdict: OK
bloquants:
  - aucun

Vérifié le 29/11 sur lot/L54-site (HEAD 0d81c6e) : `capture.mjs it4` relancé (« all OK », y compris l'en-tête à 768-1024 px), mesures Playwright (écran tactile, 360, 400 et 768 px) et lecture des visuels.

Bloquants de l'it1
1. En-tête français à 768-1024 px : levé. À 768 et 820 px le menu à bouton est actif, en-tête d'une ligne (logo, EN, thème, menu) ; à 960 px la navigation tient sur une ligne (24 px par lien). Contrôle ajouté à la recette.
2. Zones sûres des stories : levé. Mesure du contenu des 8 visuels 1080x1920 : y de 270 à 1547 (capture) et de 278 à 1577 (Krakie), x de 88 à 991 (922 pour le visuel Krakie fr) ; rien dans les 250 px du haut ni les 340 px du bas.
3. Visuels avec capture : levé. La capture est maintenant la mise en page téléphone de l'application (texte d'environ 27 px sur 1080), marges gauche et droite de 88 px, rien de tronqué, Krakie ne masque plus de bouton. Lu : `fr-capture-analyse-1080x1920.png` (compteurs, constat O06 et options lisibles) et `en-capture-ontologie-1080x1350.png`.

Non-bloquants de l'it1
- Cibles 44 px : en-tête (langue, thème, menu), fermeture de Krakie, questions de Krakie (44 px), liens du pied de page et petits liens : levé. Reste : dans le menu mobile, les liens « Docs », « Blog », « About » mesurent 30 à 40 px de large pour 48 px de haut (la zone cliquable est étroite) ; non bloquant.
- Textes 14 px : levé (note de Krakie, étiquettes, repères, badges). Restent sous 14 px les blocs de code de l'article (12,7 px, défilement horizontal prévu) et le libellé masqué du bouton de Krakie (non visible).
- Bulle Krakie à 360 px : levé (`dvh`) ; panneau de 594 px, dans l'écran, réponse visible sans défilement.
- Capture mobile de l'appli : utilisée sous 600 px ; accueil 307 Ko à 360-400 px (534 Ko avant).
- Menu : se ferme au clic dehors.
- Aucun débordement horizontal à 360, 400 et 768 px.

non-bloquants:
  - [journal/L54/site/social/en-capture-ontologie-1080x1350.png et 1080x1920] le recadrage montre surtout la grille vide du graphe (deux nœuds coupés en bas) ; peu parlant sur un téléphone → recadrer sur l'arbre des classes ou la carte métier (le fix l'annonce déjà comme point restant).
  - [site/assets/site.css, menu mobile] étendre la zone cliquable des liens du menu à toute la largeur de la ligne (`display: block`).
  - [site/assets/site.css, `.prose pre`] code d'article à 12,7 px : passer à 13-14 px.
skill: skills/audit-mobile-refonte : garder le contrôle automatique de l'en-tête à 768/820/900/960/1024 px et la mesure du contenu des visuels (zones sûres 270-1580 px).
