import os, pathlib, sys
import pytest
# L39-secu (SEC-10) : le limiteur de débit est coupé pour la suite (des centaines d'appels en une minute depuis la même adresse) ;
# tests/test_sec_ratelimit.py l'active explicitement.
os.environ.setdefault("ONTOFORGE_RATE_LIMIT", "0")
# Revue S-17 (L74) : ``ontoforge.main`` crée son application de module à l'import. Importée la première fois par un test qui vient de poser
# ONTOFORGE_AUTH=password (test_collab.py), elle restait figée avec l'authentification et les tests suivants recevaient 401. On l'importe
# donc ici, une fois, dans un environnement propre : sans authentification ni mode public, dossier de données jetable.
def _import_main_clean() -> None:
    import tempfile
    os.environ.setdefault("ONTOFORGE_DATA", tempfile.mkdtemp(prefix="ontoforge-tests-"))
    saved = {k: os.environ.pop(k) for k in ("ONTOFORGE_AUTH", "ONTOFORGE_PUBLIC", "ONTOFORGE_QUERY_CONFIG") if k in os.environ}
    sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
    try:
        import ontoforge.main  # noqa: F401
    finally:
        os.environ.update(saved)


_import_main_clean()
ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

@pytest.fixture
def samples_dir() -> pathlib.Path:
    return ROOT / "samples"


@pytest.fixture(autouse=True, scope="session")
def _isolated_data_dir(tmp_path_factory):
    """Isole les tests de tout dossier de données local (./data, settings.json résiduel)."""
    import os
    d = tmp_path_factory.mktemp("ontoforge-data")
    old = os.environ.get("ONTOFORGE_DATA")
    os.environ.setdefault("ONTOFORGE_DATA", str(d))
    yield
    if old is None and os.environ.get("ONTOFORGE_DATA") == str(d):
        del os.environ["ONTOFORGE_DATA"]
