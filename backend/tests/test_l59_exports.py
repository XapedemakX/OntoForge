"""L59 : exports Word et PDF de l'atelier Data Therapy (fiche de règle, compte rendu, gabarit OntoForge, logo).

Génération et ouverture des .docx et .pdf, contenu fidèle à la fiche, marque « brouillon », caractères spéciaux (balises,
formules, champs Word), noms de fichier sûrs, logo hostile (SVG avec script, entité externe, image distante ; PNG bombe ;
fichier déguisé), droits (lecteur : lecture seule). Exemples neutres.
"""
from __future__ import annotations

import io
import re
import zipfile

import pytest
from docx import Document
from PIL import Image
from pypdf import PdfReader

from ontoforge.projects import store
from ontoforge.workshop import exports_content as ec
from ontoforge.workshop import exports_template as tpl
from ontoforge.workshop.model import BusinessRule, RuleClause

from tests.test_l56_workshop import Scribe, _login, auth_app  # noqa: F401  (fixture)
from tests.test_l58_board import local, ws  # noqa: F401  (fixtures)
from tests.test_l58_rulecard import sheet


def U(s, path=""):
    return f"/api/projects/{s.pid}/workshop/exports{path}"


def docx_text(data: bytes) -> str:
    d = Document(io.BytesIO(data))
    parts = [p.text for p in d.paragraphs]
    for t in d.tables:
        for r in t.rows:
            parts += [c.text for c in r.cells]
    for sec in d.sections:
        parts += [p.text for p in sec.header.paragraphs + sec.footer.paragraphs]
    return "\n".join(parts)


def pdf_text(data: bytes) -> str:
    return "\n".join(p.extract_text() for p in PdfReader(io.BytesIO(data)).pages)


def png(w=40, h=20, color=(200, 30, 30)) -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (w, h), color).save(out, "PNG")
    return out.getvalue()


def jpeg() -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (60, 30), (10, 90, 160)).save(out, "JPEG")
    return out.getvalue()


SVG_OK = (b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="#1F3A5F"/>'
          b'<circle cx="20" cy="20" r="12" fill="#ffffff"/></svg>')


def _rule(ws, **over):
    r, v, o = sheet(ws, **over)
    assert r.status_code in (200, 201), r.text
    return r.json()["id"]


def _get(ws, path, **q):
    return ws.c.get(U(ws, path), params=q)


# ---- 1. fiche de règle ---------------------------------------------------------------------------------------------------

def test_rule_sheet_docx_and_pdf_open_with_the_sheet_structure(ws):  # noqa: F811
    rid = _rule(ws)
    d = _get(ws, f"/rules/{rid}", format="docx")
    assert d.status_code == 200 and d.headers["content-type"].startswith("application/vnd.openxmlformats")
    txt = docx_text(d.content)
    for expect in ("BR-001", "Maintenance du parc", "Lina", "Marc", "Résumé", "Énoncé métier", "SI (condition)", "ET SI", "ALORS (action)",
                   "Véhicule . date_prochaine_revision — est inférieur à — aujourd'hui", "Source de la condition", "Carnet d'entretien",
                   "Panne en tournée, coût de dépannage", "☒ Moyenne", "☐ Critique", "☐ Faible", "☒ Interne", "☐ Public", "À revoir avec le chef d'atelier."):
        assert expect in txt, expect
    assert "BROUILLON" not in txt                                   # fiche complète : pas de marque
    p = _get(ws, f"/rules/{rid}", format="pdf")
    assert p.status_code == 200 and p.content[:5] == b"%PDF-" and p.headers["content-type"] == "application/pdf"
    pt = pdf_text(p.content)
    for expect in ("Fiche de règle", "BR-001", "Maintenance du parc", "Moyenne", "Interne", "Page 1 sur 1"):
        assert expect in pt, expect
    assert "BROUILLON" not in pt


def test_incomplete_sheet_is_marked_draft(ws):  # noqa: F811
    rid = _rule(ws, severity=None, because="", impact="")
    for fmt, text in (("docx", docx_text), ("pdf", pdf_text)):
        t = text(_get(ws, f"/rules/{rid}", format=fmt).content)
        assert "BROUILLON" in t
    t = docx_text(_get(ws, f"/rules/{rid}", format="docx").content)
    assert "Fiche incomplète" in t and "Impact si la règle n'est pas appliquée" in t
    assert "☐ Faible" in t and "☐ Critique" in t                   # aucune sévérité cochée


def test_english_and_template_language(ws):  # noqa: F811
    rid = _rule(ws)
    t = docx_text(_get(ws, f"/rules/{rid}", format="docx", lang="en").content)
    assert "Rule Capture Sheet" in t and "Decision Logic" in t and "☒ Medium" in t and "does not equal" in t and "Résumé" not in t
    assert ws.c.put(U(ws, "/template"), json={"language": "en"}).status_code == 200
    assert "Business Statement" in docx_text(_get(ws, f"/rules/{rid}", format="docx").content)
    assert "Énoncé" in docx_text(_get(ws, f"/rules/{rid}", format="docx", lang="fr").content)   # ?lang l'emporte
    assert _get(ws, f"/rules/{rid}", lang="de").status_code == 422


def test_all_sheets_in_one_document(ws):  # noqa: F811
    _rule(ws)
    p = store.get(ws.pid)
    p.workshop.rules.append(BusinessRule(id="r-incomplete", text="Une règle à peine esquissée", code="BR-002", created_at="2026-01-01T00:00:00+00:00",
                                         updated_at="2026-01-01T00:00:00+00:00"))
    store.save(p)
    d = _get(ws, "/rules", format="docx")
    t = docx_text(d.content)
    assert "BR-001" in t and "BR-002" in t and "Une règle à peine esquissée" in t and "BROUILLON" in t
    assert len(PdfReader(io.BytesIO(_get(ws, "/rules", format="pdf").content)).pages) >= 3   # sommaire + une page par fiche


def test_unknown_rule_format_and_rate(ws):  # noqa: F811
    assert _get(ws, "/rules/nope", format="docx").status_code == 404
    rid = _rule(ws)
    assert _get(ws, f"/rules/{rid}", format="odt").status_code == 422
    assert _get(ws, f"/rules/{rid}", format="docx").status_code == 200


# ---- 2. compte rendu -----------------------------------------------------------------------------------------------------

def _session_with_content(ws):  # noqa: F811
    _rule(ws)
    sid = ws.post("/sessions", {"title": "Séance de cadrage", "objective": "Poser le vocabulaire", "scope": "Suivi du parc",
                                "participants": [{"first_name": "Lina", "role": "Analyste"}]}).json()["id"]
    ws.post("/questions", {"text": "Quels véhicules sont immobilisés ?", "priority": "must"})
    ws.post("/open-points", {"text": "Qui valide la liste des statuts ?", "owner": "Marc"})
    done = ws.post("/open-points", {"text": "Format de la date ?"}).json()
    ws.put(f"/open-points/{done['id']}", {"status": "resolved", "resolution": "AAAA-MM-JJ"})
    return sid


def test_session_report_sections(ws):  # noqa: F811
    sid = _session_with_content(ws)
    d = _get(ws, f"/sessions/{sid}/report", format="docx", scope="project")
    assert d.status_code == 200
    t = docx_text(d.content)
    for expect in ("Compte rendu Data Therapy", "Séance de cadrage", "1. Cadrage", "Poser le vocabulaire", "Lina", "2. Glossaire", "Véhicule",
                   "Engin du parc suivi en maintenance", "3. Modèle esquissé", "4. Matrice des sources et Data Gaps", "5. Règles métier", "BR-001",
                   "6. Points ouverts", "Qui valide la liste des statuts ?", "Marc", "7. Décisions", "AAAA-MM-JJ", "8. Couverture des questions de compétence",
                   "Quels véhicules sont immobilisés ?", "indispensable"):
        assert expect in t, expect
    pt = pdf_text(_get(ws, f"/sessions/{sid}/report", format="pdf", scope="project").content)
    for expect in ("Compte rendu Data Therapy", "Glossaire", "Couverture des questions de compétence", "Poser le vocabulaire"):
        assert expect in pt, expect
    en = docx_text(_get(ws, f"/sessions/{sid}/report", format="docx", lang="en", scope="project").content)
    assert "Data Therapy report" in en and "Competency question coverage" in en and "Glossary" in en
    assert _get(ws, "/sessions/nope/report").status_code == 404
    assert _get(ws, f"/sessions/{sid}/report", scope="x").status_code == 422


def test_report_matrix_and_data_gap(ws):  # noqa: F811
    sid = _session_with_content(ws)
    tid = next(t["id"] for t in ws.get().json()["glossary"] if t["term"] == "Véhicule")
    ws.post("/data-sources", {"concept": "Véhicule", "term_id": tid, "system": "Registre du parc", "pivot_id": "", "owner": "Marc"})
    ws.post("/data-sources", {"concept": "Pièce", "system": "Magasin", "pivot_id": "REF"})
    ws.post("/rules", {"text": "Règle sans source", "code": "BR-009"})
    t = docx_text(_get(ws, f"/sessions/{sid}/report", format="docx", scope="project").content)
    assert "Registre du parc" in t and "pivot manquant" in t and "BR-009" in t and "Magasin" in t and "Lignes sans terme" in t


def test_report_without_logo_has_word_mark_and_logo_when_set(ws):  # noqa: F811
    sid = _session_with_content(ws)
    d = _get(ws, f"/sessions/{sid}/report", format="docx").content
    assert not [n for n in zipfile.ZipFile(io.BytesIO(d)).namelist() if n.startswith("word/media")]
    assert ws.c.post(U(ws, "/template/logo"), files={"file": ("logo.png", png(), "image/png")}).status_code == 201
    for fmt in ("docx", "pdf"):
        x = _get(ws, f"/sessions/{sid}/report", format=fmt).content
        if fmt == "docx":
            assert [n for n in zipfile.ZipFile(io.BytesIO(x)).namelist() if n.startswith("word/media")]
        else:
            assert "/Image" in x.decode("latin-1")
    assert ws.c.put(U(ws, "/template"), json={"use_logo": False}).status_code == 200
    d = _get(ws, f"/sessions/{sid}/report", format="docx").content
    assert not [n for n in zipfile.ZipFile(io.BytesIO(d)).namelist() if n.startswith("word/media")]


# ---- 3. gabarit ----------------------------------------------------------------------------------------------------------

def test_template_defaults_update_and_validation(ws):  # noqa: F811
    g = ws.c.get(U(ws, "/template")).json()
    assert g["primary"] == "#1F3A5F" and g["has_logo"] is False and g["language"] == "auto" and g["footer"] == ""
    r = ws.c.put(U(ws, "/template"), json={"primary": "#aa3300", "footer": "Document interne — v1"})
    assert r.status_code == 200 and r.json()["primary"] == "#AA3300" and r.json()["accent"] == g["accent"]
    for bad in ({"primary": "red"}, {"primary": "#12"}, {"footer": "x" * 500}, {"footer": "a\x00b"}, {"language": "de"}, {"nope": 1}, {"use_logo": "yes"}, []):
        assert ws.c.put(U(ws, "/template"), json=bad).status_code == 422, bad
    assert "Document interne — v1" in docx_text(_get(ws, "/rules", format="docx").content)
    # the stored file is not project.json
    assert (store.project_dir(ws.pid) / "workshop-export-template.json").is_file()
    assert "Document interne" not in (store.project_dir(ws.pid) / "project.json").read_text()


def test_colors_reach_the_documents(ws):  # noqa: F811
    _rule(ws)
    ws.c.put(U(ws, "/template"), json={"primary": "#336699"})
    x = zipfile.ZipFile(io.BytesIO(_get(ws, "/rules", format="docx").content)).read("word/document.xml").decode()
    assert "336699" in x


# ---- 4. caractères spéciaux et injection ---------------------------------------------------------------------------------

NASTY = ['<b>gras</b> & <i>x</i>', '=HYPERLINK("http://evil.example/","clic")', '+SUM(1+1)', '@cmd|\' /C calc\'!A0', '-2+3',
         '{ MERGEFIELD Nom } { INCLUDETEXT "c:\\\\x" }', '<script>alert(1)</script>', '<img src="http://evil.example/x.png"/>',
         '<font color="red">r</font><a href="http://evil.example">l</a>', '&lt;para&gt; &#x41; &amp;', '日本語 ≥ → ✓ 😀', 'a\u202eb', 'x' * 3000, "ligne1\nligne2\ttab"]


def _nasty_project(ws):  # noqa: F811
    p = store.get(ws.pid)
    now = "2026-01-01T00:00:00+00:00"
    for i, s in enumerate(NASTY):
        p.workshop.rules.append(BusinessRule(
            id=f"r-n{i}", text=s, code=f"BR-9{i:02d}", domain=s, abstract=s, because=s, impact=s, remarks=s, condition_source=s,
            logic={"condition": RuleClause(entity=s[:30], attribute="a", operator="equals", value=s)}, created_at=now, updated_at=now))
    store.save(p)
    return p


def test_hostile_text_is_never_interpreted_docx(ws):  # noqa: F811
    _nasty_project(ws)
    data = _get(ws, "/rules", format="docx").content
    z = zipfile.ZipFile(io.BytesIO(data))
    xml = z.read("word/document.xml").decode()
    assert "<w:hyperlink" not in xml and "w:fldSimple" not in xml and "w:instrText" not in xml and "<w:object" not in xml
    assert not [n for n in z.namelist() if "vbaProject" in n or n.startswith("word/embeddings") or n.endswith(".bin")]
    assert "TargetMode=\"External\"" not in "".join(z.read(n).decode("utf-8", "ignore") for n in z.namelist() if n.endswith(".rels"))
    t = docx_text(data)
    for s in ('<b>gras</b> & <i>x</i>', '=HYPERLINK("http://evil.example/","clic")', '<script>alert(1)</script>', '{ MERGEFIELD Nom }', '&lt;para&gt; &#x41; &amp;',
              '日本語 ≥ → ✓ 😀', '<img src="http://evil.example/x.png"/>'):
        assert s in t, s
    assert "\u202e" not in t
    # the only fields are the page numbers written by the exporter
    for part in ("word/footer1.xml", "word/header1.xml"):
        if part in z.namelist():
            assert set(re.findall(r"<w:instrText[^>]*>([^<]*)<", z.read(part).decode())) <= {"PAGE", "NUMPAGES"}


def test_hostile_text_is_never_interpreted_pdf(ws):  # noqa: F811
    _nasty_project(ws)
    data = _get(ws, "/rules", format="pdf").content
    raw = data.decode("latin-1")
    for bad in ("/JavaScript", "/JS ", "/URI", "/Launch", "/EmbeddedFile", "/OpenAction", "/AA <<", "/AA<<"):
        assert bad not in raw, bad
    t = pdf_text(data)
    assert "<b>gras</b> & <i>x</i>" in t and '=HYPERLINK("http://evil.example/"' in t and "<script>alert(1)</script>" in t
    assert "evil.example/x.png" in t   # shown as text, not fetched
    assert PdfReader(io.BytesIO(data)).pages


def test_control_characters_do_not_break_documents(ws):  # noqa: F811
    p = store.get(ws.pid)
    now = "2026-01-01T00:00:00+00:00"
    p.workshop.rules.append(BusinessRule(id="r-c", text="a\x00b\x08c\x1bd\ufdd0e\u202ef", code="BR-100", domain="\x0b", created_at=now, updated_at=now))
    store.save(p)
    for fmt in ("docx", "pdf"):
        assert _get(ws, "/rules/r-c", format=fmt).status_code == 200
    assert ec.safe("a\x00b\x08c\x1bd\ufdd0e\u202ef") == "abcdef"


def test_safe_file_names():
    from ontoforge.api.workshop_exports import filename
    for raw in ('../../etc/passwd', 'a"b\r\nSet-Cookie: x=1', 'C:\\temp\\x', '.hidden', '', '   ', 'Fiche de règle · BR-001', 'x' * 500, '\u202egnp.exe'):
        asc, uni = filename(raw, "docx")
        for n in (asc, uni):
            assert re.fullmatch(r"[\w.\-]+\.docx", n), (raw, n)
            assert "/" not in n and "\\" not in n and not n.startswith(".") and len(n) <= 90
        assert re.fullmatch(r"[A-Za-z0-9._\-]+", asc)
    assert filename("Fiche de règle · BR-001", "pdf") == ("Fiche-de-regle-BR-001.pdf", "Fiche-de-règle-BR-001.pdf")


def test_content_disposition_header(ws):  # noqa: F811
    r = _get(ws, f"/rules/{_rule(ws)}", format="pdf")
    cd = r.headers["content-disposition"]
    assert cd.startswith("attachment;") and 'filename="Fiche-de-regle-BR-001.pdf"' in cd and "filename*=UTF-8''Fiche-de-r%C3%A8gle-BR-001.pdf" in cd
    assert r.headers["x-content-type-options"] == "nosniff"


# ---- 5. logo -------------------------------------------------------------------------------------------------------------

def _up(ws, data, name="logo.png", ctype="image/png"):
    return ws.c.post(U(ws, "/template/logo"), files={"file": (name, data, ctype)})


def test_logo_png_jpeg_svg_are_stored_as_clean_png(ws):  # noqa: F811
    for name, data, fmt in (("a.png", png(), "png"), ("a.jpg", jpeg(), "jpeg"), ("a.svg", SVG_OK, "svg")):
        r = _up(ws, data, name)
        assert r.status_code == 201, (name, r.text)
        assert r.json()["format"] == fmt and r.json()["has_logo"] is True
        stored = ws.c.get(U(ws, "/template/logo"))
        assert stored.status_code == 200 and stored.headers["content-type"] == "image/png" and stored.content[:8] == b"\x89PNG\r\n\x1a\n"
    assert ws.c.delete(U(ws, "/template/logo")).json()["has_logo"] is False
    assert ws.c.get(U(ws, "/template/logo")).status_code == 404


def test_logo_metadata_and_trailing_data_are_stripped(ws):  # noqa: F811
    im = Image.new("RGB", (30, 30), (1, 2, 3))
    out = io.BytesIO()
    exif = Image.Exif()
    exif[0x010E] = "secret-description"
    im.save(out, "JPEG", exif=exif)
    data = out.getvalue() + b"<?php system($_GET['c']); ?>"
    assert _up(ws, data, "a.jpg", "image/jpeg").status_code == 201
    stored = ws.c.get(U(ws, "/template/logo")).content
    assert b"secret-description" not in stored and b"<?php" not in stored
    out = io.BytesIO()
    from PIL import PngImagePlugin
    meta = PngImagePlugin.PngInfo()
    meta.add_text("Comment", "<script>alert(1)</script>")
    Image.new("RGB", (8, 8)).save(out, "PNG", pnginfo=meta)
    assert _up(ws, out.getvalue() + b"TRAILING-GARBAGE").status_code == 201
    stored = ws.c.get(U(ws, "/template/logo")).content
    assert b"<script>" not in stored and b"TRAILING-GARBAGE" not in stored


@pytest.mark.parametrize("name,svg", [
    ("script", b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><rect width="10" height="10"/></svg>'),
    ("onload", b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="alert(1)"><rect width="10" height="10" onclick="x()"/></svg>'),
    ("image-remote", b'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><image xlink:href="http://evil.example/x.png" width="10" height="10"/></svg>'),
    ("foreign", b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject></svg>'),
    ("style-import", b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><style>@import url(http://evil.example/a.css);</style><rect width="10" height="10"/></svg>'),
    ("fill-url", b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="url(http://evil.example/p)"/></svg>'),
    ("use", b'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><use xlink:href="file:///etc/passwd"/></svg>'),
])
def test_hostile_svg_is_neutralised_or_refused(ws, name, svg):  # noqa: F811
    r = _up(ws, svg, "x.svg", "image/svg+xml")
    if r.status_code == 201:   # accepted only once the dangerous part is gone: the stored file is a plain PNG with nothing to fetch
        stored = ws.c.get(U(ws, "/template/logo")).content
        assert stored[:8] == b"\x89PNG\r\n\x1a\n" and b"evil.example" not in stored and b"<script" not in stored
    else:
        assert r.status_code == 422, (name, r.status_code, r.text)


def test_svg_with_entities_dtd_and_xxe_is_refused(ws):  # noqa: F811
    xxe = b'<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>&x;</title><rect width="10" height="10"/></svg>'
    bomb = (b'<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">]>'
            b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><title>&c;</title><rect width="10" height="10"/></svg>')
    for data in (xxe, bomb):
        r = _up(ws, data, "x.svg", "image/svg+xml")
        assert r.status_code == 422 and ws.c.get(U(ws, "/template/logo")).status_code == 404


def test_svg_without_size_or_not_svg_root_is_refused(ws):  # noqa: F811
    assert _up(ws, b'<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>', "x.svg").status_code == 422
    assert _up(ws, b'<html xmlns="http://www.w3.org/1999/xhtml"><body/></html>', "x.svg").status_code == 422
    assert _up(ws, b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"></svg>', "x.svg").status_code == 422   # nothing to draw


def test_logo_disguised_oversized_or_bomb_is_refused(ws):  # noqa: F811
    assert _up(ws, b"MZ\x90\x00 this is an executable", "logo.png", "image/png").status_code == 422     # name and type lie
    assert _up(ws, b"GIF89a\x01\x00\x01\x00", "logo.png").status_code == 422                            # GIF is not accepted
    assert _up(ws, b"", "logo.png").status_code == 422
    assert _up(ws, png()[:60], "logo.png").status_code == 422                                              # truncated
    big = png(1200, 1200) + b"\x00" * (tpl.MAX_LOGO_BYTES + 10)
    assert _up(ws, big).status_code == 413
    bomb = io.BytesIO()
    Image.new("1", (30000, 30000)).save(bomb, "PNG", optimize=True)
    assert len(bomb.getvalue()) < tpl.MAX_LOGO_BYTES
    r = _up(ws, bomb.getvalue())
    assert r.status_code == 422
    assert _up(ws, SVG_OK + b"\x00" * (tpl.MAX_LOGO_BYTES + 1), "x.svg").status_code == 413
    r = ws.c.post(U(ws, "/template/logo"))
    assert r.status_code == 422
    assert ws.c.get(U(ws, "/template/logo")).status_code == 404   # nothing was stored


def test_large_logo_is_scaled_down(ws):  # noqa: F811
    assert _up(ws, png(3000, 1500)).json()["width"] == tpl.LOGO_OUT_SIDE
    assert _up(ws, png(10, 5)).json()["width"] == 10   # never enlarged


# ---- 6. droits -----------------------------------------------------------------------------------------------------------

def test_exports_are_read_level_template_write_is_not(auth_app):  # noqa: F811
    from ontoforge.auth import limiter
    limiter.reset()
    (ca, ha), (cb, hb), (cd, hd) = (_login(auth_app, u) for u in ("alice", "bob", "dave"))
    pid = ca.post("/api/projects", json={"name": "Garage"}, headers=ha).json()["id"]
    assert ca.post(f"/api/projects/{pid}/access/members", json={"login": "bob", "role": "reader"}, headers=ha).status_code == 200
    base = f"/api/projects/{pid}/workshop/exports"
    assert ca.put(base + "/template", json={"footer": "Interne"}, headers=ha).status_code == 200
    assert ca.post(base + "/template/logo", files={"file": ("l.png", png(), "image/png")}, headers=ha).status_code == 201
    # lecteur : lit et exporte, ne change rien
    assert cb.get(base + "/template", headers=hb).status_code == 200
    assert cb.get(base + "/template/logo", headers=hb).status_code == 200
    assert cb.get(base + "/rules?format=pdf", headers=hb).status_code == 200
    assert cb.put(base + "/template", json={"footer": "x"}, headers=hb).status_code == 403
    assert cb.post(base + "/template/logo", files={"file": ("l.png", png(), "image/png")}, headers=hb).status_code == 403
    assert cb.delete(base + "/template/logo", headers=hb).status_code == 403
    # étranger : projet introuvable
    assert cd.get(base + "/rules?format=pdf", headers=hd).status_code == 404
    assert cd.get(base + "/template/logo", headers=hd).status_code == 404
    assert cd.post(base + "/template/logo", files={"file": ("l.png", png(), "image/png")}, headers=hd).status_code in (403, 404)
