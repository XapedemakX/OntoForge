"""Fournisseurs LLM par code (L90) : routes d'administration ``/api/admin/llm-custom/*``.

Toutes ces routes sont réservées aux administrateurs par le garde ``collab/middleware.py`` (préfixe ``/api/admin``, 403
``admin_only``) et répondent 404 tant que le drapeau ``ONTOFORGE_CUSTOM_LLM`` n'est pas allumé (D-L90-07). Les comptes non
administrateurs voient et utilisent les fournisseurs dont la portée est ouverte par ``GET /api/assistant/status?project_id=…``.

Le code ne s'exécute qu'à trois occasions : appel d'un fournisseur approuvé et activé ; « Tester » avec le code envoyé dans la
requête par l'administrateur (brouillon de son éditeur) ; « Tester » du code enregistré s'il est approuvé. Enregistrer, approuver,
activer, exporter et importer n'exécutent jamais le code.
"""
from __future__ import annotations

import time
from typing import Any, Optional

from fastapi import APIRouter, Body, File, HTTPException, UploadFile
from pydantic import ValidationError

from ..collab import access
from ..llmcustom import model as m
from ..llmcustom import packages as pk
from ..llmcustom import runtime as rt
from ..llmcustom.templates import TEMPLATES

router = APIRouter(prefix="/api/admin/llm-custom", tags=["admin"])
TEST_PROMPT = "Test de connexion. Réponds uniquement par : OK"
TEST_MAX_TOKENS = 512
TEST_TIMEOUT_MAX = 120.0
_EDITABLE = ("name", "model", "code", "env", "extra", "shared", "timeout_s")


def _on() -> None:
    from .system import custom_llm_blocked, custom_llm_enabled, custom_llm_flag
    if not custom_llm_enabled():
        if custom_llm_flag() and custom_llm_blocked():   # L93 (SEC-L90-01) : jamais sans authentification, hors garde du mode PC
            raise HTTPException(status_code=404, detail="Fournisseurs par code refusés sur une instance sans authentification "
                                                        "(ONTOFORGE_AUTH=password, ou ONTOFORGE_CUSTOM_LLM_ALLOW_NOAUTH=1 si l'accès est filtré en amont).")
        raise HTTPException(status_code=404, detail="Fournisseurs par code désactivés sur cette instance (ONTOFORGE_CUSTOM_LLM).")


def _actor() -> str:
    c = access.current()
    return c.identity.user if c is not None else access.LOCAL_USER


def _project(project: str) -> str:
    from ..projects import store
    try:
        ok = store.exists(project)
    except Exception:  # noqa: BLE001 — identifiant invalide
        ok = False
    if not ok:
        raise HTTPException(status_code=404, detail=f"Projet « {str(project)[:80]} » introuvable.")
    return project


def _audit(action: str, pid: str, cid: str, **detail: Any) -> None:
    """Journal d'administration (acteur, action, cible, empreinte) puis journal d'activité du projet. Jamais de code ni de secret.
    L93 (SEC-L90-08) : appelé APRÈS l'écriture (``m.mutate(after=…)``) ; s'il échoue, l'écriture est annulée."""
    actor = _actor()
    if access.admin_audit is not None:
        access.admin_audit(actor, action, f"{pid}/{cid}", **detail)
    access.log(pid, actor, "llm_custom", op=action.removeprefix("llm_custom_"), provider=cid, **detail)


def _invalid(exc: ValidationError) -> HTTPException:
    parts = [f"{'.'.join(str(x) for x in e['loc']) or 'fournisseur'} : {e['msg']}" for e in exc.errors()[:5]]
    too_long = any("trop long" in str(e.get("msg", "")) for e in exc.errors())
    return HTTPException(status_code=413 if too_long else 422, detail="Fournisseur par code invalide — " + " ; ".join(parts))


def _check_code(code: str) -> None:
    line = m.literal_secret(code or "")
    if line:
        raise HTTPException(status_code=422, detail=f"Le code contient une clé littérale (ligne {line}) : déclarez une variable "
                                                    "d'environnement et lisez-la avec ctx.env[...]. Rien n'a été enregistré.")


def _build(pid: str, cur: Optional[m.CustomCodeConfig], patch: dict[str, Any], taken: set[str]) -> m.CustomCodeConfig:
    d = cur.model_dump() if cur else {"id": "", "name": "", "code": "", "env": [], "extra": {}}
    for f in _EDITABLE:
        if f in patch:
            d[f] = patch[f]
    if cur is None:
        from ..settings import store as sstore
        d["id"] = patch.get("id") or sstore.slug_id(str(patch.get("name") or "code"), taken)   # « Écho » -> « echo »
        if d["id"] in taken:
            raise HTTPException(status_code=409, detail=f"Un fournisseur « {d['id']} » existe déjà dans ce projet.")
    d.pop("kind", None)
    d.pop("api_key", None)
    d.pop("base_url", None)
    try:
        return m.CustomCodeConfig.model_validate(d).bind(pid)
    except ValidationError as exc:
        raise _invalid(exc) from None
    except (MemoryError, RecursionError):   # L93 (SEC-L90-09)
        raise HTTPException(status_code=422, detail="Fournisseur par code illisible (trop imbriqué).") from None


def _find(pid: str, cid: str, provs: Optional[list[m.CustomCodeConfig]] = None) -> tuple[list[m.CustomCodeConfig], m.CustomCodeConfig]:
    provs = m.load(pid) if provs is None else provs
    cur = next((p for p in provs if p.id == cid), None)
    if cur is None:
        raise HTTPException(status_code=404, detail=f"Fournisseur par code « {str(cid)[:60]} » introuvable dans ce projet.")
    return provs, cur


def _now() -> str:
    from ..projects import store
    return store.now_iso()


# ---- gabarits, diagnostics -------------------------------------------------------------------------------------------------------

@router.get("/templates")
def templates() -> Any:
    _on()
    return {"templates": TEMPLATES, "factory": rt.FACTORY}


@router.post("/diagnostics")
def diagnostics(body: dict[str, Any] = Body(...)) -> Any:
    """Compilation seule (``ast.parse`` + ``compile``) : AUCUNE exécution."""
    _on()
    code = body.get("code")
    if not isinstance(code, str):
        raise HTTPException(status_code=422, detail="« code » (texte) attendu.")
    if len(code.encode("utf-8")) > m.code_max():
        raise HTTPException(status_code=413, detail=f"Code trop long ({m.code_max()} octets au plus).")
    return {"diagnostics": rt.diagnostics(code), "sha256": m.sha256(code)}   # ne lève jamais (L93, SEC-L90-09)


# ---- fournisseurs d'un projet ----------------------------------------------------------------------------------------------------

@router.get("/projects/{project}")
def list_providers(project: str) -> Any:
    _on()
    pid = _project(project)
    usage = rt.read_usage()
    return {"project": pid, "providers": [{**p.admin_view(pid), "usage": usage.get(f"{pid}/{p.id}")} for p in m.load(pid)],
            "limits": {"code_max": m.code_max(), "response_max": rt.response_max(), "max_providers": m.MAX_PROVIDERS,
                       "concurrency": rt.concurrency()}}


@router.post("/projects/{project}", status_code=201)
def create_provider(project: str, body: dict[str, Any] = Body(...)) -> Any:
    _on()
    pid = _project(project)
    box: dict[str, Any] = {}
    with m.mutate(pid, after=lambda: _audit("llm_custom_create", pid, box["p"].id, sha256=box["p"].sha, shared=box["p"].shared)) as provs:
        if len(provs) >= m.MAX_PROVIDERS:
            raise HTTPException(status_code=409, detail=f"{m.MAX_PROVIDERS} fournisseurs par code au plus par projet.")
        p = box["p"] = _build(pid, None, body, {x.id for x in provs})
        _check_code(p.code)
        now, who = _now(), _actor()
        p.created_by, p.created_at, p.updated_by, p.updated_at = who, now, who, now
        p.enabled, p.approval = False, None   # jamais approuvé ni activé à la création (D-L90-06)
        provs.append(p)
    return p.admin_view(pid)


@router.put("/projects/{project}/{cid}")
def update_provider(project: str, cid: str, body: dict[str, Any] = Body(...)) -> Any:
    _on()
    pid = _project(project)
    box: dict[str, Any] = {}
    with m.mutate(pid, after=lambda: _audit("llm_custom_update", pid, cid, **box["detail"])) as provs:
        _, cur = _find(pid, cid, provs)
        new = _build(pid, cur, {k: v for k, v in body.items() if k in _EDITABLE}, set())
        _check_code(new.code)
        new.updated_by, new.updated_at = _actor(), _now()
        box["detail"] = {"sha256": new.sha, "previous_sha256": cur.sha, "code_changed": new.sha != cur.sha, "shared": new.shared,
                         "config_changed": new.fingerprint != cur.fingerprint}
        provs[:] = [new if x.id == cid else x for x in provs]
    rt.clear_cache()
    # code ou configuration exécutée modifiés : approbation invalide (approved faux) tant qu'un administrateur ne réapprouve pas (L93, SEC-L90-10)
    return new.admin_view(pid)


@router.delete("/projects/{project}/{cid}")
def delete_provider(project: str, cid: str) -> Any:
    _on()
    pid = _project(project)
    box: dict[str, Any] = {}
    with m.mutate(pid, after=lambda: _audit("llm_custom_delete", pid, cid, sha256=box["sha"])) as provs:
        _, cur = _find(pid, cid, provs)
        box["sha"] = cur.sha
        provs[:] = [x for x in provs if x.id != cid]
    rt.clear_cache()
    rt.forget_usage(pid, cid)
    return {"deleted": cid}


@router.post("/projects/{project}/{cid}/approve")
def approve_provider(project: str, cid: str, body: dict[str, Any] = Body(...)) -> Any:
    """Approuve l'empreinte SHA-256 du code que l'administrateur a relue (``sha256`` du corps) et l'empreinte de la configuration
    (``fingerprint``, L93 SEC-L90-10, OBLIGATOIRE depuis L94 SEC-L93-04 : 422 sans elle). Refus (409) si l'un ou l'autre a changé.
    Les diagnostics (dont le code trompeur, SEC-L90-05) sont calculés hors du verrou ; l'écriture compare puis pose (SEC-L90-03)."""
    _on()
    pid = _project(project)
    _, cur = _find(pid, cid)
    want = str(body.get("sha256") or "")
    want_fp = body.get("fingerprint")
    if not isinstance(want_fp, str) or not want_fp:   # L94 (SEC-L93-04) : les deux empreintes relues sont obligatoires
        raise HTTPException(status_code=422, detail="Empreinte de la configuration (fingerprint) obligatoire : relisez le code et sa configuration dans l'écran puis approuvez.")
    if want != cur.sha or want_fp != cur.fingerprint:
        raise HTTPException(status_code=409, detail="Le code ou sa configuration a changé depuis votre relecture (empreinte différente) : relisez-le puis approuvez à nouveau.")
    errs = [d for d in rt.diagnostics(cur.code) if d["severity"] == "error"]
    if errs:
        raise HTTPException(status_code=422, detail=f"Code invalide (ligne {errs[0]['line']}) : {errs[0]['message']} Rien n'a été approuvé.")
    fp = cur.fingerprint
    box: dict[str, Any] = {}
    with m.mutate(pid, after=lambda: _audit("llm_custom_approve", pid, cid, sha256=box["c"].sha, config_sha256=fp)) as provs:
        _, c = _find(pid, cid, provs)
        if c.sha != want or c.fingerprint != fp:   # modifié pendant les diagnostics : rien n'est approuvé (échec fermé)
            raise HTTPException(status_code=409, detail="Le code ou sa configuration a changé pendant l'approbation : relisez-le puis approuvez à nouveau.")
        c.approval = c.sign_approval(_actor(), _now())
        box["c"] = c
    rt.clear_cache()
    return box["c"].admin_view(pid)


@router.post("/projects/{project}/{cid}/revoke")
def revoke_provider(project: str, cid: str) -> Any:
    _on()
    pid = _project(project)
    box: dict[str, Any] = {}
    with m.mutate(pid, after=lambda: _audit("llm_custom_revoke", pid, cid, sha256=box["c"].sha)) as provs:
        _, c = _find(pid, cid, provs)
        c.approval = None
        box["c"] = c
    rt.clear_cache()
    return box["c"].admin_view(pid)


@router.post("/projects/{project}/{cid}/enable")
def enable_provider(project: str, cid: str, body: dict[str, Any] = Body(...)) -> Any:
    _on()
    pid = _project(project)
    on = body.get("enabled")
    if not isinstance(on, bool):
        raise HTTPException(status_code=422, detail="« enabled » (booléen) attendu.")
    box: dict[str, Any] = {}
    with m.mutate(pid, after=lambda: _audit("llm_custom_enable" if on else "llm_custom_disable", pid, cid, sha256=box["c"].sha)) as provs:
        _, c = _find(pid, cid, provs)
        if on and not c.approved:
            raise HTTPException(status_code=409, detail="Approuvez d'abord le code (empreinte affichée) : un fournisseur non approuvé ne peut pas être activé.")
        c.enabled = on
        box["c"] = c
    rt.clear_cache()
    return box["c"].admin_view(pid)


@router.post("/projects/{project}/{cid}/test")
def test_provider(project: str, cid: str, body: Optional[dict[str, Any]] = Body(default=None)) -> Any:
    """Diagnostics de compilation, puis exécution : du code envoyé (brouillon de l'éditeur) ou du code enregistré s'il est approuvé.
    Appel « complete » minimal, puis « stream » si le code en a un. Rien n'est enregistré."""
    _on()
    pid = _project(project)
    _, cur = _find(pid, cid)
    patch = {k: v for k, v in (body or {}).items() if k in ("code", "model", "env", "extra", "timeout_s")}
    draft = "code" in patch
    cfg = _build(pid, cur, patch, set()) if patch else cur
    _check_code(cfg.code)
    diags = rt.diagnostics(cfg.code, rt.filename(pid, cid))
    base = {"sha256": cfg.sha, "approved": cfg.approved, "draft": draft, "diagnostics": diags, "env_present": cfg.admin_view(pid)["env_present"]}
    if any(d["severity"] == "error" for d in diags):
        return {**base, "ok": False, "executed": False, "latency_ms": 0, "message": diags[0]["message"]}
    if not draft and not cfg.approved:
        return {**base, "ok": False, "executed": False, "latency_ms": 0,
                "message": "Code enregistré non approuvé : il n'est pas exécuté. Relisez-le dans l'éditeur puis « Tester » (le code affiché est exécuté) ou approuvez-le."}
    cfg = cfg.model_copy(update={"timeout_s": min(cfg.timeout_s, TEST_TIMEOUT_MAX)})
    prov = rt.CodeProvider(cfg, pid, detail=True, use_cache=False, actor=_actor(), track=False)
    _audit("llm_custom_test", pid, cid, sha256=cfg.sha, draft=draft)   # avant l'exécution : un test non tracé n'est pas lancé
    t0 = time.perf_counter()
    out: dict[str, Any] = {**base, "executed": True}
    try:
        out["limits"] = prov.limits()
        sample = prov.complete(TEST_PROMPT, [{"role": "user", "content": "ping"}], TEST_MAX_TOKENS)
        out["sample"] = rt.mask(sample, rt.secrets_of(cfg))[:300]
        out["usage"] = dict(prov.last_usage) if prov.last_usage else None   # L94 : cliché déjà en types simples
        chunks = list(prov.stream(TEST_PROMPT, [{"role": "user", "content": "ping"}], TEST_MAX_TOKENS))
        out["stream"] = {"chunks": len(chunks), "chars": sum(len(c) for c in chunks)}
    except rt.CustomCodeError as exc:
        ms = int((time.perf_counter() - t0) * 1000)
        d = [{"severity": "error", "line": exc.line, "col": 0, "message": str(exc)}] if exc.line else []
        return {**out, "ok": False, "latency_ms": ms, "message": str(exc), "diagnostics": diags + d}
    except Exception as exc:  # noqa: BLE001 — défensif : message masqué, jamais de valeur de variable
        ms = int((time.perf_counter() - t0) * 1000)
        return {**out, "ok": False, "latency_ms": ms, "message": rt.mask(f"Échec inattendu du test ({type(exc).__name__} : {exc})", rt.secrets_of(cfg))[:400]}
    ms = int((time.perf_counter() - t0) * 1000)
    return {**out, "ok": True, "latency_ms": ms, "message": f"Fournisseur par code exécuté en {ms} ms (complete puis stream)."}


# ---- packages de l'instance --------------------------------------------------------------------------------------------------------

def _pk(fn, *a: Any) -> Any:
    try:
        return fn(*a)
    except pk.PackageError as exc:
        raise HTTPException(status_code=exc.status, detail=str(exc)) from None


@router.get("/packages")
def packages_view() -> Any:
    _on()
    return pk.view()


@router.post("/packages/install")
def packages_install(body: dict[str, Any] = Body(...)) -> Any:
    _on()
    reqs = body.get("requirements")
    if isinstance(reqs, str):
        reqs = reqs.splitlines()
    if not isinstance(reqs, list):
        raise HTTPException(status_code=422, detail="« requirements » : liste de lignes attendue.")
    clean = _pk(pk.check_requirements, reqs)
    _audit_pk("llm_custom_packages_install", items=clean)
    return _pk(pk.install_list, clean, _actor())


@router.post("/packages/upload")
async def packages_upload(file: UploadFile = File(...)) -> Any:
    _on()
    data = await file.read(pk.upload_max() + 1)
    res = _pk(pk.save_upload, file.filename or "", data, _actor())
    _audit_pk("llm_custom_packages_upload", name=res["name"], sha256=res["sha256"], size=res["size"])
    return {**res, **pk.view()}


@router.post("/packages/install-uploads")
def packages_install_uploads(body: dict[str, Any] = Body(...)) -> Any:
    _on()
    names = body.get("names")
    if not isinstance(names, list) or not all(isinstance(n, str) for n in names):
        raise HTTPException(status_code=422, detail="« names » : liste de noms de fichiers téléversés attendue.")
    _audit_pk("llm_custom_packages_install_uploads", items=names[:30])
    return _pk(pk.install_uploads, names[:30], _actor())


@router.delete("/packages/uploads/{name}")
def packages_remove_upload(name: str) -> Any:
    _on()
    _audit_pk("llm_custom_packages_remove_upload", name=name[:160])
    return _pk(pk.remove_upload, name)


@router.post("/packages/reset")
def packages_reset() -> Any:
    _on()
    _audit_pk("llm_custom_packages_reset")
    return _pk(pk.reset, _actor())


def _audit_pk(action: str, **detail: Any) -> None:
    if access.admin_audit is not None:
        access.admin_audit(_actor(), action, "llm-packages", **detail)
