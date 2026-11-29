# L56 : correctif it1 (devback)

Revues : `review-w3c-it1.md` (KO), `review-query-it1.md` (KO), `review-secu-it1.md` (OK), `review-devfront-it1.md` (OK). Suite backend complète : 1808 tests verts (47 dans `tests/test_l56_workshop.py`, dont 10 nouveaux pour ce correctif).

## Bloquants
| Revue | Constat | Ce qui a été fait | Test |
|---|---|---|---|
| w3c 1 | langue fausse à la promotion (terme et définition français étiquetés `@en`) | `workshop/service.py::promote` : terme, définition et synonymes toujours dans la langue de l'atelier (`WORKSHOP_LANG = "fr"`). `lang` n'étiquette qu'un `label` fourni, posé en plus du terme (`set_label`). `lang: en` sans `label` : 422 `promotion_needs` (champ `label`). `has_def` compare avec la langue de la définition | `test_it1_promotion_keeps_workshop_language` (aucun littéral français en `@en`) |
| w3c 2 | `add_enum_value` ferme sans le dire une portée ouverte | `editing/ops.py::_op_add_enum_value` : avertissement quand une propriété présente avant le lot passe d'une portée ouverte à une liste fermée (`Work.existed`) ; refus si un individu porte déjà une valeur hors de la liste. Une propriété créée et fermée dans le même lot ne donne pas d'avertissement. `promote` renvoie l'avertissement dans `warnings` | `test_it1_enum_value_closing_open_range` |
| query | mots vides non normalisés (« mois » couvrait « intervalle (mois) ») | `assistant/docdraft.py` : `STOP_Q |= {docheur.nkey(w) for w in STOP_Q}`, une ligne, avec l'accord du coordinateur pour ce fichier du lead. Les tests L25 restent verts | `test_it1_stop_words_normalized_and_levels` (« Combien de pannes ce mois ? » non couverte sur automaint) |

## À faire aussi
| Point | Ce qui a été fait | Test |
|---|---|---|
| synonymes en `skos:altLabel` (w3c) | `skos:altLabel` ajouté à `practices.WRITABLE`. À la promotion (classe, attribut, relation, lien), les synonymes passent en `@fr`, sans doublon (NFC, casse) ni valeur égale au libellé de même langue ; pour `link`, le terme s'ajoute s'il diffère des libellés. Aller-retour Turtle vérifié, DL vrai | `test_it1_synonyms_as_alt_labels` |
| niveau de couverture (query) | `level: full / partial / none` à côté de `covered` (inchangé, règle L25) ; `summary.full`, `summary.must_full`. Mots génériques, `skos:altLabel` et valeurs `DataOneOf` pris en compte pour `level` ; valeurs de liste exclues de `unused_terms` | `test_it1_stop_words_normalized_and_levels`, `test_it1_enum_values_not_unused_and_count_for_level` |
| SEC-L56-01 | plafond de 4 flux par compte (`ONTOFORGE_WORKSHOP_STREAMS_PER_ACCOUNT`, de 1 à 50), en plus des plafonds par projet et au total | `test_it1_stream_cap_per_account` |
| SEC-L56-02 | plafond de 3 000 entrées appliqué à tout type (429 `contribution_queue_full` après purge des propositions traitées) ; votes et réactions purgés à la suppression d'un terme ou d'une question (`inbox.purge_target`) | `test_it1_inbox_cap_all_kinds_and_purge` |
| SEC-L56-03 | `get_events` : 403 `access_context_missing` si le contexte d'accès manque (plus de repli sur `Identity()`) | `test_it1_events_refused_without_access_context` |
| SEC-L56-04 | `delete_project` appelle `events.forget(pid)` | `test_it1_deleting_project_forgets_events` |
| SEC-L56-05 | `withdraw` lit le bail sans le renouveler (`service.holds_pen`) | `test_it1_withdraw_does_not_renew_pen` |
| SEC-L56-06 (info, fait en passant) | prénom d'une contribution : mêmes contrôles que les participants (pas de suite de chiffres) | dans `test_it1_inbox_cap_all_kinds_and_purge` |
| doc | chapitre 19 fr / en : `?after=<last_event_id>` à la première connexion, `Last-Event-ID` ensuite, EventSource fermé sur un statut autre que 200, langues de la promotion, `altLabel`, `scopeNote`, avertissement de fermeture, `level`, plafonds par compte, consigne d'échappement pour L57 et L59. `--concurrency` 120 au moins (À VÉRIFIER) dans le chapitre 17 fr / en et `deploy/cloudrun/README.md` ; `env.yaml` et les scripts ne sont pas modifiés. §21 mis à jour | `tests/test_dev_docs.py` |
| accès sans compte | consigné comme lot à venir dans §21 (avec les dix conditions de `secu`), au chapitre 19 et dans le rapport | — |

## Non-bloquants repris ou reportés
- Repris (w3c) : la définition d'une valeur d'énumération va en `skos:scopeNote` de la propriété porteuse au lieu d'être perdue.
- Reportés, notés dans le rapport :
  - (w3c) IRI cible relue dans le résultat de `apply_ops` plutôt que recalculée ;
  - (w3c) seconde valeur IRI de `dcterms:source` ;
  - (w3c) préfixes `vs`, `dcterms`, `skos` par défaut à l'export (défaut antérieur, `io/rdf_export.py` du w3c) ;
  - (w3c) message de `ops._new_iri` sur le punning (antérieur à L56) ;
  - (w3c) `dcterms:creator` à la promotion (L59) ;
  - (query) indice `link` quand le libellé existe déjà, ratio de 50 % des mots d'un terme, libellé dans la langue de l'atelier pour `terms`, classe de lettres `œ` / `æ`, lien vers une requête guidée (`query_id`), homonymie `CompetencyQuestion` ;
  - (devfront) lecture d'un élément seul, langue des messages (L57 traduit par `code`).

## Finitions (relectures it2 : w3c OK, query OK)
| Revue | Demande | Ce qui a été fait | Test |
|---|---|---|---|
| w3c | label français différent du terme : garder le terme | le terme passe toujours dans `skos:altLabel` @fr, sauf s'il est égal au libellé (`_alt_labels`) | `test_it2_term_kept_as_alt_label_and_link_label_warns` |
| w3c | `link` avec un label : pas de silence | avertissement `link_label_ignored` dans `warnings` (fr / en). L'élément existant garde ses libellés : on les modifie dans sa fiche | idem |
| query | `GENERIC` normalisé | `GENERIC` contient aussi les formes `nkey` (« dates » → « date ») | `test_it2_generic_words_normalized_and_existing_label_counts` |
| query | élément existant au libellé du terme | l'indice porte `suggest: {kind: "link", iri}` ; un tel indice n'abaisse plus le niveau (« Liste des véhicules » avec `am:Vehicle` : `full`) | idem |

Suite complète : 1810 tests verts.
