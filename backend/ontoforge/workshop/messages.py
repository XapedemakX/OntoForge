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
}

WHAT = {"sessions": ("séances", "sessions"), "glossary": ("termes", "terms"), "questions": ("questions", "questions"),
        "open_points": ("points ouverts", "open points"), "rules": ("règles", "rules"), "participants": ("participants", "participants")}

PHASE_LABELS = {"framing": ("Cadrage et objectifs", "Framing and goals"), "glossary": ("Glossaire et définitions", "Glossary and definitions"),
                "use_cases": ("Cas d'usage et questions", "Use cases and questions"), "entities": ("Les choses et leurs liens", "Things and their links"),
                "examples": ("Exemples et contre-exemples", "Examples and counter-examples"), "rules": ("Règles et contraintes", "Rules and constraints"),
                "prioritization": ("Priorisation", "Prioritisation"), "wrap_up": ("Restitution", "Wrap-up")}

KIND_LABELS = {"class": ("classe", "class"), "attribute": ("attribut", "attribute"), "relation": ("relation", "relation"),
               "enum_value": ("valeur d'énumération", "enumeration value"), "link": ("lien", "link")}


def text(code: str, lang: str = "fr", **params: Any) -> str:
    fr, en = MESSAGES[code]
    tpl = en if lang == "en" else fr
    try:
        return tpl.format(**params)
    except (KeyError, IndexError):
        return tpl
