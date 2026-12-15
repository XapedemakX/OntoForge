# L74 : défauts relevés

| # | Fichier:ligne | Constat | Gravité | Suite |
|---|---|---|---|---|
| 1 | `backend/ontoforge/netguard.py` (`enabled`, `client`) | L'endpoint temporaire (URL et secret saisis dans la page) n'a le contrôle SSRF que si l'instance est partagée (`ONTOFORGE_PUBLIC=1` ou `ONTOFORGE_AUTH=password`, D-L41-01). En usage local sans authentification, il appelle n'importe quelle adresse, y compris interne. Comportement voulu par D-L41-01 (le serveur appartient à l'utilisateur), non modifié : la consigne de L74 était de ne pas étendre l'endpoint temporaire. | moyenne (seulement si une instance locale est exposée sans authentification) | décision de Jerem : aligner sur le contrôle strict des endpoints nommés ? (D-L74-01, point 4) |
| 2 | `backend/ontoforge/queries/endpoint.py:162` (`run_select`, `r.json()`) | Endpoints temporaires et enregistrés : réponse lue en entier, sans plafond de taille ; httpx demande gzip par défaut, donc réponse décompressée sans borne. Les endpoints nommés L74 lisent par morceaux, bornés, sans compression. | moyenne | à corriger hors lot (même lecture bornée que `named_endpoints._http`) |
| 3 | `backend/ontoforge/netguard.py` (`request`) | Endpoints temporaires et enregistrés : redirections suivies (3 au plus, chacune recontrôlée) ; les endpoints nommés les refusent. Deux politiques coexistent. | faible | à trancher (D-L74-01) |
| 4 | `backend/tests/test_collab.py` puis `test_l70_qgi.py`, `test_l71_predefined_queries.py` | Dépendance d'ordre déjà présente sur `main` (9f090ca) : lancés après `test_collab.py`, `test_fixtures_are_up_to_date_with_reference_implementation` et `test_examples_run_on_automaint_with_expected_counts` reçoivent 401 « Connexion requise » (application de module créée avec l'authentification d'un test précédent). Isolés : verts. | faible (tests) | hors lot |
| 5 | `backend/ontoforge/queries/instance_config.py` (`Notice.message`) | Avertissements de chargement en français seulement (écran d'administration en anglais compris). | faible | lot suivant (codes comme les notes de L71) |
| 6 | `frontend/src/i18n/fr.json` (`qp.warn.hint`) | Sans authentification, le texte renvoie à « Administration › Requêtes », onglet invisible dans ce mode ; le détail est alors dans le journal du serveur. | faible | reformuler au prochain passage de l'humaniseur |

## Après la revue de sécurité du 15/12

| # | Fichier | Constat | Gravité | Suite |
|---|---|---|---|---|
| 7 | `backend/ontoforge/queries/endpoint.py` (`run_select`) | S-19 : défaut n° 2 reclassé élevé (compte ordinaire, sans administration). Endpoints temporaires et enregistrés : réponse lue sans borne de taille ni d'encodage. Hors L74 (présent sur `main`) ; test en xfail strict. | élevée | lot suivant, avant toute exposition publique : reprendre la lecture bornée de `named_endpoints._http` |
| 8 | `backend/ontoforge/api/queries.py` (`RunRequest.sparql`) | S-08 : longueur du SPARQL libre non plafonnée (existait avant L74, exposé aussi par `config_endpoint`) ; test en xfail strict. | moyenne | lot suivant (plafond de longueur dans le modèle et dans `check_read_only`) |
| 9 | `backend/ontoforge/api/queries.py` (`_log_run`) | S-04 : une ligne d'activité par exécution, 500 gardées par projet ; test en xfail strict. | faible à moyenne | lot suivant (agrégation par utilisateur et par requête) |
| 10 | `qgi/contracts/config.schema.json` (`headers`) | S-14 corrigé côté OntoForge (refus au chargement) ; la liste du contrat commun reste à étendre avec le cœur (L72). | faible | coordination contrat |

Corrigés dans ce lot : S-02, S-03 (décision D-L74-01 point 9), S-07, S-12, S-13 (`schema_lite`), S-14 (hôte), S-16, S-17 (`backend/tests/conftest.py`), défaut n° 4.
