"""Archive de projet .krk : export et import d'un projet complet (L59, CONTRACTS.md §23)."""
from __future__ import annotations

from fastapi import APIRouter, File, Form, Query, UploadFile
from fastapi.responses import JSONResponse, Response

from ..collab import access
from ..localstore import store as ls
from ..projects import krk
from ..workshop import service as ws_svc
from ._common import load_project
from .projects import summary

router = APIRouter(prefix="/api", tags=["projects"])


def _refuse(exc: krk.KrkError) -> JSONResponse:
    return JSONResponse({"detail": access.msg(exc.fr, exc.en), "code": exc.code}, status_code=exc.status,
                        headers={"Cache-Control": "no-store"})


def _busy(exc: ls.StoreError) -> JSONResponse:
    retry = getattr(exc, "retry_after", None)
    return JSONResponse({"detail": str(exc), "code": "busy" if retry else "store"}, status_code=exc.status,
                        headers={"Retry-After": str(retry)} if retry else None)


@router.get("/projects/{pid}/export.krk")
def export_krk(pid: str, workshop: bool = Query(True), local_data: bool = Query(True)) -> Response:
    """Archive complète du projet ; un lecteur reçoit ce qu'il voit (voir CONTRACTS §23)."""
    p = load_project(pid)
    c = access.current()
    role = access.role_for(pid, c.identity) if c is not None else "owner"
    user = c.identity.user if c is not None else None
    role = role or "reader"
    # SEC-L60-03 : comme GET …/requests, qui ne tient pas la main ne reçoit en clair que ses propres demandes (propriétaire excepté)
    full = role == "owner" or (role == "editor" and (ws_svc.scribe_view(pid) or {}).get("login") == user)
    try:
        with ls.load_slot():
            data = krk.export_archive(p, role=role, user=user, include_workshop=workshop, include_local_data=local_data,
                                      requests_full=full)
    except krk.KrkError as exc:
        return _refuse(exc)
    except ls.StoreError as exc:
        return _busy(exc)
    return Response(content=data, media_type=krk.MEDIA_TYPE, headers={
        "Content-Disposition": f'attachment; filename="{p.id}{krk.EXTENSION}"', "Cache-Control": "no-store"})


@router.post("/projects/import-krk", status_code=201)
def import_krk(file: UploadFile = File(...), workshop: bool = Form(True), local_data: bool = Form(True)):
    """Crée un NOUVEAU projet depuis une archive .krk (jamais d'écrasement) ; il appartient au compte qui importe."""
    from ..auth import limiter
    c = access.current()
    ident = c.identity if c is not None else access.Identity()
    lim = krk.limits()
    if not limiter.allow(f"krk-import:{ident.user}", lim["per_minute"]):
        return _refuse(krk.KrkError(429, "krk_rate", f"Trop d'imports : {lim['per_minute']} par minute au plus.",
                                    f"Too many imports: at most {lim['per_minute']} per minute."))
    raw = file.file.read(lim["max_mb"] * krk.MB + 1)
    try:
        with ls.load_slot():
            out = krk.import_archive(raw, owner=ident.user if ident.auth else None, include_workshop=workshop,
                                     include_local_data=local_data)
    except krk.KrkError as exc:
        return _refuse(exc)
    except ls.StoreError as exc:
        return _busy(exc)
    p = out["project"]
    if ident.auth:
        access.log(p.id, ident.user, "import_krk")
    return {"project": summary(p, "owner", ident.user if ident.auth else None), "warnings": out["warnings"], "source": out["source"]}
