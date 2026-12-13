# L63 écrans : mesures avant/après (recette `l62_reactivite`, latence serveur injectée 1,5 s)

Délai entre le geste et son effet visible. « Avant » : build de `main` (7eda244), même recette, `PROBE_WAIT=5000 DIST_DIR=<build main>`. « Après » : lot/L63-ecrans. Budget : moins de 100 ms.

| Interaction | Avant (ms) | Après (ms) |
|---|---|---|
| groupe → terme | 4556 | 3 |
| glossaire : ajouter un terme | 3045 | 20 |
| désaccord : signaler | 3035 | 7 |
| désaccord : trancher | 3036 | 3 |
| fiche de règle : créer | 3055 | 6 |
| fiche de règle : enregistrer un champ | 3043 | 2 |
| fiche de règle : classification | 3039 | 2 |
| sources : ajouter une ligne | plus de 5000 | 5 |
| sources : saisir un système | 4548 | 2 |
| participants : ajouter | 3083 | 6 |
| participants : rôle | 3036 | 6 |

Déjà instantanés depuis L62 (inchangés) : interrupteur, phase, minuteur, déplacement de post-it, ajout de post-it, gommette, renommage de terme, priorité de question, point ouvert.
Refus simulé (422) : le terme ajouté disparaît, le mot revient dans le champ, message traduit annoncé en `role="alert"`.

Non mesuré faute de serveur L63 fusionné : projection stricte (interrupteur, rattachement), reprise forcée de la main. Écrans codés d'après `journal/L63/contrat.md` ; à rejouer contre le serveur L63 (À CONFIRMER).
