# L77 : défauts et limites relevés

| # | Fichier | Constat | Gravité | Suite |
|---|---|---|---|---|
| 1 | `akinator_load.py` | Les attributs « nom » (`modelName`, `displayName`…) servent de libellé (`label_props`) et ne sont donc jamais posés en question ; une classe qui n'a que ça (Garage, Client de la démo) n'a aucune question : état « bloqué » avec la liste. | moyenne | à trancher (D-L77-01 §7) |
| 2 | `akinator.py` | Relations entrantes non exploitées (« a-t-il une réparation liée ? »). | faible | extension possible |
| 3 | `akinator.py` | Libellé de relation non verbal : tournure de repli « Via « x », est-il lié à… » (heuristique sur la fin du libellé : par, de, à, by, of, to…). | faible | revoir si retenu |
| 4 | `akinator.py` | Date : l'heure est ignorée (comparaison au jour). Une valeur de nombre illisible est ignorée. | faible | voulu |
| 5 | `akinator_load.py` | Table calculée à la première réponse (une requête de comptage, N pages, une requête de libellés) ; sur un endpoint distant lent, les 25 s de délai total peuvent être atteintes (message clair). | moyenne | mesurer sur un vrai endpoint |
| 6 | `api/akinator.py` | Les messages d'erreur de bornes sont traduits par une petite table locale (pas par `localize`). | faible | voulu pour rester isolé |
| 7 | recette | La situation « aucun candidat » est testée avec une réponse serveur forgée (le calcul l'est côté backend). | faible | voulu |
| 8 | démo automaint | Peu d'attributs discriminants : 1,6 question en moyenne sur 8 modèles, 4 sur 40 véhicules. Un jeu plus riche montrera mieux l'intérêt. | info | — |
