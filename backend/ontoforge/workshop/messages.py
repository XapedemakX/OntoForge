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
    "board_other_session": ("L'élément « {id} » appartient à une autre séance.", "Item “{id}” belongs to another session."),
    "note_not_found": ("Post-it « {id} » introuvable.", "Sticky note “{id}” not found."),
    "group_not_found": ("Groupe « {id} » introuvable.", "Group “{id}” not found."),
    "link_not_found": ("Trait « {id} » introuvable.", "Link “{id}” not found."),
    "dot_not_found": ("Gommette « {id} » introuvable.", "Dot “{id}” not found."),
    "note_decided": ("Le post-it « {id} » n'est pas dans le bac en attente.", "Sticky note “{id}” is not in the pending bin."),
    "note_not_on_wall": ("Le post-it « {id} » n'est pas au mur.", "Sticky note “{id}” is not on the wall."),
    "link_same_group": ("Un trait relie deux groupes différents.", "A link joins two different groups."),
    "duplicate_link": ("Ce trait existe déjà entre ces deux groupes.", "This link already exists between these two groups."),
    "dots_exhausted": ("Plus de gommette pour cette phase ({max} par personne).", "No dot left for this phase ({max} per person)."),
    "already_handed_over": ("« {id} » a déjà été transformé en élément de l'atelier.", "“{id}” has already been turned into a workshop item."),
    "link_ends_not_terms": ("Transformez d'abord les deux groupes reliés par le trait « {id} » en termes du glossaire.",
                            "First turn both groups joined by link “{id}” into glossary terms."),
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
    "phantom_entity": ("« {name} » n'a aucun post-it : existe-t-il vraiment pour le métier ?",
                       "“{name}” has no sticky note: does it really exist for the business?"),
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

KIND_LABELS = {"class": ("classe", "class"), "attribute": ("attribut", "attribute"), "relation": ("relation", "relation"),
               "enum_value": ("valeur d'énumération", "enumeration value"), "link": ("lien", "link")}


def text(code: str, lang: str = "fr", **params: Any) -> str:
    fr, en = MESSAGES[code]
    tpl = en if lang == "en" else fr
    try:
        return tpl.format(**params)
    except (KeyError, IndexError):
        return tpl
