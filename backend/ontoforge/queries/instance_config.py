"""Configuration d'instance du requêtage (L74) : requêtes prédéfinies et endpoints nommés lus dans un fichier YAML ou JSON.

Emplacement : ``ONTOFORGE_QUERY_CONFIG`` (chemin du fichier), sinon ``$ONTOFORGE_DATA/query-config.yaml`` (puis ``.yml``, ``.json``).
Fichier absent : configuration vide, l'écran Requêtes se comporte exactement comme avant L74.

Contenu (contrat QGI 0.2.0, ``qgi/contracts/config.schema.json`` pour les clés communes) :

- ``contract_version`` ;
- ``predefined_queries`` : document ``predefined-queries.schema.json`` en ligne, ou nom d'un fichier voisin (JSON ou YAML, même dossier ou
  sous-dossier, jamais ``..`` ni chemin absolu ni URL) ;
- ``endpoints``, ``default_endpoint``, ``endpoint_policy`` (``config.schema.json``) ; ``endpoints`` absent = un seul endpoint implicite,
  le triplestore du projet (``kind: host``, ``provider: ontoforge``) ;
- ``predefined_access`` (extension OntoForge, hors contrat QGI) : ``{id de requête: {projects: [identifiant de projet], roles: [reader|editor|owner]}}`` ;
  jamais le nom d'un projet (revue S-02) ;
- ``endpoint_access`` (extension OntoForge) : ``{id d'endpoint: {free_sparql: bool, projects: [identifiant], roles: [...]}}`` : requêtes
  libres (SPARQL ou arbre par ``POST /query/run`` + ``config_endpoint``). Défaut sûr (revue S-03) : refusées sur un endpoint qui porte un
  ``auth_ref`` (son identifiant serveur ne sert alors qu'aux requêtes prédéfinies), permises sinon ; ``free_sparql: true`` les ouvre,
  ``projects`` / ``roles`` les restreignent. Les requêtes prédéfinies suivent ``predefined_access``.

Validation stricte, sans jamais empêcher l'instance de démarrer : une entrée invalide (requête, endpoint, règle d'accès) est IGNORÉE et
un avertissement ``{path, line, message}`` est gardé pour l'administration (``/api/admin/query-config``). Un fichier illisible donne une
configuration vide et un avertissement. Le YAML est lu sans alias (``*ref``), sans étiquette d'objet et sans conversion de dates.

Secrets : jamais dans ce fichier. ``auth_ref`` est un NOM résolu côté serveur (``resolve_auth``) depuis l'environnement, où Cloud Run
expose les secrets de Secret Manager (``--set-secrets``) : ``ONTOFORGE_ENDPOINT_AUTH_<NOM>`` (lettres en majuscules, autres caractères
remplacés par ``_``) ou ``ONTOFORGE_ENDPOINT_AUTH_<NOM>_FILE`` (fichier monté). Valeur : ``bearer:<jeton>`` ou ``basic:<identifiant>:<mot
de passe>``. Un endpoint dont l'``auth_ref`` ne se résout pas est ignoré (échec fermé). La valeur n'est jamais renvoyée ni journalisée.
"""
from __future__ import annotations

import copy
import json
import logging
import os
import re
import threading
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlsplit

import yaml

from .. import netguard
from . import predefined, schema_lite

log = logging.getLogger("ontoforge.queries.config")

ENV_PATH = "ONTOFORGE_QUERY_CONFIG"
DEFAULT_NAMES = ("query-config.yaml", "query-config.yml", "query-config.json")
MAX_FILE_BYTES = predefined.MAX_FILE_BYTES          # 256 Kio par fichier (contrat)
MAX_QUERIES = 200
HOST_PROVIDERS = {"ontoforge": "triplestore du projet"}   # exécuteurs « host » connus d'OntoForge
ROLES = ("reader", "editor", "owner")
# Revue S-14 : en-têtes que seul le client HTTP du serveur pose (cadrage, hôte, encodage) ; refusés en plus de la liste du contrat.
FORBIDDEN_HEADERS = {"host", "content-length", "transfer-encoding", "connection", "keep-alive", "expect", "upgrade", "proxy-connection",
                     "te", "trailer", "accept-encoding", "content-encoding", "content-type", "forwarded", "x-forwarded-for",
                     "x-forwarded-host", "x-forwarded-proto", "x-real-ip"}
TOP_KEYS = {"contract_version", "predefined_queries", "endpoints", "default_endpoint", "endpoint_policy", "predefined_access", "endpoint_access"}
_REF = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_./-]{0,199}\Z")
_AUTH_REF = re.compile(r"^[A-Za-z][A-Za-z0-9_.-]{0,63}\Z")
IMPLICIT_ENDPOINT = {"id": "project-store", "labels": {"fr": "Triplestore du projet", "en": "Project triplestore"}, "kind": "host",
                     "provider": "ontoforge"}


def _env_num(name: str, default: float, lo: float, hi: float) -> float:
    try:
        return min(hi, max(lo, float(os.environ.get(name, default))))
    except ValueError:
        return default


def server_max_rows() -> int:
    """Plafond de lignes imposé par le serveur à tout endpoint nommé (``ONTOFORGE_QUERY_MAX_ROWS``, 1000 par défaut, 5000 au plus)."""
    return int(_env_num("ONTOFORGE_QUERY_MAX_ROWS", 1000, 1, 5000))


def server_max_timeout() -> float:
    """Délai maximal d'une exécution (``ONTOFORGE_QUERY_MAX_TIMEOUT_S``, 30 s par défaut, 1 à 300)."""
    return _env_num("ONTOFORGE_QUERY_MAX_TIMEOUT_S", 30, 1, 300)


def endpoint_concurrency() -> int:
    """Appels simultanés au plus vers un même endpoint HTTP nommé (``ONTOFORGE_QUERY_ENDPOINT_CONCURRENCY``, 4 par défaut, 1 à 16) ;
    au-delà : 503 immédiat avec ``Retry-After`` (revue S-07 : un endpoint lent ne doit pas prendre tous les fils du serveur)."""
    return int(_env_num("ONTOFORGE_QUERY_ENDPOINT_CONCURRENCY", 4, 1, 16))


def server_max_response_bytes() -> int:
    """Taille maximale d'une réponse d'endpoint HTTP (``ONTOFORGE_QUERY_MAX_RESPONSE_MB``, 8 Mo par défaut, 1 à 64)."""
    return int(_env_num("ONTOFORGE_QUERY_MAX_RESPONSE_MB", 8, 1, 64) * 1024 * 1024)


# ---------------------------------------------------------------------------------------------- structures

@dataclass(frozen=True)
class Notice:
    """Avertissement de chargement : chemin JSON dans le fichier (et ligne quand elle est connue), message en français."""
    path: str
    message: str
    line: Optional[int] = None
    file: str = ""

    def public(self) -> dict[str, Any]:
        return {"path": self.path, "line": self.line, "message": self.message, "file": self.file}


@dataclass(frozen=True)
class NamedEndpoint:
    id: str
    labels: dict[str, str]
    kind: str                       # sparql-http | host
    url: Optional[str] = None
    method: str = "POST"
    headers: dict[str, str] = field(default_factory=dict)
    timeout_s: float = 30.0
    max_rows: int = 1000
    auth_ref: Optional[str] = None
    provider: Optional[str] = None

    def public(self, lang: str) -> dict[str, Any]:
        """Vue navigateur : ni URL, ni hôte, ni nom de secret."""
        return {"id": self.id, "label": pick(self.labels, lang), "labels": dict(self.labels), "kind": self.kind}

    def admin(self, lang: str) -> dict[str, Any]:
        """Vue administrateur : hôte (pas le chemin), nom de l'identifiant et sa présence, jamais sa valeur."""
        return {**self.public(lang), "host": (urlsplit(self.url).hostname if self.url else None), "provider": self.provider,
                "method": self.method if self.kind == "sparql-http" else None, "timeout_s": self.timeout_s, "max_rows": self.max_rows,
                "auth_ref": self.auth_ref, "auth_resolved": (resolve_auth(self.auth_ref) is not None) if self.auth_ref else None}


@dataclass(frozen=True)
class InstanceConfig:
    present: bool = False
    source: Optional[str] = None
    loaded_at: str = ""
    queries: tuple[dict[str, Any], ...] = ()
    endpoints: tuple[NamedEndpoint, ...] = ()
    default_endpoint: Optional[str] = None
    policy: dict[str, Any] = field(default_factory=dict)
    access: dict[str, dict[str, Any]] = field(default_factory=dict)
    endpoint_access: dict[str, dict[str, Any]] = field(default_factory=dict)
    notices: tuple[Notice, ...] = ()

    def query(self, qid: str) -> Optional[dict[str, Any]]:
        return next((q for q in self.queries if q["id"] == qid), None)

    def endpoint(self, eid: Optional[str]) -> Optional[NamedEndpoint]:
        return next((e for e in self.endpoints if e.id == eid), None) if eid else None

    def endpoint_for(self, entry: dict[str, Any]) -> Optional[str]:
        return entry.get("endpoint") or self.default_endpoint

    def admin(self, lang: str) -> dict[str, Any]:
        return {"present": self.present, "source": self.source, "loaded_at": self.loaded_at, "queries": len(self.queries),
                "query_ids": [q["id"] for q in self.queries], "endpoints": [e.admin(lang) for e in self.endpoints],
                "default_endpoint": self.default_endpoint, "user_urls": bool(self.policy.get("user_urls", False)),
                "allowed_hosts": list(self.policy.get("allowed_hosts", [])), "warnings": [n.public() for n in self.notices],
                "limits": {"rows": server_max_rows(), "timeout_s": server_max_timeout(), "response_bytes": server_max_response_bytes()},
                "env": ENV_PATH}


def pick(labels: Optional[dict[str, str]], lang: str) -> str:
    """Libellé dans la langue demandée, sinon même langue sans région, sinon fr, en, puis le premier."""
    if not labels:
        return ""
    if lang in labels:
        return labels[lang]
    base = lang.split("-")[0]
    for k in (base, "fr", "en"):
        if k in labels:
            return labels[k]
    for k, v in labels.items():
        if k.split("-")[0] == base:
            return v
    return next(iter(labels.values()))


# ---------------------------------------------------------------------------------------------- secrets

def auth_transport_ok(url: str) -> bool:
    """Revue S-16 : un identifiant serveur ne part que sur https (au chargement et à chaque appel). Point de substitution des tests,
    dont les serveurs factices locaux parlent http."""
    return url.lower().startswith("https://")


def auth_env_name(ref: str) -> str:
    return "ONTOFORGE_ENDPOINT_AUTH_" + re.sub(r"[^A-Z0-9]", "_", ref.upper())


def resolve_auth(ref: Optional[str]) -> Optional[tuple[str, Any]]:
    """(``bearer``, jeton) ou (``basic``, (identifiant, mot de passe)) ; None si absent ou mal formé. Ne journalise jamais la valeur."""
    if not ref or not _AUTH_REF.match(ref):
        return None
    name = auth_env_name(ref)
    raw = os.environ.get(name)
    if raw is None and os.environ.get(name + "_FILE"):
        try:
            raw = Path(os.environ[name + "_FILE"]).read_text(encoding="utf-8")
        except OSError:
            return None
    if not raw:
        return None
    raw = raw.strip()
    kind, _, rest = raw.partition(":")
    if kind.lower() == "bearer" and rest and not re.search(r"[\r\n]", rest):
        return "bearer", rest
    if kind.lower() == "basic" and ":" in rest:
        user, _, pw = rest.partition(":")
        if user and not re.search(r"[\r\n]", rest):
            return "basic", (user, pw)
    return None


# ---------------------------------------------------------------------------------------------- lecture YAML / JSON

class _Loader(yaml.SafeLoader):
    """SafeLoader sans conversion implicite des dates (une date reste une chaîne, comme en JSON)."""


_Loader.yaml_implicit_resolvers = {k: [(t, r) for t, r in v if t != "tag:yaml.org,2002:timestamp"]
                                   for k, v in yaml.SafeLoader.yaml_implicit_resolvers.items()}


def _no_constant(name: str) -> Any:
    """Revue S-12 : NaN, Infinity et -Infinity ne sont pas du JSON ; un délai NaN désarmait l'échéance."""
    raise ValueError(f"valeur non finie refusée ({name})")


class FileError(ValueError):
    def __init__(self, message: str, line: Optional[int] = None) -> None:
        super().__init__(message)
        self.line = line


def _lines(text: str) -> dict[str, int]:
    """Pointeur JSON -> numéro de ligne (1-based) de chaque valeur, via l'arbre YAML (JSON est lu comme YAML pour les lignes)."""
    out: dict[str, int] = {}
    try:
        root = yaml.compose(text, Loader=_Loader)
    except yaml.YAMLError:
        return out

    def walk(n: Any, p: str) -> None:
        out[p or "/"] = n.start_mark.line + 1
        if isinstance(n, yaml.MappingNode):
            for k, v in n.value:
                kp = f"{p}/{str(k.value).replace('~', '~0').replace('/', '~1')}"
                out[kp] = k.start_mark.line + 1
                walk(v, kp)
                out[kp] = k.start_mark.line + 1
        elif isinstance(n, yaml.SequenceNode):
            for i, v in enumerate(n.value):
                walk(v, f"{p}/{i}")
    if root is not None:
        walk(root, "")
    return out


def _duplicate_keys(text: str) -> list[tuple[str, int]]:
    found: list[tuple[str, int]] = []
    try:
        root = yaml.compose(text, Loader=_Loader)
    except yaml.YAMLError:
        return found

    def walk(n: Any, p: str) -> None:
        if isinstance(n, yaml.MappingNode):
            seen: set[str] = set()
            for k, v in n.value:
                kp = f"{p}/{k.value}"
                if k.value in seen:
                    found.append((kp, k.start_mark.line + 1))
                seen.add(k.value)
                walk(v, kp)
        elif isinstance(n, yaml.SequenceNode):
            for i, v in enumerate(n.value):
                walk(v, f"{p}/{i}")
    if root is not None:
        walk(root, "")
    return found


def read_document(path: Path) -> tuple[Any, dict[str, int], list[tuple[str, int]]]:
    """(données, lignes, clés en double). Lève FileError (taille, encodage, syntaxe, alias YAML)."""
    try:
        size = path.stat().st_size
    except OSError:
        raise FileError("fichier introuvable ou illisible") from None
    if size > MAX_FILE_BYTES:
        raise FileError(f"fichier trop volumineux ({size} octets ; {MAX_FILE_BYTES} au plus)")
    try:
        text = path.read_bytes().decode("utf-8")
    except (OSError, UnicodeDecodeError):
        raise FileError("fichier illisible (UTF-8 attendu)") from None
    if path.suffix.lower() == ".json":
        try:
            data = json.loads(text, parse_constant=_no_constant)
        except ValueError as exc:
            raise FileError(f"JSON invalide : {getattr(exc, 'msg', str(exc))[:120]}", getattr(exc, "lineno", None)) from None
    else:
        try:
            for ev in yaml.parse(text, Loader=_Loader):
                if isinstance(ev, yaml.AliasEvent):
                    raise FileError("alias YAML (*nom) refusés", ev.start_mark.line + 1)
            data = yaml.load(text, Loader=_Loader)  # noqa: S506 — _Loader dérive de SafeLoader
        except yaml.YAMLError as exc:
            mark = getattr(exc, "problem_mark", None)
            raise FileError(f"YAML invalide : {str(getattr(exc, 'problem', '') or exc)[:120]}", mark.line + 1 if mark else None) from None
    return data, _lines(text), _duplicate_keys(text)


# ---------------------------------------------------------------------------------------------- chargement

def config_path() -> Optional[Path]:
    """Fichier à lire : ``ONTOFORGE_QUERY_CONFIG`` s'il est posé (même absent du disque : un avertissement le dira), sinon le premier
    ``query-config.*`` du dossier des données, sinon None (aucune configuration)."""
    env = os.environ.get(ENV_PATH, "").strip()
    if env:
        return Path(env)
    data = Path(os.environ.get("ONTOFORGE_DATA", "./data"))
    for n in DEFAULT_NAMES:
        if (data / n).is_file():
            return data / n
    return None


class _Ctx:
    def __init__(self, file: str, lines: dict[str, int]) -> None:
        self.notices: list[Notice] = []
        self.file, self.lines = file, lines

    def warn(self, path: str, message: str, file: Optional[str] = None, lines: Optional[dict[str, int]] = None) -> None:
        ln = lines if lines is not None else self.lines
        p = path or "/"
        line = ln.get(p)
        while line is None and p not in ("", "/"):
            p = p.rsplit("/", 1)[0] or "/"
            line = ln.get(p)
        self.notices.append(Notice(path or "/", message[:300], line, file if file is not None else self.file))


def _host_allowed(url: str, allowed: list[str]) -> bool:
    u = urlsplit(url)
    host = (u.hostname or "").lower().rstrip(".")
    port = u.port
    for a in allowed:
        a = a.lower()
        ah, _, ap = a.partition(":")
        if ap and (port or (443 if u.scheme == "https" else 80)) != int(ap):
            continue
        if ah.startswith("*."):
            if host.endswith(ah[1:]) and host != ah[2:]:
                return True
        elif host == ah:
            return True
    return False


def _endpoints(raw: Any, policy: dict[str, Any], ctx: _Ctx) -> list[NamedEndpoint]:
    if raw is None:
        return [NamedEndpoint(**IMPLICIT_ENDPOINT)]
    if not isinstance(raw, list):
        ctx.warn("/endpoints", "liste attendue : endpoints ignorés")
        return []
    if len(raw) > 20:
        ctx.warn("/endpoints", "plus de 20 endpoints : les suivants sont ignorés")
        raw = raw[:20]
    out: list[NamedEndpoint] = []
    for i, e in enumerate(raw):
        p = f"/endpoints/{i}"
        errs = schema_lite.validate(e, "urn:qgi:contracts:config#/$defs/endpoint")
        if errs:
            ep, msg = errs[0]
            if ep == "/url" and isinstance(e, dict) and isinstance(e.get("url"), str):
                try:
                    netguard.check_url(e["url"], strict=True)
                except netguard.NetGuardError as exc:   # motif plus parlant que « valeur refusée »
                    msg = str(exc)
            ctx.warn(p + (ep if ep != "/" else ""), f"endpoint ignoré : {msg}")
            continue
        bad_h = sorted(h for h in e.get("headers", {}) if h.lower() in FORBIDDEN_HEADERS)
        if bad_h:
            ctx.warn(f"{p}/headers/{bad_h[0]}", "endpoint ignoré : en-tête réservé au serveur (cadrage HTTP, hôte, encodage)")
            continue
        if any(x.id == e["id"] for x in out):
            ctx.warn(p + "/id", f"endpoint ignoré : identifiant en double « {e['id']} »")
            continue
        if e["kind"] == "host" and e.get("provider", "ontoforge") not in HOST_PROVIDERS:
            ctx.warn(p + "/provider", f"endpoint ignoré : exécuteur « {e.get('provider')} » inconnu (connus : {', '.join(HOST_PROVIDERS)})")
            continue
        if e["kind"] == "sparql-http":
            try:
                netguard.check_url(e["url"], strict=True)
            except netguard.NetGuardError as exc:
                ctx.warn(p + "/url", f"endpoint ignoré : {exc}")
                continue
            if not _host_allowed(e["url"], list(policy.get("allowed_hosts", []))):
                ctx.warn(p + "/url", "endpoint ignoré : hôte absent de endpoint_policy.allowed_hosts")
                continue
        if e.get("auth_ref") and e["kind"] == "sparql-http" and not auth_transport_ok(str(e.get("url", ""))):
            ctx.warn(p + "/auth_ref", "endpoint ignoré : un identifiant serveur (auth_ref) exige une URL https:// (jamais en clair)")
            continue
        if e.get("auth_ref") and resolve_auth(e["auth_ref"]) is None:
            ctx.warn(p + "/auth_ref", f"endpoint ignoré : identifiant « {e['auth_ref']} » introuvable côté serveur "
                     f"(variable {auth_env_name(e['auth_ref'])} absente ou mal formée)")
            continue
        out.append(NamedEndpoint(id=e["id"], labels=dict(e["labels"]), kind=e["kind"], url=e.get("url"), method=e.get("method", "POST"),
                                 headers=dict(e.get("headers", {})), timeout_s=float(e.get("timeout_s", 30)),
                                 max_rows=int(e.get("max_rows", 1000)), auth_ref=e.get("auth_ref"),
                                 provider=e.get("provider", "ontoforge") if e["kind"] == "host" else None))
    return out


def _predefined_doc(raw: Any, base: Path, ctx: _Ctx) -> tuple[Any, str, str, dict[str, int]]:
    """(document, préfixe de chemin, fichier, lignes) ; document None si illisible."""
    if isinstance(raw, dict):
        return raw, "/predefined_queries", ctx.file, ctx.lines
    if not isinstance(raw, str) or not _REF.match(raw) or re.search(r"(^|/)\.\.(/|$)", raw):
        ctx.warn("/predefined_queries", "nom de fichier invalide (relatif, sans « .. », sans URL) : requêtes prédéfinies ignorées")
        return None, "", "", {}
    root = base.resolve()
    target = (root / raw).resolve()
    if root not in target.parents or target.suffix.lower() not in (".json", ".yaml", ".yml"):
        ctx.warn("/predefined_queries", "fichier hors du dossier de la configuration ou extension non prise en charge : requêtes prédéfinies ignorées")
        return None, "", "", {}
    try:
        data, lines, dups = read_document(target)
    except FileError as exc:
        ctx.notices.append(Notice("/", f"requêtes prédéfinies ignorées : {exc}", exc.line, raw))
        return None, "", "", {}
    for kp, ln in dups:
        ctx.notices.append(Notice(kp, "clé en double : la dernière valeur l'emporte", ln, raw))
    return data, "", raw, lines


def _queries(doc: Any, prefix: str, file: str, lines: dict[str, int], endpoint_ids: set[str], ctx: _Ctx) -> list[dict[str, Any]]:
    w = lambda p, m: ctx.warn(prefix + p, m, file, lines)  # noqa: E731
    if not isinstance(doc, dict):
        w("", "objet attendu : requêtes prédéfinies ignorées")
        return []
    for k in doc:
        if k not in ("contract_version", "queries"):
            w(f"/{k}", "champ inconnu ignoré")
    cv = doc.get("contract_version")
    if not isinstance(cv, str) or not re.match(r"^0\.[0-9]+\.[0-9]+$", cv):
        w("/contract_version", "contract_version manquant ou invalide (0.x.y attendu) : requêtes prédéfinies ignorées")
        return []
    if not cv.startswith("0.2."):
        w("/contract_version", f"version de contrat {cv} : 0.2.x attendue, lecture tentée")
    items = doc.get("queries")
    if not isinstance(items, list):
        w("/queries", "liste attendue : requêtes prédéfinies ignorées")
        return []
    if len(items) > MAX_QUERIES:
        w("/queries", f"plus de {MAX_QUERIES} requêtes : les suivantes sont ignorées")
        items = items[:MAX_QUERIES]
    out: list[dict[str, Any]] = []
    for i, q in enumerate(items):
        p = f"/queries/{i}"
        errs = schema_lite.validate(q, "urn:qgi:contracts:predefined-queries#/$defs/query")
        if errs:
            ep, msg = errs[0]
            w(p + (ep if ep != "/" else ""), f"requête ignorée : {msg}")
            continue
        if any(x["id"] == q["id"] for x in out):
            w(p + "/id", f"requête ignorée : identifiant en double « {q['id']} »")
            continue
        problems = predefined.check({"queries": [q]}, None, endpoint_ids)
        if problems:
            e = problems[0]
            w(p + e.path.removeprefix("/queries/0"), f"requête ignorée : {e.message}")
            continue
        out.append(copy.deepcopy(q))
    return out


def _access(raw: Any, ids: set[str], ctx: _Ctx) -> dict[str, dict[str, Any]]:
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        ctx.warn("/predefined_access", "objet attendu : règles d'accès ignorées")
        return {}
    out: dict[str, dict[str, Any]] = {}
    for qid, rule in raw.items():
        p = f"/predefined_access/{qid}"
        if qid not in ids:
            ctx.warn(p, "règle ignorée : requête prédéfinie inconnue ou ignorée ; la requête reste masquée par prudence")
            out[qid] = {"projects": [], "roles": []}
            continue
        if not isinstance(rule, dict) or set(rule) - {"projects", "roles"}:
            ctx.warn(p, "règle invalide (champs permis : projects, roles) : requête masquée")
            out[qid] = {"projects": [], "roles": []}
            continue
        projects, roles = rule.get("projects"), rule.get("roles")
        if projects is not None and (not isinstance(projects, list) or not all(isinstance(x, str) and 0 < len(x) <= 200 for x in projects)):
            ctx.warn(p + "/projects", "liste d'identifiants de projets attendue : requête masquée")
            out[qid] = {"projects": [], "roles": []}
            continue
        if roles is not None and (not isinstance(roles, list) or not all(r in ROLES for r in roles)):
            ctx.warn(p + "/roles", "rôles permis : reader, editor, owner : requête masquée")
            out[qid] = {"projects": [], "roles": []}
            continue
        out[qid] = {"projects": projects, "roles": roles}
    return out


def _endpoint_access(raw: Any, endpoints: list[NamedEndpoint], ctx: _Ctx) -> dict[str, dict[str, Any]]:
    """Règles des requêtes libres par endpoint ; défaut : fermées si l'endpoint porte un ``auth_ref``. Règle invalide : fermées."""
    out = {e.id: {"free_sparql": not e.auth_ref, "projects": None, "roles": None} for e in endpoints}
    if raw is None:
        return out
    if not isinstance(raw, dict):
        ctx.warn("/endpoint_access", "objet attendu : règles ignorées (défaut sûr appliqué)")
        return out
    for eid, rule in raw.items():
        p = f"/endpoint_access/{eid}"
        if eid not in out:
            ctx.warn(p, "règle ignorée : endpoint inconnu ou ignoré")
            continue
        closed = {"free_sparql": False, "projects": None, "roles": None}
        if not isinstance(rule, dict) or set(rule) - {"free_sparql", "projects", "roles"}:
            ctx.warn(p, "règle invalide (champs permis : free_sparql, projects, roles) : requêtes libres fermées")
            out[eid] = closed
            continue
        fq, projects, roles = rule.get("free_sparql", out[eid]["free_sparql"]), rule.get("projects"), rule.get("roles")
        if not isinstance(fq, bool):
            ctx.warn(p + "/free_sparql", "booléen attendu : requêtes libres fermées")
            out[eid] = closed
            continue
        if projects is not None and (not isinstance(projects, list) or not all(isinstance(x, str) and 0 < len(x) <= 200 for x in projects)):
            ctx.warn(p + "/projects", "liste d'identifiants de projets attendue : requêtes libres fermées")
            out[eid] = closed
            continue
        if roles is not None and (not isinstance(roles, list) or not all(r in ROLES for r in roles)):
            ctx.warn(p + "/roles", "rôles permis : reader, editor, owner : requêtes libres fermées")
            out[eid] = closed
            continue
        out[eid] = {"free_sparql": fq, "projects": projects, "roles": roles}
    return out


def free_sparql_allowed(cfg: InstanceConfig, eid: str, pid: str, role: Optional[str]) -> bool:
    """Requête libre (SPARQL ou arbre) autorisée sur cet endpoint nommé pour ce projet et ce rôle (revue S-03)."""
    ep = cfg.endpoint(eid)
    if ep is None:
        return False
    rule = cfg.endpoint_access.get(eid) or {"free_sparql": not ep.auth_ref, "projects": None, "roles": None}
    if not rule.get("free_sparql"):
        return False
    if rule.get("projects") is not None and pid not in rule["projects"]:
        return False
    if rule.get("roles") is not None and role not in rule["roles"]:
        return False
    return True


def load(path: Optional[Path] = None) -> InstanceConfig:
    """Lit et valide le fichier ; ne lève jamais. Fichier absent sans variable : configuration vide (comportement d'avant L74)."""
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    path = path if path is not None else config_path()
    if path is None:
        return InstanceConfig(loaded_at=now)
    ctx = _Ctx(path.name, {})
    try:
        data, lines, dups = read_document(path)
    except FileError as exc:
        ctx.notices.append(Notice("/", f"configuration ignorée : {exc}", exc.line, path.name))
        return InstanceConfig(present=True, source=str(path), loaded_at=now, notices=tuple(ctx.notices))
    except Exception as exc:  # noqa: BLE001 — jamais de plantage de l'instance
        ctx.notices.append(Notice("/", f"configuration ignorée : erreur inattendue ({type(exc).__name__})", None, path.name))
        return InstanceConfig(present=True, source=str(path), loaded_at=now, notices=tuple(ctx.notices))
    ctx.lines = lines
    for kp, ln in dups:
        ctx.notices.append(Notice(kp, "clé en double : la dernière valeur l'emporte", ln, path.name))
    try:
        return _build(data, path, ctx, now)
    except Exception as exc:  # noqa: BLE001
        log.exception("configuration de requêtes : erreur inattendue")
        ctx.warn("/", f"configuration ignorée : erreur inattendue ({type(exc).__name__})")
        return InstanceConfig(present=True, source=str(path), loaded_at=now, notices=tuple(ctx.notices))


def _build(data: Any, path: Path, ctx: _Ctx, now: str) -> InstanceConfig:
    if not isinstance(data, dict):
        ctx.warn("/", "objet attendu à la racine : configuration ignorée")
        return InstanceConfig(present=True, source=str(path), loaded_at=now, notices=tuple(ctx.notices))
    for k in data:
        if k not in TOP_KEYS:
            ctx.warn(f"/{k}", "champ inconnu ignoré")
    cv = data.get("contract_version")
    if not isinstance(cv, str) or not re.match(r"^0\.[0-9]+\.[0-9]+$", cv):
        ctx.warn("/contract_version", "contract_version manquant ou invalide (0.x.y attendu) ; lecture tentée")
    policy: dict[str, Any] = {"allowed_hosts": [], "user_urls": False, "deny_private_networks": True}
    if "endpoint_policy" in data:
        errs = schema_lite.validate(data["endpoint_policy"], "urn:qgi:contracts:config#/properties/endpoint_policy")
        if errs:
            ctx.warn("/endpoint_policy" + (errs[0][0] if errs[0][0] != "/" else ""),
                     f"politique ignorée (aucun hôte autorisé) : {errs[0][1]}")
        else:
            policy.update(data["endpoint_policy"])
    if policy.get("user_urls"):
        ctx.warn("/endpoint_policy/user_urls", "user_urls : aucune saisie d'URL n'est ouverte par L74 (option sans effet, À CONFIRMER)")
    endpoints = _endpoints(data.get("endpoints"), policy, ctx)
    ids = {e.id for e in endpoints}
    default = data.get("default_endpoint")
    if default is not None and default not in ids:
        ctx.warn("/default_endpoint", f"endpoint par défaut « {default} » inconnu ou ignoré : premier endpoint retenu")
        default = None
    if default is None and endpoints:
        default = endpoints[0].id
    queries: list[dict[str, Any]] = []
    if "predefined_queries" in data:
        doc, prefix, file, lines = _predefined_doc(data["predefined_queries"], path.parent, ctx)
        if doc is not None:
            queries = _queries(doc, prefix, file, lines, ids, ctx)
    # une requête sans endpoint propre exige un endpoint par défaut
    if default is None:
        for q in [q for q in queries if not q.get("endpoint")]:
            ctx.warn("/predefined_queries", f"requête « {q['id']} » ignorée : aucun endpoint disponible")
        queries = [q for q in queries if q.get("endpoint")]
    access = _access(data.get("predefined_access"), {q["id"] for q in queries}, ctx)
    ep_access = _endpoint_access(data.get("endpoint_access"), endpoints, ctx)
    queries.sort(key=lambda q: (q.get("group") or "", q.get("order", 0), q["id"]))
    return InstanceConfig(present=True, source=str(path), loaded_at=now, queries=tuple(queries), endpoints=tuple(endpoints),
                          default_endpoint=default, policy=policy, access=access, endpoint_access=ep_access,
                          notices=tuple(ctx.notices))


# ---------------------------------------------------------------------------------------------- état du processus

_LOCK = threading.Lock()
_CURRENT: Optional[InstanceConfig] = None


def current() -> InstanceConfig:
    """Configuration en vigueur (chargée au premier appel ; ``reload`` la remplace d'un bloc)."""
    global _CURRENT
    cfg = _CURRENT
    if cfg is None:
        with _LOCK:
            if _CURRENT is None:
                _CURRENT = load()
                _report(_CURRENT)
            cfg = _CURRENT
    return cfg


def reload() -> InstanceConfig:
    global _CURRENT
    cfg = load()
    with _LOCK:
        _CURRENT = cfg
    _report(cfg)
    return cfg


def reset() -> None:
    """Oublie la configuration en mémoire (tests)."""
    global _CURRENT
    with _LOCK:
        _CURRENT = None


def _report(cfg: InstanceConfig) -> None:
    if not cfg.present:
        return
    log.info("configuration de requêtes : %d requête(s) prédéfinie(s), %d endpoint(s), %d avertissement(s)",
             len(cfg.queries), len(cfg.endpoints), len(cfg.notices))
    for n in cfg.notices[:50]:
        log.warning("configuration de requêtes %s%s %s : %s", n.file, f":{n.line}" if n.line else "", n.path, n.message)


# ---------------------------------------------------------------------------------------------- visibilité

def visible(cfg: InstanceConfig, entry: dict[str, Any], pid: str, pname: str, role: Optional[str], vocab: Any) -> bool:
    """Requête montrée pour ce projet et ce rôle : règle ``predefined_access`` éventuelle (projets désignés par leur IDENTIFIANT,
    jamais par leur nom, que tout compte choisit librement : revue S-02), et pour un arbre, classes connues du vocabulaire du projet
    (une requête écrite pour un autre schéma n'est pas proposée). `pname` n'est pas utilisé pour l'accès."""
    rule = cfg.access.get(entry["id"])
    if rule is not None:
        if rule.get("projects") is not None and pid not in rule["projects"]:   # S-02 : identifiant seulement (un nom se choisit librement)
            return False
        if rule.get("roles") is not None and role not in rule["roles"]:
            return False
    if "tree" in entry and vocab is not None:
        t = entry["tree"]
        classes = [t.get("root", {}).get("class_iri")] + [s.get("to_class_iri") for s in t.get("steps", [])]
        if any(c and c not in vocab.classes for c in classes):
            return False
    return True
