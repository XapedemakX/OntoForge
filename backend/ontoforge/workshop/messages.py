"""Workshop error messages, French and English (L56). Codes are stable (tested); parameters are shared by both languages."""
from __future__ import annotations

from typing import Any

MESSAGES: dict[str, tuple[str, str]] = {
    "scribe_required": ("Prenez la main pour saisir dans l'atelier : un seul scribe à la fois.",
                        "Take the pen to write in the workshop: one scribe at a time."),
    "scribe_busy": ("{login} tient la saisie de l'atelier depuis {since}. Attendez qu'il rende la main, ou reprenez-la s'il est inactif depuis {idle_min} minutes.",
                    "{login} has held the workshop pen since {since}. Wait until they hand it over, or take it if they have been idle for {idle_min} minutes."),
    "scribe_lost": ("Vous n'êtes plus le scribe de l'atelier : {login} a repris la main. Rechargez pour voir ses saisies.",
                    "You are no longer the workshop scribe: {login} took the pen. Reload to see their entries."),
    # L63 (D-L63-02) : reprise forcée de la main
    "precondition_required": ("Reprendre la main exige la version du projet (en-tête If-Match) : rechargez l'atelier, puis réessayez.",
                              "Taking the pen requires the project version (If-Match header): reload the workshop, then try again."),
    "force_too_soon": ("La main vient d'être reprise : réessayez dans {seconds} s.",
                       "The pen was just taken over: try again in {seconds} s."),
    "not_scribe": ("Seul le scribe actuel, ou le propriétaire du projet, peut rendre la main.",
                   "Only the current scribe, or the project owner, can release the pen."),
    "session_not_found": ("Séance « {id} » introuvable.", "Session “{id}” not found."),
    "term_not_found": ("Terme « {id} » introuvable dans le glossaire.", "Term “{id}” not found in the glossary."),
    "question_not_found": ("Question « {id} » introuvable.", "Question “{id}” not found."),
    "open_point_not_found": ("Point ouvert « {id} » introuvable.", "Open point “{id}” not found."),
    "rule_not_found": ("Règle « {id} » introuvable.", "Rule “{id}” not found."),
    "focus_not_found": ("L'élément en discussion « {id} » n'existe pas.", "The item under discussion “{id}” does not exist."),
    "required": ("Le champ « {field} » est obligatoire.", "The “{field}” field is required."),
    "too_long": ("Le champ « {field} » dépasse {max} caractères.", "The “{field}” field is longer than {max} characters."),
    "too_many": ("Trop d'éléments dans « {field} » ({max} au plus).", "Too many items in “{field}” ({max} at most)."),
    "bad_chars": ("Le champ « {field} » contient des caractères de contrôle ou d'inversion de sens d'écriture : retirez-les.",
                  "The “{field}” field contains control or bidirectional override characters: remove them."),
    "bad_type": ("Le champ « {field} » n'a pas le bon type ({expected} attendu).", "The “{field}” field has the wrong type ({expected} expected)."),
    "bad_value": ("Valeur « {value} » invalide pour « {field} » ; valeurs : {allowed}.", "Invalid value “{value}” for “{field}”; values: {allowed}."),
    "unknown_field": ("Champ inconnu : « {field} ».", "Unknown field: “{field}”."),
    "bad_body": ("Corps de requête invalide : un objet JSON est attendu.", "Invalid request body: a JSON object is expected."),
    "bad_date": ("Date invalide « {value} » : AAAA-MM-JJ attendu.", "Invalid date “{value}”: YYYY-MM-DD expected."),
    "bad_first_name": ("Prénom invalide : pas d'adresse ni de coordonnées, seulement un prénom.",
                       "Invalid first name: no address or contact detail, only a first name."),
    "limit_reached": ("Limite atteinte : {max} {what} au plus par projet.", "Limit reached: at most {max} {what} per project."),
    "duplicate_term": ("Le terme « {term} » est déjà dans le glossaire.", "The term “{term}” is already in the glossary."),
    "already_promoted": ("Le terme « {term} » est déjà promu ({iri}).", "The term “{term}” is already promoted ({iri})."),
    "promotion_needs": ("Pour promouvoir en {kind}, indiquez « {field} ».", "To promote as {kind}, give “{field}”."),
    "promotion_bad_name": ("Impossible de tirer un nom local du terme « {term} » : indiquez « name ».",
                           "Cannot derive a local name from the term “{term}”: give “name”."),
    "promotion_refused": ("Promotion refusée par les contrôles OWL 2 : {errors}", "Promotion refused by the OWL 2 checks: {errors}"),
    "contribution_rate": ("Trop de contributions d'affilée ({max} par minute au plus) : patientez un instant.",
                          "Too many contributions in a row ({max} per minute at most): wait a moment."),
    "contribution_queue_full": ("La file des propositions est pleine ({max} en attente par personne au plus) : attendez que le scribe les traite.",
                                "The proposal queue is full ({max} pending per person at most): wait until the scribe handles them."),
    "contribution_not_found": ("Contribution « {id} » introuvable.", "Contribution “{id}” not found."),
    "contribution_decided": ("La contribution « {id} » a déjà été traitée, ou ce n'est pas une proposition.",
                             "Contribution “{id}” has already been handled, or it is not a proposal."),
    "target_not_found": ("Le terme ou la question « {id} » n'existe pas.", "The term or question “{id}” does not exist."),
    "already_voted": ("Vous avez déjà voté ou réagi ainsi sur cet élément.", "You have already voted or reacted this way on this item."),
    "not_author": ("Seul l'auteur peut retirer sa contribution.", "Only the author can withdraw their contribution."),
    "too_many_streams": ("Trop de connexions en direct sur cet atelier : l'écran passe en rafraîchissement toutes les {seconds} secondes.",
                         "Too many live connections on this workshop: the screen falls back to refreshing every {seconds} seconds."),
    "access_context_missing": ("Accès refusé : contexte d'accès absent.", "Access denied: missing access context."),
    "link_label_ignored": ("Libellé « {label} » ignoré : un lien garde les libellés de l'élément existant (modifiez-les dans sa fiche).",
                           "Label “{label}” ignored: a link keeps the labels of the existing element (change them in its card)."),
    "unknown_entity": ("Élément inconnu dans l'ontologie : {iri}.", "Unknown element in the ontology: {iri}."),
    # L58 : tableau blanc (CONTRACTS §22)
    "board_rate": ("Trop d'actions d'affilée sur le tableau ({max} par minute au plus) : patientez un instant.",
                   "Too many board actions in a row ({max} per minute at most): wait a moment."),
    "board_limit": ("Limite du tableau atteinte : {max} au plus ({what}).", "Board limit reached: at most {max} ({what})."),
    "board_author_limit": ("Vous avez déjà posé {max} éléments de ce type dans cette séance : laissez de la place aux autres, ou demandez au scribe.",
                           "You have already posted {max} items of this kind in this session: leave room for others, or ask the scribe."),
    "board_other_session": ("L'élément « {id} » appartient à une autre séance.", "Item “{id}” belongs to another session."),
    "note_not_found": ("Post-it « {id} » introuvable.", "Sticky note “{id}” not found."),
    "group_not_found": ("Groupe « {id} » introuvable.", "Group “{id}” not found."),
    "link_not_found": ("Trait « {id} » introuvable.", "Link “{id}” not found."),
    "dot_not_found": ("Gommette « {id} » introuvable.", "Dot “{id}” not found."),
    "note_decided": ("Le post-it « {id} » n'est pas dans le bac en attente.", "Sticky note “{id}” is not in the pending bin."),
    "note_not_on_wall": ("Le post-it « {id} » n'est pas au mur.", "Sticky note “{id}” is not on the wall."),
    "link_same_group": ("Un trait relie deux groupes différents.", "A link joins two different groups."),
    "duplicate_link": ("Ce trait existe déjà entre ces deux groupes.", "This link already exists between these two groups."),
    # L60 : cycle de vie, déroulé, pause, clôture, instantanés, IA du propriétaire
    "lifecycle_disabled": ("Le cycle de vie n'est pas activé pour la séance « {title} » : activez l'option de la séance d'abord.",
                           "Life cycles are not turned on for the session “{title}”: turn the session option on first."),
    "term_not_promoted": ("« {term} » n'est pas porté au modèle : seul un terme promu peut avoir un cycle de vie.",
                          "“{term}” is not in the model: only a promoted term can have a life cycle."),
    "duplicate_state": ("Deux états portent le même nom : « {label} ».", "Two states have the same name: “{label}”."),
    "agenda_builtin_missing": ("Le déroulé doit garder la phase « {phase} » : désactivez-la plutôt que de la retirer.",
                               "The run must keep the phase “{phase}”: disable it rather than remove it."),
    "agenda_duplicate": ("La phase « {id} » figure deux fois dans le déroulé.", "The phase “{id}” appears twice in the run."),
    "agenda_too_many_custom": ("{max} phases personnalisées au plus.", "{max} custom phases at most."),
    "agenda_empty": ("Gardez au moins une phase active dans le déroulé.", "Keep at least one enabled phase in the run."),
    "agenda_current_phase": ("La phase en cours (« {phase} ») doit rester active : passez à une autre phase d'abord.",
                             "The current phase (“{phase}”) must stay enabled: move to another phase first."),
    "phase_disabled": ("La phase « {phase} » est désactivée dans le déroulé de cette séance.",
                       "The phase “{phase}” is disabled in this session's run."),
    "session_paused": ("La séance « {title} » est en pause : les contributions reprendront à la reprise. {message}",
                       "The session “{title}” is paused: contributions resume when it starts again. {message}"),
    "session_closed": ("La séance « {title} » est close : elle est en lecture seule. Le scribe peut la rouvrir.",
                       "The session “{title}” is closed: it is read-only. The scribe can reopen it."),
    "session_bad_transition": ("Impossible ({action}) : la séance est « {current} ».", "Not possible ({action}): the session is “{current}”."),
    "snapshot_limit": ("{max} instantanés au plus pour cette séance : supprimez-en un manuel d'abord.",
                       "{max} snapshots at most for this session: delete a manual one first."),
    "snapshot_too_big": ("Instantané trop volumineux ({size} Kio, plafond {max} Kio).", "Snapshot too big ({size} KiB, limit {max} KiB)."),
    "snapshot_rate": ("Trop d'instantanés en peu de temps ({max} par minute).", "Too many snapshots in a short time ({max} per minute)."),
    "snapshot_read_rate": ("Trop de lectures d'instantanés en peu de temps ({max} par minute).", "Too many snapshot reads in a short time ({max} per minute)."),
    "snapshot_protected": ("L'instantané de clôture est conservé : il ne se supprime pas.", "The closing snapshot is kept: it cannot be deleted."),
    "snapshot_not_found": ("Instantané « {id} » introuvable.", "Snapshot “{id}” not found."),
    # L61 : demandes des participants (pause, clarification, main levée)
    "request_not_found": ("Demande « {id} » introuvable.", "Request “{id}” not found."),
    "request_target_not_found": ("Cible introuvable ({kind} « {id} ») : elle a peut-être été retirée du mur ou de l'atelier.",
                                 "Target not found ({kind} “{id}”): it may have been removed from the wall or the workshop."),
    "request_subject_required": ("Une demande de clarification porte sur une cible ou un court texte.",
                                 "A clarification request needs a target or a short text."),
    "request_already_open": ("Vous avez déjà une demande de ce type en cours ({kind}) : annulez-la ou attendez qu'elle soit traitée.",
                             "You already have a request of this kind in progress ({kind}): cancel it or wait until it is handled."),
    "request_limit": ("{max} demandes en cours au plus dans cette séance : patientez un instant.",
                      "{max} requests in progress at most in this session: please wait a moment."),
    "request_rate": ("Trop de demandes en peu de temps ({max} par minute).", "Too many requests in a short time ({max} per minute)."),
    "request_bad_transition": ("Impossible ({action}) : la demande est « {current} ».", "Not possible ({action}): the request is “{current}”."),
    "request_not_author": ("Seul l'auteur de la demande peut l'annuler.", "Only the author of the request can cancel it."),
    "ai_owner_only": ("Seul le propriétaire du projet peut activer ou régler l'IA.", "Only the project owner can turn on or set the AI."),
    "dots_exhausted": ("Plus de gommette pour cette phase ({max} par personne).", "No dot left for this phase ({max} per person)."),
    "already_handed_over": ("« {id} » a déjà été transformé en élément de l'atelier.", "“{id}” has already been turned into a workshop item."),
    "link_ends_not_terms": ("Transformez d'abord en termes du glossaire les cartes reliées par le trait « {id} » : {cards}.",
                            "First turn the cards joined by link “{id}” into glossary terms: {cards}."),
    "link_self": ("Un trait relie deux cartes différentes.", "A link joins two different cards."),
    "link_needs_label": ("Flèche sans verbe : nommez le trait (un verbe, par exemple « est réparé dans ») avant d'en faire une relation.",
                         "Arrow without a verb: name the link (a verb, for instance “is repaired in”) before turning it into a relation."),
    "not_a_candidate": ("Le terme « {id} » n'est pas une relation candidate.", "Term “{id}” is not a relation candidate."),
    "candidate_ends_not_classes": ("Promouvez d'abord « {term} » en classe : une relation relie deux classes.",
                                   "First promote “{term}” as a class: a relation joins two classes."),
    # L58 : fiche de règle et matrice des sources (CONTRACTS §22.1)
    "bad_rule_code": ("Identifiant de règle invalide « {value} » : lettres, chiffres, point, tiret ou souligné.",
                      "Invalid rule ID “{value}”: letters, digits, dot, hyphen or underscore."),
    "duplicate_rule_code": ("L'identifiant de règle « {rule_code} » est déjà pris.", "Rule ID “{rule_code}” is already taken."),
    "bad_level_id": ("Identifiant de niveau invalide « {value} » : minuscules, chiffres, tiret ou souligné.",
                     "Invalid level id “{value}”: lowercase letters, digits, hyphen or underscore."),
    "duplicate_level": ("Le niveau « {value} » est en double.", "Level “{value}” is listed twice."),
    "classification_in_use": ("Le niveau « {value} » est encore utilisé par une fiche ou la matrice des sources : changez-les d'abord.",
                              "Level “{value}” is still used by a rule sheet or the source matrix: change them first."),
    "rule_logic_incomplete": ("Fiche « {id} » : complétez d'abord la logique (SI et ALORS) pour obtenir un brouillon.",
                              "Sheet “{id}”: complete the logic first (IF and THEN) to get a draft."),
    "merge_promoted": ("« {term} » est déjà promu dans le modèle : fusionnez dans l'autre sens, ou annulez d'abord la promotion.",
                       "“{term}” is already promoted in the model: merge the other way round, or undo the promotion first."),
    # L58 : astuces de l'animateur et rôles de Krakie avec IA (CONTRACTS §22.2)
    "tips_rate": ("Trop de demandes d'astuces d'affilée ({max} par minute au plus) : patientez un instant.",
                  "Too many tip requests in a row ({max} per minute at most): wait a moment."),
    "tip_not_found": ("Astuce « {id} » inconnue.", "Unknown tip “{id}”."),
    "ai_disabled": ("Les rôles de Krakie avec IA sont éteints pour ce projet : le BA peut les activer dans les réglages de l'atelier. Rien n'a été envoyé.",
                    "Krakie's AI roles are off for this project: the BA can turn them on in the workshop settings. Nothing was sent."),
    "ai_busy": ("Krakie (IA) travaille déjà sur ce projet : attendez sa réponse.", "Krakie (AI) is already working on this project: wait for its answer."),
    "ai_rate": ("Trop de demandes à Krakie (IA) ({max} par minute au plus pour le projet) : patientez un instant.",
                "Too many requests to Krakie (AI) ({max} per minute at most for the project): wait a moment."),
    "ai_daily": ("Plafond quotidien de Krakie (IA) atteint pour ce projet ({max} demandes par jour) : reprenez demain.",
                 "Krakie (AI) daily cap reached for this project ({max} requests per day): try again tomorrow."),
    "ai_nothing_to_send": ("Rien à proposer pour « {role} » : aucune donnée de l'atelier à traiter. Rien n'a été envoyé.",
                           "Nothing to propose for “{role}”: no workshop data to work on. Nothing was sent."),
    "ai_provider_unavailable": ("Fournisseur de modèle indisponible : {detail}", "Model provider unavailable: {detail}"),
    "ai_provider_error": ("Krakie (IA) n'a pas pu répondre : {detail}", "Krakie (AI) could not answer: {detail}"),
    "disagreement_not_found": ("Désaccord « {id} » introuvable.", "Disagreement “{id}” not found."),
    "duplicate_disagreement": ("Ce désaccord est déjà signalé et encore ouvert (« {id} »).", "This disagreement is already reported and still open (“{id}”)."),
    "disagreement_mismatch": ("Le désaccord « {id} » ne porte pas sur ces termes, ou il est déjà tranché.",
                              "Disagreement “{id}” is not about these terms, or it is already settled."),
    "data_source_not_found": ("Ligne « {id} » introuvable dans la matrice des sources.", "Line “{id}” not found in the source matrix."),
}

WHAT = {"sessions": ("séances", "sessions"), "glossary": ("termes", "terms"), "questions": ("questions", "questions"),
        "open_points": ("points ouverts", "open points"), "rules": ("règles", "rules"), "data_sources": ("lignes de la matrice des sources", "source matrix lines"), "participants": ("participants", "participants")}

# L58 : avertissements du brouillon SHACL / SPARQL d'une fiche de règle (toujours « à relire »)
RULECARD_WARNINGS = {
    "entity_guessed": ("« {name} » n'est pas une classe du modèle : IRI supposée {iri}.", "“{name}” is not a class of the model: guessed IRI {iri}."),
    "attribute_guessed": ("« {name} » n'est pas une propriété du modèle : IRI supposée {iri}.",
                          "“{name}” is not a property of the model: guessed IRI {iri}."),
    "path_guessed": ("Aucune relation du modèle ne relie « {source} » à « {target} » : chemin à écrire.",
                     "No relation of the model joins “{source}” to “{target}”: path to write."),
    "severity_default": ("Sévérité non renseignée : sh:Warning par défaut.", "Severity not set: sh:Warning by default."),
}

# L64 (SRC-06, D-L64-02) : portée d'une règle, raisons de la valeur suggérée et lieu d'exécution conseillé
SCOPE_REASONS = {
    "logic_incomplete": ("Logique SI / ALORS incomplète : pas de suggestion.", "IF / THEN logic incomplete: no suggestion."),
    "derives_value": ("ALORS « devient » calcule une valeur : règle métier (inférence).", "THEN “becomes” derives a value: business rule (inference)."),
    "compares_values": ("Une condition compare une valeur : règle métier.", "A condition compares a value: business rule."),
    "several_entities": ("Les clauses portent sur plusieurs entités : règle métier.", "The clauses are about several entities: business rule."),
    "shape_only": ("Présence, liste ou valeur fixe sur une seule entité : règle structurelle.",
                   "Presence, list or fixed value on one entity: structural rule."),
    "two_sources": ("Condition et action viennent de deux sources différentes : il faut le graphe déjà chargé.",
                    "Condition and action come from two different sources: the graph already loaded is needed."),
    "one_source": ("Condition et action viennent de la même source : le lot en mémoire suffit.",
                   "Condition and action come from the same source: the batch in memory is enough."),
    "sources_unknown": ("Sources non renseignées : le lot en mémoire par défaut, à confirmer.",
                        "Sources not filled in: the batch in memory by default, to confirm."),
    "links_after_link": ("Plusieurs entités du même lot : le connecteur contrôle les liens après les Link.",
                         "Several entities of the same batch: the connector checks links after the links are made."),
}
SCOPE_RUNS_IN = {
    "connector": ("Dans le connecteur, au chargement du lot (Curiosity : contrôles de propriétés à l'ajout, liens et cardinalités après les Link).",
                  "In the connector, while the batch loads (Curiosity: property checks when a node is added, links and cardinalities after the links)."),
    "post_load_query": ("Par requête après chargement, sur le graphe complet (API de requête Curiosity : À VÉRIFIER ; Neo4j : Cypher de validation).",
                        "By a query after loading, on the whole graph (Curiosity query API: TO BE CHECKED; Neo4j: validation Cypher)."),
}
SCOPE_RUNS_IN_SHORT = {
    "connector": ("dans le connecteur, au chargement du lot", "in the connector, while the batch loads"),
    "post_load_query": ("par requête après chargement (API de requête Curiosity : À VÉRIFIER)",
                        "by a query after loading (Curiosity query API: TO BE CHECKED)"),
}
SCOPE_LABELS = {"structural": ("structurelle", "structural"), "business": ("métier", "business"),
                "batch": ("le lot en mémoire suffit", "the batch in memory is enough"),
                "loaded_graph": ("il faut le graphe déjà chargé", "the graph already loaded is needed")}

# L58 : rôles des participants du framework Data Therapy, questions d'or du test « passeport ou tampon »
FRAMEWORK_ROLE_LABELS = {"domain_expert": ("Expert métier", "Domain expert"), "data_owner": ("Responsable des données ou du processus", "Data / process owner"),
                         "neophyte": ("Néophyte", "Neophyte"), "semantic_bridge": ("Pont sémantique", "Semantic bridge"),
                         "facilitator": ("Animateur", "Facilitator")}
GRANULARITY_QUESTIONS = {
    "lifecycle": ("Cette chose a-t-elle son propre cycle de vie ou son historique ?", "Does this thing have its own life cycle or history?"),
    "independent_links": ("Peut-elle se relier à plusieurs autres choses de façon indépendante ?", "Can it link to several other things independently?"),
}

# L58 : libellés par défaut des niveaux de classification (liste neutre, configurable par projet)
CLASSIFICATION_LABELS = {"public": ("Public", "Public"), "internal": ("Interne", "Internal"),
                         "confidential": ("Confidentiel", "Confidential"), "restricted": ("Restreint", "Restricted")}

WORKSHOP_NAME = ("Data Therapy", "Data Therapy")   # D-L58-03 : nom de l'atelier (identifiants techniques « workshop » inchangés)

PHASE_LABELS = {"framing": ("Cadrage", "Framing"),
                "discovery": ("1 · Découverte et glossaire", "1 · Discovery & Glossary"),
                "draft_modeling": ("2 · Modélisation au brouillon", "2 · Draft modeling"),
                "source_mapping": ("3 · Des sources aux concepts", "3 · Source-to-Concept mapping"),
                "rules_capture": ("4 · Capture des règles métier", "4 · Business Rules Capture"),
                "wrap_up": ("Restitution", "Wrap-up")}

# L58 : remarques déterministes de Krakie (rôles sans IA, signaux d'alerte, animateur). Vocabulaire métier seulement.
KRAKIE: dict[str, tuple[str, str]] = {
    "dup_terms": ("« {a} » et « {b} » semblent être le même terme du glossaire.", "“{a}” and “{b}” look like the same glossary term."),
    "dup_notes": ("Deux post-it disent la même chose : « {a} » et « {b} ».", "Two sticky notes say the same thing: “{a}” and “{b}”."),
    "two_words": ("Deux mots pour la même chose ? « {a} » cite « {b} » comme synonyme, qui est aussi un terme.",
                  "Two words for the same thing? “{a}” lists “{b}” as a synonym, which is also a term."),
    "uncovered": ("{n} question(s) ne trouvent encore aucun élément du modèle.", "{n} question(s) find no element of the model yet."),
    "groups_not_terms": ("{n} groupe(s) du tableau ne sont pas encore devenus des termes.", "{n} board group(s) have not become terms yet."),
    "overrun": ("La phase dépasse le temps prévu d'environ {min} min.", "The phase is about {min} min over its planned time."),
    "break": ("Cela fait {every} min de travail : une pause de {minutes} min ?", "{every} minutes of work: a {minutes}-minute break?"),
    "arrow_without_verb": ("Flèche sans verbe : que fait l'un à l'autre ? Nommez le trait par un verbe.",
                           "Arrow without a verb: what does one do to the other? Name the link with a verb."),
    "catch_all_object": ("« {name} » ressemble à un objet fourre-tout ({n} post-it) : peut-on le découper ?",
                         "“{name}” looks like a catch-all object ({n} notes): can it be split?"),
    "phantom_entity": ("« {name} » est porté au modèle sans cycle de vie : change-t-il vraiment, ou est-ce un attribut d'autre chose ?",
                       "“{name}” is in the model without a life cycle: does it really change, or is it an attribute of something else?"),
    "technical_jargon": ("Jargon technique repéré (« {example} ») : quel mot le métier emploie-t-il ?",
                         "Technical jargon spotted (“{example}”): which word does the business use?"),
    "spreadsheet_syndrome": ("On parle du tableur (« {example} ») : de quelle chose métier s'agit-il ?",
                             "The spreadsheet is talking (“{example}”): which business thing is it?"),
    "how_not_what": ("« {example} » décrit le comment : quel est le quoi ?", "“{example}” describes the how: what is the what?"),
    "missing_pivot": ("Pivot manquant : {rules} règle(s) sans source vérifiable (Data Gap), {sources} ligne(s) de la matrice sans identifiant pivot.",
                      "Missing pivot: {rules} rule(s) with no verifiable source (Data Gap), {sources} source matrix line(s) with no pivot identifier."),
    "everything_critical": ("Tout est critique ? Les {n} fiches notées le sont toutes : quel est le risque réel de chacune ?",
                            "Everything is critical? All {n} rated sheets are: what is the actual risk of each one?"),
    "relaunch": ("{name} ne s'est pas encore exprimé dans cette phase : on lui demande son avis ?",
                 "{name} has not spoken yet in this phase: shall we ask for their view?"),
    "round_table": ("Aucun post-it dans cette phase depuis 5 min : un tour de table ?", "No sticky note in this phase for 5 min: a round table?"),
    "pace": ("Il reste environ {min} min dans cette phase.", "About {min} min left in this phase."),
}

# L58 : les neuf astuces du framework (titre, question ou geste à proposer), formulées génériquement.
TIPS: dict[str, tuple[tuple[str, str], tuple[str, str]]] = {
    "passport": (("Passeport ou tampon", "Passport or stamp"),
                 ("Cette chose existe-t-elle seule, avec sa propre vie et son historique (un passeport), ou décrit-elle seulement autre chose (un tampon dans le passeport) ?",
                  "Does this thing exist on its own, with its own life cycle and history (a passport), or does it only describe something else (a stamp inside the passport)?")),
    "newcomer": (("La règle du nouveau venu", "The newcomer rule"),
                 ("Comment l'expliqueriez-vous à quelqu'un qui arrive aujourd'hui dans le service ?",
                  "How would you explain it to someone on their first day in the department?")),
    "naive_question": (("La question naïve", "The naive question"),
                       ("Ne jouez pas l'expert : posez une question simple, par exemple « Cette chose peut-elle exister sans l'autre ? »",
                        "Don't play the expert: ask a simple question, for instance “Can this thing exist without the other one?”")),
    "reverse_reading": (("La lecture à l'envers", "The reverse-reading test"),
                        ("Lisez la relation dans l'autre sens : un même élément d'arrivée peut-il être relié à plusieurs éléments de départ ?",
                         "Read the relationship backwards: can one target item be linked to several source items?")),
    "magic_question": (("La question magique", "The magic question"),
                       ("Qu'est-ce qui vous fait dire, sans même y réfléchir, qu'un cas est urgent ou bloquant ?",
                        "What makes you say, without even thinking, that a case is urgent or blocking?")),
    "sentence_test": (("Le test de la phrase", "The sentence test"),
                      ("Chaque trait doit se lire comme une phrase : sujet, verbe, objet. Si la phrase sonne faux à voix haute, le modèle est faux.",
                       "Every link must read as a sentence: subject, verb, object. If it sounds wrong out loud, the model is wrong.")),
    "synonyms_30s": (("La règle des 30 secondes", "The 30-second rule for synonyms"),
                     ("Si le débat sur un mot dure plus de 30 secondes, posez les deux mots au tableau et votez pour celui des documents officiels.",
                      "If the debate on a word lasts more than 30 seconds, put both words on the board and vote for the one used in the official documents.")),
    "brain_break": (("La pause de 45 minutes", "The 45-minute brain break"),
                    ("Ce travail demande beaucoup de concentration : faites une pause de 5 minutes avant de continuer.",
                     "This work is demanding: take a 5-minute break before going on.")),
    "circles_first": (("D'abord les cercles, ensuite les attributs", "Circles first, attributes later"),
                      ("Mettez-vous d'accord sur les grandes choses du métier avant de lister leurs caractéristiques.",
                       "Agree on the main business things before listing their characteristics.")),
    "clarification_waiting": (("Une clarification attend", "A clarification is waiting"),
                              ("Une demande de clarification attend depuis plus de 3 minutes : prenez-la maintenant, ou dites quand vous y reviendrez.",
                               "A clarification request has been waiting for more than 3 minutes: take it now, or say when you will come back to it.")),
}

REMOVED_PHASE = ("Phase retirée", "Removed phase")
AGENDA_TEMPLATE_LABELS = {"full": ("Atelier complet", "Full workshop"), "concept_mapping": ("Cartographie des concepts", "Concept mapping"),
                          "express": ("Express", "Express")}
SESSION_STATUS_LABELS = {"live": ("en cours", "live"), "paused": ("en pause", "paused"), "closed": ("close", "closed")}

# L58 (§22.2) : rôles de Krakie avec IA et signature de leurs propositions.
AI_SIGNATURE = ("proposé par Krakie (IA)", "proposed by Krakie (AI)")
AI_ROLE_LABELS = {"definitions": ("Proposer des définitions", "Suggest definitions"),
                  "what_if": ("Questions « et si ? »", "“What if?” questions"),
                  "notes": ("Post-it manquants", "Missing sticky notes"),
                  "summary_draft": ("Brouillon de synthèse", "Summary draft")}

# Pourquoi l'astuce est proposée maintenant (poste du scribe seulement : peut citer un prénom ou un terme).
TIP_TRIGGERS: dict[str, tuple[str, str]] = {
    "break_due": ("{every} min de travail cumulé.", "{every} minutes of work in a row."),
    "phase_overrun": ("La phase dépasse le temps prévu d'environ {min} min.", "The phase is about {min} min over its planned time."),
    "participant_silent": ("{name} n'a encore rien posé dans cette phase.", "{name} has not posted anything in this phase yet."),
    "two_words": ("« {a} » et « {b} » : deux mots pour la même chose ?", "“{a}” and “{b}”: two words for the same thing?"),
    "duplicate_terms": ("« {a} » et « {b} » semblent être le même terme.", "“{a}” and “{b}” look like the same term."),
    "arrow_without_verb": ("{n} trait(s) sans verbe sur le tableau.", "{n} link(s) without a verb on the board."),
    "term_granularity_open": ("« {term} » (et {n} terme(s) en tout) : passeport ou tampon pas encore décidé.",
                              "“{term}” ({n} term(s) in all): passport or stamp not decided yet."),
    "attributes_first": ("{attrs} tampon(s) pour {concepts} passeport(s) : les attributs arrivent avant les concepts.",
                         "{attrs} stamp(s) for {concepts} passport(s): attributes come before concepts."),
    "rule_statement_long": ("{n} énoncé(s) de règle de plus de {words} mots.", "{n} rule statement(s) longer than {words} words."),
    "term_without_definition": ("« {term} » (et {n} terme(s) en tout) n'a pas encore de définition.",
                                "“{term}” ({n} term(s) in all) has no definition yet."),
    "link_to_check": ("Trait « {label} » à vérifier dans l'autre sens.", "Link “{label}” to check the other way round."),
    "clarification_open": ("{n} demande(s) de clarification en attente depuis plus de {min} min.",
                           "{n} clarification request(s) waiting for more than {min} min."),
    "few_rules": ("{n} règle(s) capturée(s) sur les {goal} visées.", "{n} rule(s) captured out of the {goal} aimed for."),
}

KIND_LABELS = {"class": ("classe", "class"), "attribute": ("attribut", "attribute"), "relation": ("relation", "relation"),
               "enum_value": ("valeur d'énumération", "enumeration value"), "link": ("lien", "link")}


def text(code: str, lang: str = "fr", **params: Any) -> str:
    fr, en = MESSAGES[code]
    tpl = en if lang == "en" else fr
    try:
        return tpl.format(**params)
    except (KeyError, IndexError):
        return tpl
