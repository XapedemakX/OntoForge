"""L95 : « Guess it » (Devinette) arrêtée sur le triplestore local (« mémoire ou temps CPU plafonnés, code -6 »).

Cause établie (journal/L95/rapport.md) : pas le volume de données. À l'ouverture de la base (lecture seule), RocksDB lance de nombreux fils
courts ; la glibc réserve pour chacun une arène de 64 Mo d'ADRESSES. Sous RLIMIT_AS (640 Mo, deploy/cloudrun/env.yaml), la création d'un
fil échouait au hasard (« Resource temporarily unavailable », SIGABRT = code -6), quelle que soit la requête. La Devinette envoie
plusieurs requêtes par chargement (comptage, pages, libellés) : elle y était la plus exposée.
Correctifs (D-L95-03), plafonds inchangés : deux arènes dans le fils (``_worker.light_malloc``), un seul rejeu si un fil n'a pas pu
démarrer, chargement de la Devinette par paquets réduits de moitié sur un plafond, puis arrêt propre avec un message clair.
"""
from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from ontoforge.localstore import runner
from ontoforge.queries import akinator as ak, akinator_load as akl
from ontoforge.queries.endpoint import CappedError, EndpointError, QueryResult
from ontoforge.queries.vocabulary import Vocabulary

ROOT = Path(__file__).resolve().parents[2]
AM = "https://w3id.org/ontoforge/automaint#"
U = lambda x: {"type": "uri", "value": x}          # noqa: E731
L = lambda x: {"type": "literal", "value": x}      # noqa: E731
CAPS = {"ONTOFORGE_LOCAL_STORE_SLOTS": "1", "ONTOFORGE_LOCAL_STORE_MEMORY_MB": "640", "ONTOFORGE_LOCAL_STORE_MAX_TRIPLES": "50000",
        "ONTOFORGE_LOCAL_STORE_MAX_UPLOAD_MB": "5", "ONTOFORGE_LOCAL_STORE_TOTAL_MB": "64"}   # deploy/cloudrun/env.yaml


@pytest.fixture(scope="module")
def vocab():
    return Vocabulary(json.loads((ROOT / "qgi/fixtures/vocabulary.automaint.json").read_text(encoding="utf-8")))


def fake_source(n: int, cap_over: int = 10**9, cap_count: bool = False, cap_labels_over: int = 10**9):
    """Exécuteur factice : `n` modèles ; plafond (CappedError) au-delà de `cap_over` individus par page ou `cap_labels_over` cibles."""
    calls: list[str] = []

    def ex(sparql: str, limit: int) -> QueryResult:
        calls.append(sparql)
        if "COUNT" in sparql:
            if cap_count:
                raise CappedError("La requête a été arrêtée sur le triplestore local (mémoire ou temps CPU plafonnés, code -6).", 502)
            return QueryResult(columns=["n"], rows=[{"n": L(str(n))}], truncated=False, elapsed_ms=1)
        if "LIMIT" in sparql and "OFFSET" in sparql:
            size = int(sparql.split("LIMIT ")[1].split()[0])
            off = int(sparql.split("OFFSET ")[1].split()[0])
            if size > cap_over:
                raise CappedError("plafond", 502)
            rows = []
            for i in range(off, min(off + size, n)):
                s = U(f"{AM}m{i:05d}")
                rows += [{"s": s, "p": U(AM + "modelYear"), "o": L(str(2000 + i % 20))}, {"s": s, "p": U(AM + "madeBy"), "o": U(f"{AM}b{i % 7}")}]
            return QueryResult(columns=["s", "p", "o"], rows=rows, truncated=False, elapsed_ms=1)
        k = sparql.count(f"{AM}b".replace(AM, "am:")) or sparql.count("am:b")
        if k > cap_labels_over:
            raise CappedError("plafond", 502)
        return QueryResult(columns=["s", "p", "l"], rows=[], truncated=False, elapsed_ms=1)
    return ex, calls


# ---- chargement par paquets, arrêt propre ---------------------------------------------------------------------------------------

def test_capped_page_is_retried_in_smaller_packets(vocab):
    ex, calls = fake_source(500, cap_over=80)
    t = akl.build_table(vocab, AM + "VehicleModel", ex, "en")
    assert t.n == 500
    sizes = [int(c.split("LIMIT ")[1].split()[0]) for c in calls if "OFFSET" in c]
    assert sizes[:3] == [300, 150, 75] and max(s for s in sizes[2:]) <= 80


def test_capped_at_the_smallest_packet_stops_with_a_clear_message(vocab):
    ex, _ = fake_source(500, cap_over=1)
    with pytest.raises(ak.AkinatorError) as e:
        akl.build_table(vocab, AM + "VehicleModel", ex, "en")
    assert e.value.code == "too_heavy" and e.value.status == 503 and "code -6" not in str(e.value) and "classe plus petite" in str(e.value)


def test_capped_count_stops_with_the_same_clear_message(vocab):
    ex, _ = fake_source(10, cap_count=True)
    with pytest.raises(ak.AkinatorError) as e:
        akl.build_table(vocab, AM + "VehicleModel", ex, "en")
    assert e.value.code == "too_heavy" and str(e.value) == akl.TOO_HEAVY


def test_capped_labels_keep_the_table_with_local_names(vocab):
    ex, calls = fake_source(40, cap_labels_over=0)
    t = akl.build_table(vocab, AM + "VehicleModel", ex, "en")
    assert t.n == 40 and sum(1 for c in calls if "VALUES ?s" in c) >= 2   # paquets de libellés réduits, puis abandon sans erreur


def test_other_endpoint_errors_are_not_swallowed(vocab):
    def ex(sparql, limit):
        raise EndpointError("Délai dépassé", 504)
    with pytest.raises(EndpointError):
        akl.build_table(vocab, AM + "VehicleModel", ex, "en")


def test_english_message_exists():
    from ontoforge.api import akinator as api_ak
    assert api_ak._msg(akl.TOO_HEAVY, "en").startswith("Loading is too heavy") and api_ak._msg(akl.TOO_HEAVY, "fr") == akl.TOO_HEAVY


# ---- le fils du triplestore local ------------------------------------------------------------------------------------------------

def test_worker_limits_malloc_arenas_before_opening_the_store():
    src = (ROOT / "backend/ontoforge/localstore/_worker.py").read_text(encoding="utf-8")
    main = src.split("def main() -> None:")[1]
    assert main.lstrip().startswith("light_malloc()") and "mallopt(-8" in src


def _proc(code, err=b""):
    return subprocess.CompletedProcess([], code, b"" if code else b'{"form": "ASK", "boolean": true}', err)


def test_thread_start_failure_is_recognised():
    assert runner.thread_start_failed(_proc(-6, b"terminate called after throwing an instance of 'std::system_error'\n  what():  Resource temporarily unavailable\n"))
    assert not runner.thread_start_failed(_proc(-6, b"memory allocation of 4096 bytes failed"))
    assert not runner.thread_start_failed(_proc(-9))


class _P:
    id = "p-l95"


def _patched(monkeypatch, outcomes):
    from ontoforge import childproc
    from ontoforge.localstore import store as st
    seq = list(outcomes)
    n = {"calls": 0}

    def fake_run(*a, **kw):
        n["calls"] += 1
        return seq.pop(0)
    monkeypatch.setattr(childproc, "run_limited", fake_run)
    monkeypatch.setattr(st, "ensure", lambda pid, p: None)
    return n


THREAD = b"what():  Resource temporarily unavailable\n"


def test_runner_replays_once_after_a_thread_start_failure(monkeypatch):
    n = _patched(monkeypatch, [_proc(-6, THREAD), _proc(0)])
    assert runner.run_local(_P(), "ASK { ?s ?p ?o }").boolean is True and n["calls"] == 2


def test_runner_does_not_loop_and_raises_a_capped_error(monkeypatch):
    n = _patched(monkeypatch, [_proc(-6, THREAD), _proc(-6, THREAD), _proc(0)])
    with pytest.raises(CappedError) as e:
        runner.run_local(_P(), "ASK { ?s ?p ?o }")
    assert n["calls"] == 2 and e.value.status == 502


def test_runner_does_not_replay_other_failures(monkeypatch):
    n = _patched(monkeypatch, [_proc(-9), _proc(0)])
    with pytest.raises(CappedError):
        runner.run_local(_P(), "ASK { ?s ?p ?o }")
    assert n["calls"] == 1
    n = _patched(monkeypatch, [_proc(1, b"boom"), _proc(0)])
    with pytest.raises(EndpointError) as e:
        runner.run_local(_P(), "ASK { ?s ?p ?o }")
    assert not isinstance(e.value, CappedError) and n["calls"] == 1


# ---- reproduction : plafonds de Cloud Run, jeu de données proche du plafond de triplets ------------------------------------------

def big_dataset(n_vehicles: int = 3100) -> bytes:
    """Jeu automaint gonflé (hors dépôt, généré) : véhicules, modèles, clients, relevés ; ~45 000 triplets avec l’ontologie (plafond : 50 000)."""
    out = ["@prefix am: <https://w3id.org/ontoforge/automaint#> .", "@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .",
           "@prefix xsd: <http://www.w3.org/2001/XMLSchema#> ."]
    for m in range(60):
        out.append(f'am:gm{m} a am:VehicleModel ; rdfs:label "Model {m}" ; am:modelYear {2000 + m % 25} ; am:madeBy am:brand_g{m % 12} .')
    for b in range(12):
        out.append(f'am:brand_g{b} a am:Brand ; rdfs:label "Brand {b}" .')
    for c in range(300):
        out.append(f'am:gc{c} a am:Customer ; rdfs:label "Customer {c}" .')
    for i in range(n_vehicles):
        cls = ("am:CombustionVehicle", "am:ElectricVehicle", "am:Vehicle")[i % 3]
        out.append(f'am:gv{i} a {cls} ; rdfs:label "Vehicle {i}" ; am:ofModel am:gm{i % 60} ; am:ownedBy am:gc{i % 300} ; '
                   f'am:firstRegistrationDate "{2010 + i % 15}-0{1 + i % 9}-1{i % 10}T00:00:00"^^xsd:dateTime ; '
                   f'am:vin "VIN{i:08d}" ; am:registrationNumber "AB-{i:03d}-CD" ; am:powerKw {50 + i % 90} ; am:hasMileageReading am:gk{i}a, am:gk{i}b .')
        for k in "ab":
            out.append(f"am:gk{i}{k} a am:MileageReading ; am:readingMileageKm {1000 * (i % 97) + (k == 'b')} .")
    return "\n".join(out).encode("utf-8")


@pytest.fixture(scope="module")
def capped_env():
    saved = {k: os.environ.get(k) for k in [*CAPS, "ONTOFORGE_AKINATOR"]}
    os.environ.update({**CAPS, "ONTOFORGE_AKINATOR": "1"})
    from ontoforge.main import app
    c = TestClient(app)
    pid = c.post("/api/projects", json={"name": "AM-L95", "sample": "automaint"}).json()["id"]
    r = c.post(f"/api/projects/{pid}/store/load", files={"file": ("big.ttl", big_dataset(), "text/turtle")}, data={"inference": "none"})
    assert r.status_code == 200, r.text
    yield c, pid, r.json()
    for k, v in saved.items():
        if v is None:
            os.environ.pop(k, None)
        else:
            os.environ[k] = v


@pytest.mark.skipif(os.name != "posix", reason="RLIMIT_AS : Linux")
def test_big_dataset_under_cloud_run_caps_queries_never_abort(capped_env):
    c, pid, stats = capped_env
    assert stats.get("triples", 0) > 40_000
    from ontoforge.api._common import load_project
    p = load_project(pid)
    q = ("PREFIX am: <https://w3id.org/ontoforge/automaint#>\nSELECT (COUNT(DISTINCT ?s) AS ?n) WHERE { VALUES ?c { am:Vehicle "
         "am:CombustionVehicle am:ElectricVehicle } ?s a ?c . FILTER(isIRI(?s)) }")
    for _ in range(25):   # avant L95 : environ une requête sur quatre arrêtée (code -6) sur la machine de recette, à 640 Mo
        assert int(runner.run_local(p, q, 1).rows[0]["n"]["value"]) == 3100


@pytest.mark.skipif(os.name != "posix", reason="RLIMIT_AS : Linux")
@pytest.mark.parametrize("cls", ["Vehicle", "MileageReading", "Customer"])
def test_big_dataset_guess_it_loads_or_stops_cleanly(capped_env, cls):
    c, pid, _ = capped_env
    akl.CACHE.drop(lambda k: True)
    r = c.post(f"/api/projects/{pid}/query/akinator/step", json={"class": AM + cls, "endpoint": {"kind": "local"}, "lang": "en", "refresh": True})
    assert "code -6" not in r.text
    assert r.status_code == 200 or r.headers.get("X-Akinator-Code") in ("too_heavy", "too_many"), r.text
    if r.status_code == 200:
        assert r.json()["total"] > 0
