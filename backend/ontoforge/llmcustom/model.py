"""Modèle et stockage des fournisseurs LLM par code (L90).

Fichier ``<projet>/llm-custom.json`` : ``{"providers": [CustomCodeConfig, ...]}``. Il est HORS de ``project.json`` : le PUT du
projet, l'historique annuler / rétablir et les versions publiées ne peuvent ni le lire ni l'écrire. Seules les routes
d'administration (``api/llm_custom.py``) l'écrivent ; l'import ``.krk`` le réécrit sans approbation et éteint (``import_bytes``).
"""
from __future__ import annotations

import hashlib
import hmac
import json
import math
import os
import re
import threading
from contextlib import contextmanager
from functools import lru_cache
from typing import Any, Callable, Iterator, Literal, Optional

from pydantic import BaseModel, Field, PrivateAttr, field_validator, model_validator

from ..settings.models import ProviderConfig
from . import textguard

FILE = "llm-custom.json"
ID_PREFIX = "custom:"
ENV_RE = re.compile(r"^[A-Z][A-Z0-9_]{1,63}\Z")   # \Z (L94, SEC-L93-05) : « $ » accepte un saut de ligne final
# Variables propres à OntoForge (clé maître, comptes, réglages) : jamais déclarables, même si le code peut lire os.environ (pas de bac à sable).
ENV_DENY_PREFIX = ("ONTOFORGE_",)
# L93 (SEC-L90-06, D-L93-05) : variables qui règlent pip, Python ou les mandataires réseau (une URL d'index ou de mandataire peut porter
# un identifiant) : jamais déclarables non plus.
ENV_DENY_EXTRA_PREFIX = ("PIP_", "PYTHON")
ENV_DENY_SUFFIX = ("_PROXY",)
# L93 (SEC-L90-07) : noms de réglages « extra » qui désignent un secret (morceaux séparés par _ . -, casse ignorée).
_EXTRA_SECRET_PARTS = frozenset({"secret", "secrets", "token", "password", "passwd", "pwd", "apikey", "credential", "credentials",
                                 "authorization", "bearer", "privatekey", "accesskey", "secretkey", "sessiontoken"})
_EXTRA_SECRET_JOINED = ("apikey", "accesskey", "privatekey", "secretkey", "sessiontoken", "clientsecret")
# L94 (SEC-L93-06) : morceaux secrets ajoutés (mot de passe court, témoin de session, jeton JWT, signature d'accès partagé) ; noms ENTIERS
# « key » et « auth » ; chaînes de connexion (qui portent souvent un mot de passe).
_EXTRA_SECRET_PARTS_L94 = frozenset({"pass", "cookie", "cookies", "jwt", "sas", "connstr", "connectionstring"})
_EXTRA_SECRET_WHOLE = frozenset({"key", "auth", "conn", "connection", "dsn"})
_EXTRA_SECRET_JOINED_L94 = ("connectionstring", "connstring", "connstr")
MAX_PROVIDERS = 10
MAX_ENV = 20
MAX_EXTRA = 20
_lock = threading.RLock()


def _env_int(name: str, default: int, lo: int, hi: int) -> int:
    try:
        v = int(os.environ.get(name, "") or default)
    except ValueError:
        v = default
    return max(lo, min(hi, v))


def code_max() -> int:
    """Taille maximale du code, en octets UTF-8 (``ONTOFORGE_CUSTOM_LLM_CODE_MAX``, 64 Kio par défaut, bornée [1 Kio, 512 Kio])."""
    return _env_int("ONTOFORGE_CUSTOM_LLM_CODE_MAX", 65536, 1024, 524288)


def sha256(code: str) -> str:
    return hashlib.sha256(code.encode("utf-8")).hexdigest()


# Clés littérales reconnaissables : le code est refusé à l'enregistrement (D-L90-05 : identifiants par variables d'environnement).
SECRET_PATTERNS = [
    re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b"),                                  # identifiant de clé d'accès AWS
    re.compile(r"\bsk-(?:ant-)?[A-Za-z0-9_-]{20,}"),                               # clés de type OpenAI / Anthropic
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"(?i)\b(?:aws_secret_access_key|secret_access_key|api[_-]?key|apikey|secret|password|passwd|token|bearer)\b"
               r"[\"']?\s*[:=]\s*[\"'][^\"'\s]{12,}[\"']"),
    re.compile(r"(?i)authorization[\"']?\s*[:=]\s*[\"'](?:bearer|basic)\s+[A-Za-z0-9._~+/=-]{12,}[\"']"),
]


def literal_secret(code: str) -> Optional[int]:
    """Numéro de ligne (1…) de la première clé littérale reconnue dans le code, sinon None. Heuristique : ne prouve pas l'absence."""
    for pat in SECRET_PATTERNS:
        m = pat.search(code)
        if m:
            return code.count("\n", 0, m.start()) + 1
    return None


def extra_key_is_secret(key: str) -> bool:
    """Vrai si le nom d'un réglage « extra » désigne un secret (``api_key``, ``client-secret``, ``AWS.SessionToken``…). ``max_tokens`` passe."""
    k = str(key).lower()
    parts = [x for x in re.split(r"[_.\-]+", k) if x]
    joined = "".join(parts)
    return (any(p in _EXTRA_SECRET_PARTS or p in _EXTRA_SECRET_PARTS_L94 for p in parts) or joined in _EXTRA_SECRET_WHOLE
            or any(joined.endswith(j) for j in _EXTRA_SECRET_JOINED + _EXTRA_SECRET_JOINED_L94))


class Approval(BaseModel):
    """Approbation (D-L90-06, L93 D-L93-03) : ``sha256`` du code (affiché), ``config`` empreinte du JSON canonique de la configuration
    exécutée (code, variables déclarées, réglages, modèle, délai, portée), ``sig`` HMAC-SHA256 par une clé dérivée de la clé maître de
    l'instance, sur projet, fournisseur, empreintes, auteur et date. Sans signature valide sur CETTE instance : non approuvé."""
    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    config: str = Field(default="", pattern=r"^([0-9a-f]{64})?$")
    by: str = Field(default="", max_length=120)
    at: str = Field(default="", max_length=40)
    sig: str = Field(default="", pattern=r"^([0-9a-f]{64})?$")


@lru_cache(maxsize=4)
def _approval_key(master: str) -> bytes:
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF
    return HKDF(algorithm=hashes.SHA256(), length=32, salt=b"ontoforge-llm-custom", info=b"approval-v1").derive(master.encode("utf-8"))


def approval_sig(pid: str, cid: str, code_sha: str, config_sha: str, by: str, at: str) -> str:
    """Signature d'une approbation, liée à l'instance (clé maître), au projet et au fournisseur. L94 (SEC-L93-05) : chaque champ est
    préfixé par sa longueur en octets (``v2``) : aucun découpage différent des champs ne donne le même message. Les approbations ``v1``
    (séparateur « \n ») ne sont plus valides : à reposer (échec fermé)."""
    from ..settings import crypto
    parts = [str(x).encode("utf-8") for x in (pid, cid, code_sha, config_sha, by, at)]
    msg = b"ontoforge-llm-custom-approval-v2" + b"".join(len(b).to_bytes(4, "big") + b for b in parts)
    return hmac.new(_approval_key(crypto.master_secret()), msg, hashlib.sha256).hexdigest()


class CustomCodeConfig(ProviderConfig):
    """Fournisseur de genre ``custom_code`` : ``ProviderConfig`` (id, name, model, extra) + code Python et sa gouvernance."""
    kind: Literal["custom_code"] = "custom_code"
    code: str = ""
    env: list[str] = Field(default_factory=list)       # noms des variables d'environnement lues par le code (jamais leurs valeurs)
    shared: bool = False                               # « Portée » : utilisable par les autres membres du projet (D-L90-04)
    enabled: bool = False                              # activé par un administrateur ; inutile sans approbation valide
    approval: Optional[Approval] = None                # empreinte approuvée (D-L90-06), configuration et signature (L93, D-L93-03)
    timeout_s: float = 120.0
    created_by: str = Field(default="", max_length=120)
    created_at: str = Field(default="", max_length=40)
    updated_by: str = Field(default="", max_length=120)
    updated_at: str = Field(default="", max_length=40)

    @field_validator("name")
    @classmethod
    def _name_len(cls, v: str) -> str:
        if len(v) > 80:
            raise ValueError("80 caractères au plus")
        issue = textguard.string_issue(v, letters=False)   # L94 (SEC-L93-02) : nom affiché à l'approbation (lettres de toute écriture permises)
        if issue:
            raise ValueError(f"nom : {issue}")
        return v

    @field_validator("model")
    @classmethod
    def _model_len(cls, v: str) -> str:
        if len(v) > 200:
            raise ValueError("200 caractères au plus")
        issue = textguard.string_issue(v)   # L94 (SEC-L93-02) : lu par le code, affiché à l'approbation
        if issue:
            raise ValueError(f"modèle : {issue}")
        return v

    @field_validator("code")
    @classmethod
    def _code_ok(cls, v: str) -> str:
        if len(v.encode("utf-8")) > code_max():
            raise ValueError(f"code trop long ({code_max()} octets au plus)")
        if "\x00" in v:
            raise ValueError("caractère nul dans le code")
        return v

    @field_validator("env")
    @classmethod
    def _env_ok(cls, v: list[str]) -> list[str]:
        out: list[str] = []
        for n in v:
            n = str(n).strip()
            if not ENV_RE.match(n):
                raise ValueError(f"nom de variable invalide « {n[:40]} » (majuscules, chiffres et _, 64 caractères au plus)")
            if n.startswith(ENV_DENY_PREFIX):
                raise ValueError(f"la variable « {n} » est réservée à OntoForge")
            if n.startswith(ENV_DENY_EXTRA_PREFIX) or n.endswith(ENV_DENY_SUFFIX) or n == "PROXY":
                raise ValueError(f"la variable « {n} » règle pip, Python ou un mandataire réseau : non déclarable")
            if n not in out:
                out.append(n)
        if len(out) > MAX_ENV:
            raise ValueError(f"{MAX_ENV} variables au plus")
        return out

    @field_validator("extra")
    @classmethod
    def _extra_ok(cls, v: dict[str, Any]) -> dict[str, Any]:
        if len(v) > MAX_EXTRA:
            raise ValueError(f"{MAX_EXTRA} réglages au plus")
        for k, x in v.items():
            if not re.fullmatch(r"[A-Za-z][A-Za-z0-9_.-]{0,63}", k) or not isinstance(x, (str, int, float, bool)) or (isinstance(x, str) and len(x) > 500):
                raise ValueError(f"réglage « {str(k)[:40]} » invalide (nom simple, valeur texte, nombre ou booléen)")
            if extra_key_is_secret(k) or (isinstance(x, str) and literal_secret(x)):   # L93 (SEC-L90-07) : jamais de secret en clair
                raise ValueError(f"réglage « {k} » : un secret n'a pas sa place dans les réglages (exportés avec le projet) ; "
                                 "déclarez une variable d'environnement et lisez ctx.env[...]")
            if isinstance(x, float) and not math.isfinite(x):
                raise ValueError(f"réglage « {k} » : nombre fini attendu")
            issue = textguard.string_issue(x) if isinstance(x, str) else None   # L94 (SEC-L93-02) : bidi, invisibles, homoglyphes, adresses
            if issue:
                raise ValueError(f"réglage « {k} » : {issue}")
        return v

    @field_validator("timeout_s")
    @classmethod
    def _timeout_ok(cls, v: float) -> float:
        if not 1 <= v <= 600:
            raise ValueError("le délai doit être compris entre 1 et 600 secondes")
        return v

    @model_validator(mode="after")
    def _no_key(self) -> "CustomCodeConfig":
        if self.api_key or self.base_url:
            raise ValueError("un fournisseur par code ne porte ni clé ni adresse : variables d'environnement déclarées seulement")
        return self

    _pid: Optional[str] = PrivateAttr(default=None)     # projet d'appartenance (posé par ``load`` / ``bind``), entre dans la signature

    def bind(self, pid: str) -> "CustomCodeConfig":
        self._pid = pid
        return self

    @property
    def sha(self) -> str:
        return sha256(self.code)

    @property
    def fingerprint(self) -> str:
        """L93 (SEC-L90-10) : empreinte du JSON canonique de ce qui est exécuté et de qui peut l'utiliser."""
        canon = {"code_sha256": self.sha, "env": list(self.env), "extra": self.extra, "model": self.model,
                 "timeout_s": float(self.timeout_s), "shared": bool(self.shared)}
        return hashlib.sha256(json.dumps(canon, sort_keys=True, ensure_ascii=True, separators=(",", ":"), allow_nan=False).encode()).hexdigest()

    def sign_approval(self, by: str, at: str) -> Approval:
        if not self._pid:
            raise ValueError("projet du fournisseur inconnu : approbation impossible")
        fp = self.fingerprint
        return Approval(sha256=self.sha, config=fp, by=by, at=at, sig=approval_sig(self._pid, self.id, self.sha, fp, by, at))

    @property
    def approved(self) -> bool:
        a = self.approval
        if a is None or not self._pid or a.sha256 != self.sha or not a.config or not a.sig or a.config != self.fingerprint:
            return False
        try:
            want = approval_sig(self._pid, self.id, a.sha256, a.config, a.by, a.at)
        except Exception:  # noqa: BLE001 — clé maître illisible : échec fermé
            return False
        return hmac.compare_digest(want, a.sig)

    @property
    def configured(self) -> bool:   # « utilisable » : approuvé et activé (le drapeau et la portée sont vérifiés à la résolution)
        return bool(self.code.strip()) and self.enabled and self.approved

    def full_id(self, pid: str) -> str:
        return f"{ID_PREFIX}{pid}:{self.id}"

    def admin_view(self, pid: str) -> dict[str, Any]:
        """Vue administrateur : le code et sa gouvernance ; présence (jamais valeur) de chaque variable déclarée."""
        return {"id": self.id, "provider_id": self.full_id(pid), "name": self.name, "kind": self.kind, "model": self.model,
                "extra": self.extra, "code": self.code, "sha256": self.sha, "env": self.env,
                "env_present": {n: bool(os.environ.get(n)) for n in self.env}, "shared": self.shared, "enabled": self.enabled,
                "approved": self.approved, "approval": self.approval.model_dump(exclude={"sig"}) if self.approval else None,
                "fingerprint": self.fingerprint, "code_lines": self.code.count("\n") + (1 if self.code and not self.code.endswith("\n") else 0),
                "approval_stale": self.approval is not None and not self.approved, "timeout_s": self.timeout_s,
                "addresses": textguard.addresses(self.code, self.extra),   # L94 (SEC-L93-02) : affichées à l'approbation, hôte en ASCII
                "configured": self.configured, "created_by": self.created_by, "created_at": self.created_at,
                "updated_by": self.updated_by, "updated_at": self.updated_at}

    def member_view(self, pid: str) -> dict[str, Any]:
        """Vue d'un membre (sélecteur de fournisseur) : ni code, ni variables, ni gouvernance."""
        return {"id": self.full_id(pid), "name": self.name, "kind": self.kind, "model": self.model, "configured": self.configured,
                "project": pid}


def parse_id(provider_id: str) -> Optional[tuple[str, str]]:
    """``custom:<projet>:<id>`` -> (projet, id) ; None si ce n'est pas un identifiant de fournisseur par code."""
    if not isinstance(provider_id, str) or not provider_id.startswith(ID_PREFIX):
        return None
    rest = provider_id[len(ID_PREFIX):]
    pid, sep, cid = rest.partition(":")
    if not sep or not pid or not cid:
        return None
    return pid, cid


# ---- stockage -------------------------------------------------------------------------------------------------------------------

def _path(pid: str):
    from ..projects import store
    return store.project_dir(pid) / FILE


def load(pid: str) -> list[CustomCodeConfig]:
    from .. import fsutil
    from ..settings.models import LOADING
    raw = fsutil.read_text(_path(pid))
    if not raw:
        return []
    tok = LOADING.set(True)
    try:
        d = json.loads(raw)
        return [CustomCodeConfig.model_validate(x).bind(pid) for x in (d.get("providers") or [])]
    finally:
        LOADING.reset(tok)


def get(pid: str, cid: str) -> Optional[CustomCodeConfig]:
    return next((p for p in load(pid) if p.id == cid), None)


def save(pid: str, providers: list[CustomCodeConfig]) -> None:
    from ..projects import store
    with _lock:
        payload = {"providers": [p.model_dump(mode="json", exclude={"api_key", "base_url", "key_unreadable"}) for p in providers]}
        store.write_file(pid, FILE, json.dumps(payload, ensure_ascii=False, indent=1, allow_nan=False))


@contextmanager
def mutate(pid: str, after: Optional[Callable[[], None]] = None) -> Iterator[list[CustomCodeConfig]]:
    """L93 (SEC-L90-03) : lecture-modification-écriture sous le verrou, liste RELUE dans le verrou (une liste lue plus tôt ne peut plus
    être réécrite par-dessus une révocation). ``after`` (journal d'audit, SEC-L90-08) est appelé APRÈS l'écriture ; s'il échoue, le
    fichier d'avant est rétabli et l'erreur remonte (aucune action sans trace). Une exception dans le bloc n'écrit rien."""
    from .. import fsutil
    from ..projects import store
    with _lock:
        before = fsutil.read_text(_path(pid))
        provs = load(pid)
        yield provs
        save(pid, provs)
        if after is None:
            return
        try:
            after()
        except BaseException:
            try:
                store.write_file(pid, FILE, before if before else json.dumps({"providers": []}))
            except Exception:  # noqa: BLE001 — l'erreur d'origine (audit) est celle qui remonte
                pass
            raise


# ---- export / import .krk -------------------------------------------------------------------------------------------------------

_EXPORT_DROP = {"api_key", "base_url", "key_unreadable", "approval", "enabled", "created_by", "updated_by"}


def export_bytes(raw: bytes) -> bytes:
    """Contenu exporté : code, nom, modèle, variables déclarées (noms), portée, délai ; SANS approbation, activation ni comptes."""
    from ..settings.models import LOADING
    tok = LOADING.set(True)
    try:
        d = json.loads(raw)
        provs = [CustomCodeConfig.model_validate(x) for x in (d.get("providers") or [])]
    finally:
        LOADING.reset(tok)
    return json.dumps({"providers": [p.model_dump(mode="json", exclude=_EXPORT_DROP) for p in provs]}, ensure_ascii=False, indent=1).encode("utf-8")


def import_bytes(raw: bytes) -> bytes:
    """Validation d'``annex/llm-custom.json`` à l'import : modèle complet, plafonds, puis réécriture SANS approbation et ÉTEINT.
    Une approbation présente dans l'archive est ignorée : elle n'a de valeur que sur l'instance qui l'a posée (D-L90-06)."""
    from ..settings.models import LOADING
    d = json.loads(raw)
    if not isinstance(d, dict) or set(d) - {"providers"} or not isinstance(d.get("providers", []), list):
        raise ValueError("objet {providers: [...]} attendu")
    if len(d.get("providers") or []) > MAX_PROVIDERS:
        raise ValueError(f"plus de {MAX_PROVIDERS} fournisseurs par code")
    tok = LOADING.set(True)
    try:
        provs = []
        for x in d.get("providers") or []:
            if not isinstance(x, dict):
                raise ValueError("fournisseur : objet attendu")
            x = {k: v for k, v in x.items() if k not in _EXPORT_DROP}
            p = CustomCodeConfig.model_validate(x)
            provs.append(p)
    finally:
        LOADING.reset(tok)
    if len({p.id for p in provs}) != len(provs):
        raise ValueError("identifiant de fournisseur en double")
    return json.dumps({"providers": [p.model_dump(mode="json", exclude={"api_key", "base_url", "key_unreadable"}) for p in provs]},
                      ensure_ascii=False, indent=1).encode("utf-8")
