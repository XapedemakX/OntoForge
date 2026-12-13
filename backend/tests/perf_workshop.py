"""L62 : banc de mesure de la latence serveur de l'atelier (pas un test : utilisé par ``test_l62_perf.py`` et en ligne de commande).

- Projet réaliste : ontologie automaint, une séance de 300 post-it (30 groupes, 40 liens, 120 gommettes), glossaire de 200 termes,
  100 règles, 60 questions, 80 sources, 4 séances, 3 instantanés, 20 demandes, 30 contributions.
- Latence d'un disque FUSE simulée (``FuseLatency``) sous le dossier de données seulement : ouverture, fsync, renommage,
  suppression (``lat`` ms chacun), ``stat`` (``stat_ms``) ; aucune lecture n'est cachée par le noyau simulé.
- Authentification active (comme en production), écritures avec ``If-Match: *``.

Usage : ``cd backend && python -m tests.perf_workshop [latence_ms] [répétitions]``.
"""
from __future__ import annotations

import builtins
import contextlib
import io
import os
import statistics
import string
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Callable, Optional

PW = "-".join(["banc", "latence", "essai"])   # secret de test assemblé à l'exécution
SEAT = "X-Workshop-Seat"


class FuseLatency:
    """Ajoute une latence aux appels système qui touchent ``root`` ; compte les appels par type (``counts``)."""

    def __init__(self, root: str, lat_ms: float = 50.0, stat_ms: float = 2.0) -> None:
        self.root = os.path.realpath(root)
        self.lat = lat_ms / 1000.0
        self.stat = stat_ms / 1000.0
        self.counts: dict[str, int] = {}
        self.trace: Optional[list] = None   # liste (type, nom de fichier) si on veut le détail
        self._lock = threading.Lock()
        self._orig: dict[str, Any] = {}

    def _hit(self, p: Any) -> bool:
        if isinstance(p, int):
            return False
        try:
            s = os.fspath(p)
        except TypeError:
            return False
        if isinstance(s, bytes):
            s = s.decode("utf-8", "replace")
        return os.path.abspath(s).startswith(self.root)

    def _count(self, k: str) -> None:
        with self._lock:
            self.counts[k] = self.counts.get(k, 0) + 1

    def _wrap(self, mod: Any, name: str, kind: str, cost: Callable[[], float], arg: int = 0) -> None:
        orig = getattr(mod, name)
        self._orig[(id(mod), name)] = (mod, name, orig)
        me = self

        def f(*a, **kw):
            if len(a) > arg and me._hit(a[arg]):
                me._count(kind)
                if me.trace is not None:
                    me.trace.append((kind, os.path.basename(os.fspath(a[arg]))))
                c = cost()
                if c:
                    time.sleep(c)
            return orig(*a, **kw)
        setattr(mod, name, f)

    def start(self) -> "FuseLatency":
        L = lambda: self.lat   # noqa: E731
        S = lambda: self.stat   # noqa: E731
        self._wrap(builtins, "open", "open", L)
        self._wrap(io, "open", "open", L)
        self._wrap(os, "open", "open", L)
        self._wrap(os, "replace", "rename", L)
        self._wrap(os, "rename", "rename", L)
        self._wrap(os, "unlink", "unlink", L)
        self._wrap(os, "stat", "stat", S)
        orig_fsync = os.fsync
        self._orig[(id(os), "fsync")] = (os, "fsync", orig_fsync)
        me = self

        def fsync(fd):
            me._count("fsync")
            time.sleep(me.lat)
            return orig_fsync(fd)
        os.fsync = fsync
        return self

    def stop(self) -> None:
        for mod, name, orig in self._orig.values():
            setattr(mod, name, orig)
        self._orig.clear()

    def reset(self) -> None:
        with self._lock:
            self.counts = {}


# ---- jeu de données ----------------------------------------------------------------------------------------------------

def seed(pid: str, sizes: Optional[dict] = None) -> dict:
    """Remplit l'atelier du projet ``pid`` directement par les services (sans contexte de requête). Renvoie des identifiants utiles."""
    from ontoforge.projects import store
    from ontoforge.workshop import board, service as svc, snapshots as snaps
    from ontoforge.workshop.model import Participant
    z = {"notes": 300, "terms": 200, "rules": 100, "questions": 60, "sources": 80, "sessions": 4, "groups": 30, "links": 40,
         "dots": 120, "snapshots": 3, **(sizes or {})}
    p = store.get(pid)
    ws = svc.state(p)
    sids = [svc.create_session(ws, {"title": f"Séance {i + 1}"}).id for i in range(z["sessions"])]
    sid = sids[0]
    s0 = svc.find(ws.sessions, sid, "x")
    s0.participants = [Participant(id=f"p{i}", first_name=f"Prenom{chr(65 + i)}", role="métier") for i in range(8)]
    s0.dots_per_person = 20
    words = ["Véhicule", "Atelier", "Pièce", "Intervention", "Technicien", "Contrat", "Garantie", "Client", "Devis", "Facture"]
    terms = [svc.create_term(ws, {"term": f"{words[i % 10]} {i}", "definition": f"Définition du terme {i}, assez longue pour être réaliste " * 3,
                                  "synonyms": [f"syn{i}a", f"syn{i}b"], "status": ("heard", "defined", "validated")[i % 3],
                                  "origin": {"session_id": sid}}) for i in range(z["terms"])]
    for i in range(z["questions"]):
        svc.create_question(ws, {"text": f"Quels {words[i % 10].lower()}s sont liés à la pièce {i} ?", "priority": ("must", "should", "later")[i % 3]})
    for i in range(z["sources"]):
        svc.create_data_source(ws, {"concept": f"Concept {i}", "term_id": terms[i % len(terms)].id, "system": f"SI-{i % 7}", "pivot_id": f"id{i}"})
    for i in range(z["rules"]):
        svc.create_rule(ws, {"text": f"Une intervention {i} doit avoir un technicien", "code": f"BR-{i:03d}", "severity": "medium",
                             "related_terms": [terms[i % len(terms)].id, terms[(i + 7) % len(terms)].id],
                             "logic": {"condition": {"entity": "Intervention", "attribute": "statut", "operator": "equals", "value": "close"},
                                       "action": {"entity": "Intervention", "attribute": "technicien", "operator": "must_not_be_empty"}}})
    for i in range(30):
        svc.create_open_point(ws, {"text": f"Point ouvert {i}"})
    store.save(p)
    t = svc.iso()
    b = board.Board()
    for i in range(z["groups"]):
        b.groups.append(board.Group(id=f"g-{i:08x}", session_id=sid, phase="discovery", name=f"Groupe {i}", x=i * 50.0, y=0.0,
                                    created_at=t, updated_at=t, created_by="alice"))
    for i in range(z["notes"]):
        b.notes.append(board.Note(id=f"n-{i:08x}", session_id=sid, phase="discovery", nature=board.NATURES[i % 5], text=f"Post-it numéro {i} " * 4,
                                  x=float(i % 40) * 30, y=float(i // 40) * 30, group_id=f"g-{i % z['groups']:08x}" if i % 3 == 0 else None,
                                  author=board.Author(kind="human", login="alice" if i % 2 else "bob", name="Prenom"), created_at=t, updated_at=t))
    for i in range(z["links"]):
        b.links.append(board.Link(id=f"l-{i:08x}", session_id=sid, source=f"g-{i % z['groups']:08x}", target=f"g-{(i + 1) % z['groups']:08x}",
                                  label=f"lien {i}", created_at=t, updated_at=t, created_by="alice"))
    for i in range(z["dots"]):
        b.dots.append(board.Dot(id=f"d-{i:08x}", session_id=sid, phase="framing", author=f"u{i % 6}", target_kind="note",
                                target_id=f"n-{i % z['notes']:08x}", created_at=t))
    board.save(pid, b)
    for k in range(z["snapshots"]):
        snaps.take(pid, ws, sid, {"label": f"Instantané {k}"})
    return {"sid": sid, "sids": sids, "terms": [x.id for x in terms], "rules": [x.id for x in ws.rules]}


# ---- banc --------------------------------------------------------------------------------------------------------------

class Bench:
    """Application avec authentification, un projet réaliste, la main du scribe prise par alice."""

    def __init__(self, data_dir: str, sizes: Optional[dict] = None) -> None:
        from fastapi.testclient import TestClient
        from ontoforge.auth import limiter, passwords
        os.environ["ONTOFORGE_DATA"] = data_dir
        for k in ("ONTOFORGE_PUBLIC", "ONTOFORGE_AUTH_USERS_FILE", "ONTOFORGE_AUTH_ADMINS"):
            os.environ.pop(k, None)
        os.environ["ONTOFORGE_RATE_LIMIT"] = "0"
        h = passwords.hash_password(PW)
        os.environ["ONTOFORGE_AUTH"] = "password"
        os.environ["ONTOFORGE_SECRET_KEY"] = "".join(string.ascii_letters[:24]) * 2
        os.environ["ONTOFORGE_AUTH_USERS"] = ";".join(f"{u}:{h}" for u in ("alice", "bob"))
        limiter.reset()
        limiter.allow = lambda *a, **k: True   # banc : les plafonds par minute de l'atelier ne mesurent rien ici
        from ontoforge.main import create_app
        from ontoforge.settings import store as settings_store
        settings_store.load(persist=True)   # comme en production : settings.json existe dans le dossier de données
        self.app = create_app()
        self.c = TestClient(self.app, base_url="https://testserver")
        r = self.c.post("/api/auth/login", json={"username": "alice", "password": PW})
        assert r.status_code == 200, r.text
        self.h = {"X-CSRF-Token": r.json()["csrf"], "If-Match": "*"}
        r = self.c.post("/api/projects", json={"name": "Atelier banc", "sample": "automaint"}, headers=self.h)
        assert r.status_code in (200, 201), r.text
        self.pid = r.json()["id"]
        assert self.c.post(f"/api/projects/{self.pid}/access/members", json={"login": "bob", "role": "editor"}, headers=self.h).status_code == 200
        self.ids = seed(self.pid, sizes)
        self.sid = self.ids["sid"]
        r = self.c.post(self.url("/scribe"), json={"force": True}, headers=self.h)
        assert r.status_code == 200, r.text
        self.h[SEAT] = r.json()["seat"]
        for i in range(21):
            r = self.c.post(self.url("/requests"), json={"session_id": self.sid, "kind": ("raise_hand", "pause", "clarification")[i % 3],
                                                          "text": f"demande {i}"}, headers=self.h)
            assert r.status_code == 201, r.text
            if i < 19:   # une demande ouverte par type et par compte : les autres sont traitées (gardées pour le compte rendu)
                assert self.c.post(self.url(f"/requests/{r.json()['id']}/dismiss"), headers=self.h).status_code == 200
        for i in range(30):
            r = self.c.post(self.url("/inbox"), json={"kind": "term", "session_id": self.sid, "text": f"proposition {i}"}, headers=self.h)
            assert r.status_code == 201, r.text
        self.n = 0

    def url(self, path: str = "") -> str:
        return f"/api/projects/{self.pid}/workshop{path}"

    def call(self, method: str, path: str, body: Any = None, expect: tuple = (200, 201)) -> Any:
        r = self.c.request(method, self.url(path), json=body, headers=self.h)
        assert r.status_code in expect, f"{method} {path} -> {r.status_code} {r.text[:300]}"
        return r

    def scenarios(self) -> list[tuple[str, Callable[[], Any]]]:
        """(nom, action) : chaque action est rejouable (identifiants frais ou mêmes champs)."""
        sid = self.sid
        t0 = self.ids["terms"][0]

        def move():
            self.n += 1
            return self.call("PUT", "/board/notes/n-00000001", {"x": float(self.n % 500), "y": 10.0})

        def add_note():
            r = self.call("POST", "/board/notes", {"session_id": sid, "text": "nouveau", "x": 1, "y": 2})
            self.call("DELETE", f"/board/notes/{r.json()['id']}")
            return r

        def move_group():
            self.n += 1
            return self.call("PUT", "/board/groups/g-00000001", {"x": float(self.n % 500)})

        def add_link():
            r = self.call("POST", "/board/links", {"session_id": sid, "source": {"kind": "note", "id": "n-00000004"},
                                                   "target": {"kind": "note", "id": "n-00000005"}, "label": "x"})
            self.call("DELETE", f"/board/links/{r.json()['id']}")
            return r

        def dot():
            r = self.call("POST", "/board/dots", {"session_id": sid, "target": {"kind": "note", "id": "n-00000007"}})
            self.call("DELETE", f"/board/dots/{r.json()['id']}")
            return r

        def toggle():
            self.n += 1
            return self.call("PUT", f"/sessions/{sid}", {"show_reactions": bool(self.n % 2)})

        def timer():
            self.n += 1
            return self.call("PUT", f"/sessions/{sid}", {"timer": "start" if self.n % 2 else "pause"})

        def term():
            self.n += 1
            return self.call("PUT", f"/glossary/{t0}", {"definition": f"déf {self.n}"})

        def settings():
            self.n += 1
            return self.call("PUT", "/settings", {"ai_enabled": bool(self.n % 2)})

        def request():
            r = self.call("POST", "/requests", {"session_id": sid, "kind": "raise_hand", "text": "parole"})
            self.call("POST", f"/requests/{r.json()['id']}/dismiss")
            return r

        def onto_op():
            self.n += 1
            r = self.c.post(f"/api/projects/{self.pid}/ops", json={"ops": [{"op": "set_label", "iri": "https://w3id.org/ontoforge/automaint#Vehicle",
                                                                           "lang": "fr", "text": f"Véhicule {self.n}"}]}, headers=self.h)
            assert r.status_code == 200 and r.json().get("ok") is not False, r.text[:300]
            return r

        # L63 : écritures lourdes du glossaire, chacune chronométrée seule (préparation hors chrono) : la durée rendue est celle
        # de la seule route mesurée
        def timed(method: str, path: str, body: Any = None) -> float:
            t = time.perf_counter()
            r = self.call(method, path, body)
            self.last = r
            return (time.perf_counter() - t) * 1000

        t1, t2 = self.ids["terms"][1], self.ids["terms"][2]
        r0 = self.ids.get("rules", [None])[0]

        def promote():
            self.n += 1
            x = self.call("POST", "/glossary", {"term": f"Promu {self.n}", "definition": "à promouvoir", "origin": {"session_id": sid}}).json()
            return timed("POST", f"/glossary/{x['id']}/promote", {"kind": "class", "name": f"Promu{self.n}"})

        def to_term():
            self.n += 1
            g = self.call("POST", "/board/groups", {"session_id": sid, "name": f"Groupe neuf {self.n}", "x": 1, "y": 1}).json()
            return timed("POST", f"/board/groups/{g['id']}/to-term", {})

        def dz_create():
            ms = timed("POST", "/disagreements", {"session_id": sid, "kind": "two_words", "term_id": t1, "other_term_id": t2})
            self.call("DELETE", f"/disagreements/{self.last.json()['id']}")
            return ms

        def dz_update():
            d = self.call("POST", "/disagreements", {"session_id": sid, "kind": "same_word", "term_id": t1, "definition": "autre"}).json()
            ms = timed("PUT", f"/disagreements/{d['id']}", {"reason": f"raison {self.n}"})
            self.call("DELETE", f"/disagreements/{d['id']}")
            return ms

        def dz_delete():
            d = self.call("POST", "/disagreements", {"session_id": sid, "kind": "same_word", "term_id": t1, "definition": "autre"}).json()
            return timed("DELETE", f"/disagreements/{d['id']}")

        def resolve():
            return timed("POST", f"/glossary/{t1}/disagreement", {"kind": "two_words", "other_term_id": t2, "outcome": "keep_both"})

        def rule_link():
            ms = timed("POST", f"/rules/{r0}/terms", {"term_id": t0})
            self.call("DELETE", f"/rules/{r0}/terms/{t0}")
            return ms

        def rule_unlink():
            self.call("POST", f"/rules/{r0}/terms", {"term_id": t0})
            return timed("DELETE", f"/rules/{r0}/terms/{t0}")

        def get_project():
            r = self.c.get(f"/api/projects/{self.pid}", headers=self.h)
            assert r.status_code == 200
            return r

        return [
            ("POST ops (éditeur, témoin)", onto_op), ("GET project (témoin)", get_project),
            ("PUT board/notes (déplacer)", move), ("POST+DELETE board/notes", add_note), ("PUT board/groups (déplacer)", move_group),
            ("POST+DELETE board/links", add_link), ("POST+DELETE board/dots", dot), ("PUT sessions (interrupteur)", toggle),
            ("PUT sessions (minuteur)", timer), ("PUT glossary/{id}", term), ("PUT settings (IA)", settings),
            ("POST requests + dismiss", request),
            ("POST glossary/promote (seule)", promote), ("POST groups/to-term (seule)", to_term),
            ("POST disagreements (seule)", dz_create), ("PUT disagreements (seule)", dz_update), ("DELETE disagreements (seule)", dz_delete),
            ("POST glossary/disagreement (seule)", resolve), ("POST rules/terms (seule)", rule_link), ("DELETE rules/terms (seule)", rule_unlink),
            ("GET workshop", lambda: self.call("GET", "")), ("GET board", lambda: self.call("GET", f"/board?session_id={sid}")),
            ("GET inbox", lambda: self.call("GET", "/inbox")), ("GET requests", lambda: self.call("GET", f"/requests?session_id={sid}")),
            ("GET projection", lambda: self.call("GET", f"/sessions/{sid}/projection")),
        ]


def measure(b: Bench, fuse: Optional[FuseLatency], reps: int = 5, only: Optional[set] = None) -> list[dict]:
    """Médiane et maximum par scénario (en ms) ; pour les scénarios composés (POST+DELETE), le temps de l'ensemble."""
    out = []
    for name, fn in b.scenarios():
        if only and name not in only and not any(o in name for o in only):   # L63 : filtre par nom exact ou fragment
            continue
        fn()   # échauffement (caches, imports)
        ts = []
        if fuse:
            fuse.reset()
        for _ in range(reps):
            t = time.perf_counter()
            v = fn()
            ts.append(v if isinstance(v, float) else (time.perf_counter() - t) * 1000)   # L63 : durée rendue par le scénario
        counts = {k: round(v / reps, 1) for k, v in sorted((fuse.counts if fuse else {}).items())}
        out.append({"name": name, "median_ms": round(statistics.median(ts), 1), "max_ms": round(max(ts), 1), "io": counts})
    return out


def main(argv: list[str]) -> None:
    lat = float(argv[1]) if len(argv) > 1 else 50.0
    reps = int(argv[2]) if len(argv) > 2 else 5
    only = set(argv[3].split(",")) if len(argv) > 3 else None   # L63 : ex. « seule » pour les seules écritures du glossaire
    with tempfile.TemporaryDirectory() as d:
        b = Bench(d)
        fuse = FuseLatency(d, lat).start() if lat > 0 else None
        try:
            for row in measure(b, fuse, reps, only):
                print(f"{row['name']:<32} médiane {row['median_ms']:>8.1f} ms   max {row['max_ms']:>8.1f} ms   E/S {row['io']}")
        finally:
            if fuse:
                fuse.stop()


if __name__ == "__main__":
    main(sys.argv)
