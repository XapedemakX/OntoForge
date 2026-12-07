# L58 : défauts relevés (non corrigés dans ce rôle)

| Fichier:ligne | Constat | Gravité |
|---|---|---|
| backend/ontoforge/collab/routes.py (NO_PROJECT, entrée `("POST", "/api/import/schema/preview")`) | entrée répétée deux fois dans l'ensemble ; sans effet | faible |
| backend/tests/test_collab.py:619 (`test_l40_02_no_read_route_modifies_the_project_folder`) | suppose que `POST /reason` répond sous 500 ; sans owlready2 il répond 501, le test échoue hors image Docker (déjà le cas sur main 4ea2d95) | faible |
| backend/tests/test_dev_docs.py (`test_cited_paths_and_symbols_exist`, chapitres 01, 17, 18) | échoue dans un worktree neuf : les chapitres citent des dossiers absents du dépôt suivi (déjà le cas sur main 4ea2d95) | faible |
| backend/tests/test_collab.py:135 (`FILL`) | la table des paramètres de chemin doit connaître chaque nouveau nom de paramètre (`term_id` ajouté pour `DELETE …/rules/{item_id}/terms/{term_id}`) ; sinon `KeyError` dans `test_all_routes_by_role` | faible |
| backend/ontoforge/workshop/service.py (`_apply_term`, `_apply_rule`, fonctions `_apply_*`) | une erreur 422 au milieu d'une mise à jour laisse l'objet en mémoire à moitié modifié ; sans effet aujourd'hui (`store.get` relit le disque à chaque requête, rien n'est sauvegardé), à surveiller si un cache de projet arrive | faible |
| backend/tests/test_business_map.py:239 (`test_layout_automaint`) | compare deux mises en page de même graine, mais `businessmap/layout.py` réduit le nombre d'itérations selon le temps mesuré (`perf_counter`, budget) : sur une machine chargée les deux appels diffèrent et le test échoue par intermittence (constaté avant et après les commits L58 serveur, qui ne touchent pas la carte métier) | faible |
| backend/ontoforge/workshop/tips.py, `krakie_ai.py` (`_pace`, `_busy`) | rythme des astuces et appel IA en cours gardés en mémoire du processus : justes avec une seule instance (Cloud Run `--max-instances 1`, comme la présence et la main), faux si l'on passe à plusieurs instances | faible |
