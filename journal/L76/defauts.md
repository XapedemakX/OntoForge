# L76 : défauts et limites relevés

| # | Fichier | Constat | Gravité | Suite |
|---|---|---|---|---|
| 1 | `frontend/src/design/tokens.css` | Le mot « Forge » du logo n'est pas bleu : il utilise `--pieuvre` (#12a39a), un turquoise presque identique au corps de Krakie (#1FA39E). Le titre de catégorie reprend donc ce turquoise, comme demandé (« ne pas inventer un bleu »). | à trancher | D-L76-01 |
| 2 | `queries.css` | Le séparateur de Krakie en clair est assombri (#188f8a) : le #1FA39E exact donne 2,81:1 sur le fond. | faible | D-L76-01 |
| 3 | `Builder.tsx` | Les boutons « ET » / « OU » ajoutent en fin de bloc (pas d'insertion au milieu) ; l'ordre se règle avec les flèches. | faible | voulu |
| 4 | `Builder.tsx` | Pas de bouton racine quand la classe n'a aucun critère (rien à relier) : « Ajouter » reste l'entrée. | faible | voulu |
| 5 | recette | Captures « avant » : bureau seulement (clair, sombre). | faible | voulu |
