# L85 : défauts constatés (recettes)

Recettes rejouées le 20/12 sur la branche `lot/L85-drapeaux-actifs`, ports uniques. Les trois échecs ci-dessous se reproduisent à l'identique avec les deux fonctions coupées (`ONTOFORGE_KRAKIE_UNIQUE=0 ONTOFORGE_AKINATOR=0`) : ils ne viennent pas de L85. Non corrigés ici (hors périmètre).

| Recette | Constat | Gravité |
|---|---|---|
| `tools/recette/tour.mjs` | étape `D18-q-values` : cible absente (49 OK / 1 KO), drapeaux allumés comme coupés | mineure (recette à remettre à jour, À CONFIRMER : cible renommée par un lot de l'écran Requêtes) |
| `tools/recette/l16_assistant.mjs:59` | `.ag-panel` jamais visible (attente de 30 s), drapeaux allumés comme coupés | mineure (recette ancienne, À CONFIRMER) |
| `tools/recette/l20_game.mjs:142` | téléphone : 5 clics sur `.logo-top` n'ouvrent pas le jeu, drapeaux allumés comme coupés | À CONFIRMER (recette ou produit) |

Note d'environnement : `tour`, `l16`, `l20`, `l29`, `l35`, `l37`, `l38` lancent `/home/claude/venv/bin/python` en dur (lien vers `python3` créé pour les rejouer).
