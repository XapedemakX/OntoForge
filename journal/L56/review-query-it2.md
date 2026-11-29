# L56 : relecture query, itération 2

Commit relu : 19b0ed5 (réponse `journal/L56/fix-it1.md`). Suite backend complète relancée : **1808 passed** en 4 min 53 s. J'ai rejoué le sondage de l'it1 (9 questions sur automaint).

| Question | it1 | it2 (`covered`, `level`) |
|---|---|---|
| Combien de pannes ce mois ? | couverte par `mois` | non couverte, `partial` (valeur de liste « Panne ») |
| Quel est le nom du responsable de la main d'œuvre ? | couverte (`nom`) | couverte, `partial` |
| Quel est le type de contrat de location ? | couverte (`type`) | couverte, `partial` |
| Quelle est la date de la prochaine contre-visite ? | couverte (`date`) | couverte, `partial` (indice « Contre-visite ») |
| Quel atelier mobile intervient sur un véhicule ? | couverte | couverte, `partial` (indice « Atelier mobile ») |
| Quelle est la référence de la pièce commandée ? | couverte | couverte, `full` |
| Quels camions sont immobilisés ? | non couverte | `none` |

Bilan : `must_ratio` passe de 78 % à 67 % (règle L25 corrigée), et `must_full` = 1 sur 9 : c'est ce qu'on attend de ce jeu de questions piégées.

```
verdict: OK
bloquants: aucun
  - it1 (mots vides non normalisés) : levé. `docdraft.STOP_Q |= {nkey(w) for w in STOP_Q}`. « Combien de pannes ce mois ? » n'est plus couverte, et un test le garde. Les tests L25 restent verts.
non-bloquants:
  - Niveau `full / partial / none` : conforme à la proposition. `covered` et `must_ratio` restent ceux de L25, et `summary.full` et `must_full` s'y ajoutent. `skos:altLabel` et les valeurs `DataOneOf` comptent pour `level` seulement. Les valeurs de liste sont exclues de `unused_terms`. Le niveau figure aussi dans la vue projetée.
  - [workshop/service.py::GENERIC] Le piège de l'it1 revient en petit : `GENERIC` est comparé à des mots passés par `nkey`, et `nkey("status")` vaut `statu`, donc « status » n'est jamais reconnu comme générique. → `GENERIC = {docheur.nkey(w) for w in {...}}`, en une ligne, avec un test.
  - L'indice contradictoire (non-bloquant de l'it1, reporté) pèse désormais sur `level`. « Liste des véhicules » tombe en `partial` parce que le terme « Véhicule » n'est pas promu, alors que `am:Vehicle` porte ce libellé. Avant de traiter l'indice `link` (prévu plus tard), on peut au minimum ne pas compter comme indice un terme dont un mot significatif correspond déjà à un libellé ou à un altLabel du modèle. Sans ça, l'écran L57 dira « partielle » à tort sur les cas les plus simples.
  - Reports notés et acceptés : ratio de 50 % des mots d'un terme, libellé dans la langue de l'atelier pour `terms`, classe de lettres `œ` / `æ` (« main d'œuvre » → `uvre`, encore constaté), lien vers une requête guidée (`query_id`, L57), homonymie `CompetencyQuestion`.
skill: skills/graph-query-translation/SKILL.md : « toute liste de mots (vides, génériques) se normalise avec la même fonction que les mots comparés » (le piège est apparu deux fois dans ce lot).
```
