"""L64 lot A (SRC-02) : translittération ASCII des noms, N02 (nom tiré du libellé d'une IRI opaque), option `ascii_names`, N03."""
from fastapi.testclient import TestClient

from ontoforge.core.names import ascii_names, to_ascii
from ontoforge.core.onto_model import Annotation, DatatypeProperty, ObjectProperty, OntClass, OntologyMeta, OntoModel
from ontoforge.core.project import MappingOptions, Project
from ontoforge.mapping.engine import analyze
from ontoforge.mapping.profiles import curiosity as cur, neo4j as neo
from ontoforge.mapping.rules.naming import is_opaque
from ontoforge.targets.curiosity import cs_ident

NS = "https://example.org/l64#"
SKOS_PREF = "http://www.w3.org/2004/02/skos/core#prefLabel"


def _onto() -> OntoModel:
    o = OntoModel(meta=OntologyMeta(iri=NS))
    o.classes[NS + "Équipement_de_levage"] = OntClass(iri=NS + "Équipement_de_levage")
    o.classes[NS + "XYZ_0000123"] = OntClass(iri=NS + "XYZ_0000123", labels={"fr": "Pompe à chaleur", "en": "Heat pump"})
    o.classes[NS + "XYZ_0000124"] = OntClass(iri=NS + "XYZ_0000124", labels={"en": "Heat pump"})
    o.object_properties[NS + "RO_0000050"] = ObjectProperty(iri=NS + "RO_0000050", domain=[NS + "XYZ_0000123"],
                                                            range=[NS + "Équipement_de_levage"], labels={"en": "part of"})
    return o


# ---- translittération -----------------------------------------------------------------------------------------------
def test_to_ascii_transliterates_accents_ligatures_and_special_letters():
    assert to_ascii("Équipement de levage") == "Equipement de levage"
    assert to_ascii("Pompe à chaleur") == "Pompe a chaleur"
    assert to_ascii("Œuvre") == "Oeuvre" and to_ascii("ŒUVRE") == "OEUVRE"
    assert to_ascii("Größe") == "Grosse" and to_ascii("Ørsted") == "Orsted" and to_ascii("æther") == "aether"
    assert to_ascii("Łódź") == "Lodz" and to_ascii("ﬁchier") == "fichier"
    assert to_ascii("plain") == "plain" and to_ascii("") == ""


def test_profiles_and_cs_ident_share_the_transliteration():
    assert cur.node_name("Équipement de levage") == "EquipementDeLevage"
    assert cur.node_name("Pompe à chaleur") == "PompeAChaleur"
    assert neo.node_name("Équipement de levage") == "EquipementDeLevage"
    assert neo.edge_name("Pompe à chaleur") == "POMPE_A_CHALEUR"
    assert neo.prop_name("Größe") == "grosse"
    assert cs_ident("Größe") == "Grosse" and cs_ident("Œuvre") == "Oeuvre"


def test_legacy_mode_keeps_previous_names():
    with ascii_names(False):
        assert cur.node_name("Équipement de levage") == "QuipementDeLevage"
        assert cur.node_name("Pompe à chaleur") == "PompeChaleur"
        assert cs_ident("Größe") == "Gr__e"


# ---- N02 ------------------------------------------------------------------------------------------------------------
def test_is_opaque():
    for loc in ("BFO_0000001", "NCBITaxon_9606", "Q42", "C12345", "123456", "0f8fad5b-d9cb-469f-a165-70867728950e"):
        assert is_opaque(loc), loc
    for loc in ("Person", "Step10", "Level2", "hasPart", "ISO9001x", "Model_3"):
        assert not is_opaque(loc), loc


def test_n02_names_from_label_in_reference_language_and_keeps_uri_key():
    for target, name in (("curiosity", "PompeAChaleur"), ("neo4j", "PompeAChaleur")):
        pg = analyze(_onto(), None, target, {}, {"name_lang": "fr"})
        assert name in pg.node_types
        nt = pg.node_types[name]
        assert NS + "XYZ_0000123" in nt.source
        f = next(f for f in pg.findings if f.id == f"N02:{NS}XYZ_0000123")
        assert f.severity == "review" and f.recommended == "label_name"
        assert {o.id for o in f.options} == {"label_name", "keep_iri"}
        assert "EquipementDeLevage" in pg.node_types


def test_n02_default_reference_language_is_en_and_collisions_are_deterministic():
    pg1 = analyze(_onto(), None, "curiosity")
    pg2 = analyze(_onto(), None, "curiosity")
    assert list(pg1.node_types) == list(pg2.node_types)
    names = set(pg1.node_types)
    assert "HeatPump" in names  # XYZ_0000123 (plus petite IRI) garde le nom
    assert "HeatPumpXYZ0000124" in names  # même libellé : suffixé par l'identifiant
    edges = {e.name for e in pg1.edge_types}
    assert "PartOf" in edges


def test_n02_keep_iri_option():
    pg = analyze(_onto(), None, "curiosity", {f"N02:{NS}XYZ_0000123": "keep_iri"})
    assert "XYZ0000123" in pg.node_types
    # l'attribution des noms ne dépend pas des choix : le second libellé reste suffixé (noms stables)
    assert "HeatPumpXYZ0000124" in pg.node_types
    f = next(f for f in pg.findings if f.id == f"N02:{NS}XYZ_0000123")
    assert f.chosen == "keep_iri"


def test_n02_skos_preflabel_wins_over_rdfs_label():
    o = OntoModel(meta=OntologyMeta(iri=NS))
    o.classes[NS + "C0001"] = OntClass(iri=NS + "C0001", labels={"en": "Generic label"},
                                       annotations=[Annotation(property=SKOS_PREF, value="Preferred term", lang="en")])
    o.datatype_properties[NS + "P0002"] = DatatypeProperty(iri=NS + "P0002", domain=[NS + "C0001"], labels={"en": "serial number"})
    pg = analyze(o, None, "neo4j")
    assert "PreferredTerm" in pg.node_types
    assert any(p.name == "serialNumber" for p in pg.node_types["PreferredTerm"].properties)


def test_no_n02_without_label_or_for_readable_names():
    o = OntoModel(meta=OntologyMeta(iri=NS))
    o.classes[NS + "C0001"] = OntClass(iri=NS + "C0001")
    o.classes[NS + "Person"] = OntClass(iri=NS + "Person", labels={"en": "Human being"})
    pg = analyze(o, None, "curiosity")
    assert not [f for f in pg.findings if f.rule == "N02"]
    assert "Person" in pg.node_types


# ---- option ascii_names, N03 ------------------------------------------------------------------------------------------
def test_legacy_project_keeps_names_and_lists_changes():
    pg = analyze(_onto(), None, "curiosity", {}, {"ascii_names": False})
    assert "QuipementDeLevage" in pg.node_types and "XYZ0000123" in pg.node_types
    n02 = next(f for f in pg.findings if f.id == f"N02:{NS}XYZ_0000123")
    assert n02.recommended == "keep_iri"
    n03 = [f for f in pg.findings if f.rule == "N03"]
    assert len(n03) == 1 and n03[0].severity == "info"
    assert "QuipementDeLevage → EquipementDeLevage" in n03[0].detail
    assert "XYZ0000123 → HeatPump" in n03[0].detail
    assert not [f for f in analyze(_onto(), None, "curiosity").findings if f.rule == "N03"]


def test_old_project_file_defaults_to_legacy_names():
    raw = Project(id="p", name="p", created_at="t", updated_at="t").model_dump_json()
    import json
    d = json.loads(raw)
    d.pop("mapping_options")
    assert Project.model_validate(d).mapping_options.ascii_names is False


def test_api_new_project_ascii_on_and_option_route(tmp_path, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_DATA", str(tmp_path))
    from ontoforge.main import app
    from ontoforge.projects import store
    c = TestClient(app)
    pid = c.post("/api/projects", json={"name": "l64"}).json()["id"]
    assert c.get(f"/api/projects/{pid}").json()["mapping_options"]["ascii_names"] is True
    assert c.put(f"/api/projects/{pid}/onto", json=_onto().model_dump(mode="json", by_alias=True)).status_code == 200
    pg = c.post(f"/api/projects/{pid}/analyze?target=curiosity").json()
    assert "EquipementDeLevage" in pg["node_types"]
    # projet antérieur : option absente du fichier
    p = store.get(pid)
    p.mapping_options = MappingOptions()
    store.save(p)
    pg = c.post(f"/api/projects/{pid}/analyze?target=curiosity").json()
    assert "QuipementDeLevage" in pg["node_types"]
    assert any(f["rule"] == "N03" for f in pg["findings"])
    files = c.get(f"/api/projects/{pid}/generate/curiosity")
    assert files.status_code == 200
    # un PUT du projet complet sans le champ ne remet pas l'option à faux
    body = c.get(f"/api/projects/{pid}").json()
    r = c.put(f"/api/projects/{pid}/mapping-options", json={"ascii_names": True, "name_lang": "FR"})
    assert r.status_code == 200 and r.json()["mapping_options"] == {"ascii_names": True, "name_lang": "fr"}
    body.pop("mapping_options")
    assert c.put(f"/api/projects/{pid}", json=body).json()["mapping_options"]["ascii_names"] is True
    pg = c.post(f"/api/projects/{pid}/analyze?target=curiosity").json()
    assert "EquipementDeLevage" in pg["node_types"] and "PompeAChaleur" in pg["node_types"]
    assert not any(f["rule"] == "N03" for f in pg["findings"])
    assert c.put(f"/api/projects/{pid}/mapping-options", json={"name_lang": "x y"}).status_code == 422


def test_english_translation_of_new_findings():
    from ontoforge import localize
    pg = analyze(_onto(), None, "curiosity", {}, {"ascii_names": False})
    for f in pg.findings:
        if f.rule in ("N02", "N03"):
            en = localize.tr(f.detail, "en")
            assert "identifiant" not in en and "désactivée" not in en, en
            assert localize.tr(f.title, "en") != f.title
