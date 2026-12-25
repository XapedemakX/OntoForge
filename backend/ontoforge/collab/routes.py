"""Table exhaustive des routes qui portent un identifiant de projet : (méthode, modèle de chemin) -> (niveau, action du journal).

Niveaux : ``read`` (propriétaire, éditeur, lecteur), ``write`` (propriétaire, éditeur), ``owner`` (propriétaire seul).
Une route avec ``{pid}`` absente de cette table est refusée (403) : le cloisonnement échoue fermé.
``tests/test_collab.py::test_every_route_is_classified`` parcourt toutes les routes de
l'application et échoue si l'une n'est ni classée ici, ni déclarée sans projet (ci-dessous).
"""
from __future__ import annotations

P = "/api/projects/{pid}"
R, W, O = "read", "write", "owner"
C = "contribute"   # L56 : lecture du projet + écriture dans la seule file de contributions de l'atelier (fichier annexe, jamais project.json)

ROUTES: dict[tuple[str, str], tuple[str, str]] = {
    ("GET", P): (R, ""), ("PUT", P): (W, "project"), ("DELETE", P): (O, "delete"),
    ("POST", P + "/import"): (W, "import"), ("PUT", P + "/onto"): (W, "ontology"), ("PUT", P + "/shapes"): (W, "shapes"),
    ("PUT", P + "/mapping-options"): (W, "project"),  # L64 : options de mapping (journal : modification du projet)
    ("POST", P + "/dsl"): (W, "ontology"),
    # L48 : import déterministe SQL / CSV / JSON Schema ; l'aperçu est réservé à qui peut écrire (même contrat que l'import)
    ("POST", P + "/import/schema/preview"): (W, ""), ("POST", P + "/import/schema/apply"): (W, "import"),
    ("GET", P + "/export.krk"): (R, ""),   # L59 : archive complète .krk ; un lecteur reçoit ce qu'il voit (CONTRACTS §23)
    ("GET", P + "/export/ontology"): (R, ""), ("GET", P + "/export/shapes"): (R, ""),
    ("GET", P + "/conformance"): (R, ""), ("POST", P + "/reason"): (R, ""),
    ("POST", P + "/shacl/generate"): (W, "shapes"), ("POST", P + "/shacl/validate"): (R, ""),
    ("POST", P + "/analyze"): (R, ""), ("PUT", P + "/decisions/{target}"): (W, "decisions"),
    ("POST", P + "/decisions/{target}/accept-recommended"): (W, "decisions"),
    ("POST", P + "/decisions/{target}/branch"): (W, "decisions"),   # L47 : arbitrage par racine de hiérarchie
    ("GET", P + "/generate/{target}/ogs"): (R, ""),   # L78 : export OGS (lecture seule, ni projet ni historique : ouvert au lecteur)
    ("GET", P + "/justification/{target}"): (R, ""),   # L47 : dossier de justification (lecture seule, ouvert au lecteur)
    # L42 (D-L42-01) : générer écrit l'historique (generations.json) : éditeur et propriétaire seulement ; le lecteur consulte l'historique
    ("GET", P + "/generate/{target}"): (W, "generate"), ("GET", P + "/generations"): (R, ""), ("GET", P + "/generate/{target}/zip"): (W, "generate"),
    ("POST", P + "/queries/translate"): (R, ""), ("GET", P + "/queries/competency"): (R, ""),
    ("POST", P + "/ops"): (W, "ontology"), ("GET", P + "/ops/history"): (R, ""),
    ("POST", P + "/ops/undo"): (W, "ontology"), ("POST", P + "/ops/redo"): (W, "ontology"), ("GET", P + "/graph"): (R, ""),
    ("GET", P + "/perimeters"): (R, ""), ("POST", P + "/perimeters"): (W, "perimeters"), ("PUT", P + "/perimeters/active"): (W, "perimeters"),
    ("GET", P + "/perimeters/{perimeter_id}"): (R, ""), ("GET", P + "/perimeters/{perimeter_id}/preview"): (R, ""),
    ("PUT", P + "/perimeters/{perimeter_id}"): (W, "perimeters"), ("DELETE", P + "/perimeters/{perimeter_id}"): (W, "perimeters"),
    ("GET", P + "/business-map"): (R, ""), ("PUT", P + "/business-map"): (W, "business_map"),
    ("POST", P + "/business-map/suggest-zones"): (W, "business_map"), ("POST", P + "/business-map/suggest-frames"): (W, "business_map"),
    ("POST", P + "/business-map/layout"): (W, "business_map"),
    ("GET", P + "/files"): (R, ""), ("POST", P + "/files/validate"): (R, ""), ("POST", P + "/files/diff"): (R, ""),
    ("GET", P + "/files/{path:path}"): (R, ""), ("PUT", P + "/files/{path:path}"): (W, "files"),
    ("GET", P + "/query/suggest"): (R, ""), ("POST", P + "/query/build"): (R, ""), ("POST", P + "/query/run"): (R, ""),
    ("GET", P + "/query/values"): (R, ""), ("POST", P + "/query/values"): (R, ""), ("GET", P + "/query/options"): (R, ""),
    ("POST", P + "/query/endpoint-test"): (R, ""), ("POST", P + "/query/nl"): (R, ""),
    ("GET", P + "/query/search/vocab"): (R, ""), ("POST", P + "/query/search/parse"): (R, ""), ("POST", P + "/query/search/live"): (R, ""),  # L65
    # L74 : configuration d'instance (requêtes prédéfinies, endpoints nommés) ; exécution en lecture seule, tracée par la route (« predefined »)
    ("GET", P + "/query/predefined"): (R, ""), ("POST", P + "/query/predefined/{qid}/run"): (R, ""), ("GET", P + "/query/endpoints"): (R, ""),
    ("GET", P + "/query/qgi-config"): (R, ""),
    ("GET", P + "/query/individuals"): (R, ""), ("POST", P + "/query/individuals"): (R, ""),   # L75 : lecture seule, même niveau que /query/run
    ("POST", P + "/query/object"): (R, ""),   # L100 : fiche d'un objet, lecture seule, même niveau que /query/run
    ("POST", P + "/query/akinator/step"): (R, ""),   # L77 : prototype Devinette, lecture seule, même niveau que /query/run
    ("GET", P + "/queries/saved"): (R, ""), ("POST", P + "/queries/saved"): (W, "queries"),
    ("GET", P + "/queries/saved/{qid}"): (R, ""), ("PUT", P + "/queries/saved/{qid}"): (W, "queries"),
    ("DELETE", P + "/queries/saved/{qid}"): (W, "queries"), ("GET", P + "/queries/competency/guided"): (R, ""),
    ("GET", P + "/store/stats"): (R, ""), ("POST", P + "/store/load"): (W, "store"), ("DELETE", P + "/store"): (W, "store"),
    ("POST", P + "/store/validate"): (R, ""),
    ("GET", P + "/versions"): (R, ""), ("PUT", P + "/versions"): (W, "versions"), ("GET", P + "/versions/check"): (R, ""),
    # L49 : versions publiées de l'ontologie (diff SemVer, note de version) et en-tête
    ("GET", P + "/releases"): (R, ""), ("GET", P + "/releases/preview"): (R, ""), ("GET", P + "/releases/{version}"): (R, ""),
    ("POST", P + "/releases"): (W, "release"), ("GET", P + "/metadata"): (R, ""),
    # L40 : partage, présence, activité
    ("GET", P + "/access"): (R, ""), ("POST", P + "/access/members"): (O, ""), ("DELETE", P + "/access/members/{login}"): (R, ""),
    ("POST", P + "/access/transfer"): (O, ""), ("POST", P + "/presence"): (R, ""), ("GET", P + "/activity"): (R, ""),
    # L56 : atelier métier ; lecture pour tout membre (vue projetée), écriture éditeur / propriétaire, et en plus le scribe (409 sinon).
    # La prise de la main n'écrit qu'un fichier annexe : pas d'entrée au journal d'activité (le battement la renouvelle souvent).
    ("GET", P + "/workshop"): (R, ""), ("GET", P + "/workshop/coverage"): (R, ""), ("GET", P + "/workshop/sessions/{sid}/projection"): (R, ""),
    ("POST", P + "/workshop/scribe"): (W, ""), ("DELETE", P + "/workshop/scribe"): (W, ""),
    ("POST", P + "/workshop/sessions"): (W, "workshop"), ("PUT", P + "/workshop/sessions/{sid}"): (W, "workshop"),
    ("POST", P + "/workshop/sessions/{sid}/attach-orphans"): (W, ""),   # L63 : tracé par la route (workshop_attach)
    ("DELETE", P + "/workshop/sessions/{sid}"): (W, "workshop"),
    **{(m, P + "/workshop/" + seg + suffix): (W, "workshop") for seg in ("glossary", "questions", "open-points", "rules", "data-sources")
       for m, suffix in (("POST", ""), ("PUT", "/{item_id}"), ("DELETE", "/{item_id}"))},
    ("POST", P + "/workshop/glossary/{item_id}/promote"): (W, "ontology"),
    ("GET", P + "/workshop/events"): (R, ""),   # flux SSE ou sondage court ; aucune écriture
    # file de contributions : tout membre (lecteur compris) propose, vote, réagit, retire la sienne ; le scribe accepte ou rejette
    ("GET", P + "/workshop/inbox"): (R, ""), ("POST", P + "/workshop/inbox"): (C, ""), ("DELETE", P + "/workshop/inbox/{item_id}"): (C, ""),
    ("POST", P + "/workshop/inbox/{item_id}/accept"): (W, "workshop"), ("POST", P + "/workshop/inbox/{item_id}/reject"): (W, "workshop"),
    # L58 : tableau blanc (fichier annexe workshop-board.json). Post-it et gommettes : tout membre (niveau contribute) ;
    # groupes, traits et décision sur les post-it de Krakie : éditeur ou propriétaire tenant la main.
    ("GET", P + "/workshop/board"): (R, ""), ("GET", P + "/workshop/board/timeline"): (R, ""),
    ("POST", P + "/workshop/board/notes"): (C, ""), ("PUT", P + "/workshop/board/notes/{item_id}"): (C, ""),
    ("DELETE", P + "/workshop/board/notes/{item_id}"): (C, ""),
    ("POST", P + "/workshop/board/notes/{item_id}/accept"): (W, "workshop"), ("POST", P + "/workshop/board/notes/{item_id}/reject"): (W, "workshop"),
    ("POST", P + "/workshop/board/groups"): (W, "workshop"), ("PUT", P + "/workshop/board/groups/{item_id}"): (W, "workshop"),
    ("DELETE", P + "/workshop/board/groups/{item_id}"): (W, "workshop"),
    # L58 : liens nommés entre cartes (post-it ou groupe) : tout membre, comme un post-it ; l'auteur ou le scribe modifie ou retire
    ("POST", P + "/workshop/board/links"): (C, ""), ("PUT", P + "/workshop/board/links/{item_id}"): (C, ""),
    ("DELETE", P + "/workshop/board/links/{item_id}"): (C, ""),
    # passage au modèle : éléments de l'atelier ; la promotion d'une relation candidate écrit l'ontologie (apply_ops)
    ("POST", P + "/workshop/board/groups/{item_id}/to-term"): (W, "workshop"),
    ("POST", P + "/workshop/board/links/{item_id}/to-relation"): (W, "ontology"),
    ("POST", P + "/workshop/board/notes/{item_id}/to-item"): (W, "workshop"),
    ("POST", P + "/workshop/glossary/{item_id}/promote-candidate"): (W, "ontology"),
    # Krakie (D-L57-02/03) : « ton avis ? » depuis le poste du BA ; réglage IA par projet
    ("POST", P + "/workshop/krakie/opinion"): (W, "workshop"), ("PUT", P + "/workshop/settings"): (W, "workshop"),
    # L58 : fiche de règle ; contrôle sans enregistrement ouvert à tout membre (lecture seule)
    ("POST", P + "/workshop/rules/validate"): (R, ""),
    ("GET", P + "/workshop/data-sources/matrix"): (R, ""), ("POST", P + "/workshop/glossary/{item_id}/disagreement"): (W, "workshop"),
    # L58 (revue scout B1) : désaccords signalés, enregistrés dans le projet ; lecture pour tout membre, écriture : scribe
    ("GET", P + "/workshop/disagreements"): (R, ""), ("POST", P + "/workshop/disagreements"): (W, "workshop"),
    ("PUT", P + "/workshop/disagreements/{item_id}"): (W, "workshop"), ("DELETE", P + "/workshop/disagreements/{item_id}"): (W, "workshop"),
    ("GET", P + "/workshop/rules/rulecards"): (R, ""), ("GET", P + "/workshop/rules/drafts"): (R, ""),
    ("GET", P + "/workshop/rules/{item_id}/rulecard"): (R, ""), ("GET", P + "/workshop/rules/{item_id}/draft"): (R, ""),
    ("POST", P + "/workshop/rules/{item_id}/terms"): (W, "workshop"), ("DELETE", P + "/workshop/rules/{item_id}/terms/{term_id}"): (W, "workshop"),
    ("POST", P + "/workshop/board/dots"): (C, ""), ("DELETE", P + "/workshop/board/dots/{item_id}"): (C, ""),
    # L58 (§22.2) : astuces de l'animateur et rôles de Krakie avec IA. Niveau contribute au garde (ni verrou d'écriture du projet ni
    # If-Match : rien n'est écrit dans project.json, et l'appel au modèle ne doit pas bloquer les autres écritures) ; la route exige
    # elle-même le rôle éditeur et la main du scribe (api/workshop.py::_scribe_light).
    ("POST", P + "/workshop/krakie/tips"): (C, ""), ("POST", P + "/workshop/krakie/tips/{item_id}/dismiss"): (C, ""),
    ("POST", P + "/workshop/krakie/ai"): (C, ""),
    # L60 : cycle de vie (option de séance), statut de séance (pause, clôture), instantanés. Les instantanés manuels n'écrivent
    # qu'un fichier annexe (workshop-snapshots.json) : classés contribute, rôle éditeur et main du scribe exigés dans la route.
    ("PUT", P + "/workshop/glossary/{item_id}/lifecycle"): (W, "workshop"), ("DELETE", P + "/workshop/glossary/{item_id}/lifecycle"): (W, "workshop"),
    ("POST", P + "/workshop/sessions/{sid}/pause"): (W, "workshop"), ("POST", P + "/workshop/sessions/{sid}/resume"): (W, "workshop"),
    ("POST", P + "/workshop/sessions/{sid}/close"): (W, "workshop"), ("POST", P + "/workshop/sessions/{sid}/reopen"): (W, "workshop"),
    ("GET", P + "/workshop/sessions/{sid}/snapshots"): (R, ""), ("POST", P + "/workshop/sessions/{sid}/snapshots"): (C, ""),
    ("GET", P + "/workshop/sessions/{sid}/snapshots/{item_id}"): (R, ""), ("DELETE", P + "/workshop/sessions/{sid}/snapshots/{item_id}"): (C, ""),
    # L61 : demandes des participants (fichier annexe workshop-requests.json). Création et annulation : tout membre (contribute) ;
    # actions du scribe : contribute au garde, rôle éditeur et main du scribe exigés dans la route ; pause de séance depuis une
    # demande : écriture (project.json change), comme POST …/sessions/{sid}/pause.
    ("GET", P + "/workshop/requests"): (R, ""), ("POST", P + "/workshop/requests"): (C, ""),
    ("DELETE", P + "/workshop/requests/{item_id}"): (C, ""),
    **{("POST", P + "/workshop/requests/{item_id}/" + a): (C, "") for a in ("acknowledge", "done", "dismiss", "give-floor")},
    ("POST", P + "/workshop/requests/{item_id}/pause-session"): (W, "workshop"),
}

# Routes dont l'identifiant de projet est dans le corps JSON (assistant) : le handler appelle ``access.enforce`` / ``load_project``.
BODY_PROJECT_ROUTES: dict[tuple[str, str], str] = {
    ("POST", "/api/assistant/shapes"): R, ("POST", "/api/assistant/explain"): R, ("POST", "/api/assistant/chat"): R,
    ("POST", "/api/assistant/shapes/apply"): W, ("POST", "/api/assistant/document/draft"): R,
}

# Routes sans projet : ouvertes à tout compte connecté (les réglages, eux, sont réservés aux administrateurs en écriture).
NO_PROJECT: set[tuple[str, str]] = {
    ("GET", "/api/health"), ("GET", "/api/features/akinator"), ("GET", "/api/features/krakie-unique"), ("GET", "/api/features/custom-llm"), ("GET", "/api/samples"), ("GET", "/api/standards"), ("GET", "/api/icons"),
    ("GET", "/api/auth/session"), ("POST", "/api/auth/login"), ("POST", "/api/auth/logout"),
    ("POST", "/api/auth/password"), ("PUT", "/api/auth/preferences"),   # L42 : le garde d'authentification les laisse passer, ils contrôlent la session eux-mêmes
    ("GET", "/api/projects"), ("POST", "/api/projects"),
    ("POST", "/api/projects/import-krk"),   # L59 : crée toujours un NOUVEAU projet, propriété de l'importeur
    ("POST", "/api/import/schema/preview"),   # L48 : calcul pur, aucun projet touché ; sert l'écran Projets avant la création
    ("POST", "/api/import/schema/preview"),   # L48 : calcul pur, aucun projet touché ; sert l'écran Projets avant la création
    ("GET", "/api/assistant/status"), ("POST", "/api/assistant/draft"), ("POST", "/api/assistant/upload"),
    ("GET", "/api/assistant/document/demo"), ("POST", "/api/assistant/document/upload"), ("POST", "/api/assistant/document/estimate"),
}

SETTINGS_PREFIX = "/api/settings"
ADMIN_PREFIX = "/api/admin"   # L42 : toutes les routes d'administration des comptes (administrateurs seulement, 403 admin_only)


def is_settings_write(method: str, path: str) -> bool:
    """Toute écriture sous /api/settings, et les routes de test (elles utilisent les secrets enregistrés), sont réservées aux administrateurs."""
    return (path == SETTINGS_PREFIX or path.startswith(SETTINGS_PREFIX + "/")) and (method not in ("GET", "HEAD", "OPTIONS") or False)


def classify(method: str, template: str) -> tuple[str, str] | None:
    return ROUTES.get(("GET" if method == "HEAD" else method, template))
