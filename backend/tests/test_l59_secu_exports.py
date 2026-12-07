"""L59 revue de sécurité : fiche de règle (brouillons SHACL / SPARQL, RuleCard), exports Word / PDF, logo.

Attaques locales, sans réseau. Constat non corrigé = `xfail(strict=True)`. Voir journal/L58/revue-secu.md.
"""
from __future__ import annotations

import io
import json
import re
import zipfile

import pytest
import rdflib
from fastapi.testclient import TestClient

from ontoforge.auth import limiter
from ontoforge.workshop import exports_template as tpl

from tests.test_l56_workshop import Scribe
from tests.test_l59_secu_wall import auth_app, login, Room, room  # noqa: F401  (fixtures)

NASTY = 'x" ) } UNION { ?s ?p ?o } # \\ \' é {0} {name} %s'


@pytest.fixture
def local(tmp_path, monkeypatch):
    monkeypatch.setenv("ONTOFORGE_DATA", str(tmp_path))
    for k in ("ONTOFORGE_AUTH", "ONTOFORGE_PUBLIC"):
        monkeypatch.delenv(k, raising=False)
    limiter.reset()
    from ontoforge.main import create_app
    return TestClient(create_app())


@pytest.fixture
def ws(local):
    pid = local.post("/api/projects", json={"name": 'Projet "<b>&\r\n..\\evil'.replace("\r\n", " ")}).json()["id"]
    s = Scribe(local, pid)
    assert s.take().status_code == 200
    s.sid = s.post("/sessions", {"title": "Séance <script>alert(1)</script>", "objective": "<img src=\"file:///etc/passwd\"> &amp; <b>x</b>"}).json()["id"]
    return s


def rule(s, **kw):
    body = {"text": NASTY[:200], "code": "R-1", "domain": "Maintenance", "severity": "critical", "because": NASTY, "abstract": "<b>a</b>",
            "logic": {"condition": {"entity": "Véhicule", "attribute": "date", "operator": "equals", "value": NASTY[:150]},
                      "action": {"entity": "Véhicule", "attribute": "etat", "operator": "must_equal", "value": NASTY[:150]}}} | kw
    r = s.post("/rules", body, ok=False)
    assert r.status_code == 201, r.text
    return r.json()["id"]


# ---- (3) fiche de règle : brouillons ------------------------------------------------------------------------------------------

def test_drafts_keep_hostile_text_inside_literals(ws):
    rid = rule(ws)
    d = ws.get(f"/rules/{rid}/draft").json()
    assert d["status"] == "to_review" and d["applied"] is False
    g = rdflib.Graph()
    g.parse(data=d["shacl"], format="turtle")                       # le Turtle reste valide
    shapes = list(g.subjects(rdflib.RDF.type, rdflib.URIRef("http://www.w3.org/ns/shacl#NodeShape")))
    assert len(shapes) == 1                                           # aucune forme ni triplet injecté
    assert len(g) < 20
    from rdflib.plugins.sparql import prepareQuery
    q = prepareQuery(d["sparql"])                                     # le SPARQL reste une seule requête valide
    assert "UNION" not in repr(q.algebra).split("Filter")[0]
    sel = str(next(g.objects(None, rdflib.URIRef("http://www.w3.org/ns/shacl#select"))))
    prepareQuery(sel.replace("$this", "?this"))
    assert "UNION" not in re.sub(r'"(?:[^"\\]|\\.)*"', '""', sel)      # hors des chaînes littérales : aucune UNION


def test_drafts_never_use_hostile_names_as_iris(ws):
    rid = rule(ws, logic={"condition": {"entity": "Véhicule> . ?x <http://evil.example/p> ?y . <", "attribute": "a>b", "operator": "equals", "value": "1"},
                          "action": {"entity": "X\"; sh:deactivated true ; \"", "attribute": "e t a", "operator": "must_not_be_empty"}})
    d = ws.get(f"/rules/{rid}/draft").json()
    g = rdflib.Graph()
    g.parse(data=d["shacl"], format="turtle")
    assert "evil.example" not in d["shacl"] and "evil.example" not in d["sparql"]
    assert not list(g.triples((None, rdflib.URIRef("http://www.w3.org/ns/shacl#deactivated"), None)))
    assert all(r["iri"].startswith(("urn:", "http")) and not re.search(r'[\s<>"]', r["iri"]) for r in d["resolved"])


def test_rulecard_has_no_account_and_marks_drafts(ws):
    rid = rule(ws)
    cards = ws.get("/rules/rulecards").json()
    dump = json.dumps(cards)
    assert '"local"' not in dump and "created_by" not in dump
    assert ws.get(f"/rules/{rid}/rulecard").json()["format"] == "ontoforge.rulecard"
    assert ws.get("/rules/drafts").json()["applied"] is False


def test_rule_validate_is_read_only(ws):
    before = ws.get().json()["rules"]
    r = ws.post("/rules/validate", {"text": "x", "code": "ZZ"}, ok=False)
    assert r.status_code == 200 and ws.get().json()["rules"] == before


# ---- (4) exports Word / PDF -------------------------------------------------------------------------------------------------

def _docx_parts(data: bytes) -> dict[str, bytes]:
    z = zipfile.ZipFile(io.BytesIO(data))
    return {n: z.read(n) for n in z.namelist()}


@pytest.mark.parametrize("path", ["/exports/rules", "/exports/rules/{rid}", "/exports/sessions/{sid}/report?scope=project"])
def test_docx_is_inert(ws, path):
    rid = rule(ws)
    ws.post("/glossary", {"term": "=cmd|' /C calc'!A1", "definition": "+SUM(1+1)\n@x <b>y</b> \x07"[:-2]}, ok=False)
    url = path.format(rid=rid, sid=ws.sid)
    r = ws.get(url + ("&" if "?" in url else "?") + "format=docx")
    assert r.status_code == 200, r.text
    parts = _docx_parts(r.content)
    assert not [n for n in parts if "vba" in n.lower() or "macro" in n.lower() or n.endswith(".bin")]
    rels = b"".join(v for n, v in parts.items() if n.endswith(".rels"))
    assert b"TargetMode=\"External\"" not in rels and b"file:" not in rels and b"http" not in rels.replace(b"http://schemas", b"").replace(b"https://schemas", b"")
    body = parts["word/document.xml"]
    assert b"<w:hyperlink" not in body and b"<w:fldSimple" not in body and b"w:instrText" not in body   # aucun champ dans le corps
    chrome = b"".join(v for n, v in parts.items() if n.startswith("word/footer") or n.startswith("word/header"))
    instr = re.findall(rb"<w:instrText[^>]*>([^<]*)<", chrome)
    assert instr and all(i.strip() in (b"PAGE", b"NUMPAGES") for i in instr), instr   # seuls champs : numéros de page, écrits par le module
    import xml.dom.minidom
    for n, v in parts.items():
        if n.endswith(".xml") or n.endswith(".rels"):
            xml.dom.minidom.parseString(v)                                    # XML 1.0 bien formé malgré \x07, bidi...


@pytest.mark.parametrize("path", ["/exports/rules", "/exports/sessions/{sid}/report?scope=project"])
def test_pdf_is_inert_and_markup_is_literal(ws, path):
    rid = rule(ws)
    ws.post("/glossary", {"term": "<a href=\"http://x\">t</a>", "definition": "<img src=\"file:///etc/passwd\"/> <font color=red>x</font>"}, ok=False)
    url = path.format(rid=rid, sid=ws.sid)
    r = ws.get(url + ("&" if "?" in url else "?") + "format=pdf")
    assert r.status_code == 200, r.text
    raw = r.content
    assert raw.startswith(b"%PDF")
    for bad in (rb"/JavaScript", rb"/JS", rb"/URI", rb"/Launch", rb"/EmbeddedFile", rb"/OpenAction", rb"/AA ", rb"/SubmitForm"):
        assert bad not in raw, bad
    try:
        import pypdfium2 as pdfium
        pdf = pdfium.PdfDocument(raw)
        text = "".join(pdf[i].get_textpage().get_text_range() for i in range(len(pdf)))
        assert "passwd" not in text or "<img" in text                         # la balise est du texte, pas une image chargée
    except ImportError:  # pragma: no cover
        pass


def test_file_names_and_headers_are_safe(ws, local):
    rid = rule(ws, code="R-1")
    for url in (f"/exports/rules/{rid}", "/exports/rules", f"/exports/sessions/{ws.sid}/report"):
        r = ws.get(url + "?format=docx")
        cd = r.headers["content-disposition"]
        assert r.status_code == 200 and not re.search(r"[\r\n\\/]", cd.split("filename=", 1)[1].replace("\\\"", "")) and cd.count('"') == 2
        assert r.headers["x-content-type-options"] == "nosniff" and r.headers["cache-control"] == "no-store"
    assert ws.get("/exports/rules?format=exe").status_code == 422
    assert ws.get("/exports/rules?lang=../../x").status_code == 422
    assert ws.get("/exports/sessions/s-00000000/report").status_code == 404


def test_export_rate_limit(ws):
    limiter.reset_hits()
    codes = [ws.get("/exports/rules?format=docx").status_code for _ in range(14)]
    assert codes[:12] == [200] * 12 and set(codes[12:]) == {429}


def test_exports_open_to_readers_but_template_writes_are_not(room):
    bob, carol, dave = room.u["bob"], room.u["carol"], room.u["dave"]
    assert bob.get("/exports/rules?format=pdf").status_code == 200
    assert dave.get("/exports/rules?format=pdf").status_code == 404
    for call in (lambda: bob.put("/exports/template", {"footer": "x"}), lambda: bob.delete("/exports/template/logo"),
                 lambda: bob.c.post(bob.url("/exports/template/logo"), files={"file": ("l.png", _png(), "image/png")}, headers=bob.h)):
        assert call().status_code == 403
    assert carol.put("/exports/template", {"footer": "x"}).status_code == 200   # éditrice : les droits d'écriture du projet suffisent


# ---- logo ----------------------------------------------------------------------------------------------------------------

def _png(w=8, h=8) -> bytes:
    from PIL import Image
    b = io.BytesIO()
    Image.new("RGB", (w, h), "red").save(b, "PNG")
    return b.getvalue()


SVG_OK = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#f00"/></svg>'


def test_logo_is_always_reencoded_png(ws):
    from PIL import Image
    jpeg = io.BytesIO()
    Image.new("RGB", (30, 30), "blue").save(jpeg, "JPEG")
    polyglot = jpeg.getvalue() + b"<script>alert(1)</script>PK\x03\x04"
    for name, data in (("p.png", _png() + b"TRAILING<?php?>"), ("j.jpg", polyglot), ("s.svg", SVG_OK)):
        r = ws.c.post(ws.url("/exports/template/logo"), files={"file": (name, data, "application/octet-stream")}, headers=ws.h)
        assert r.status_code == 201, (name, r.text)
        stored = tpl.logo_png(ws.pid)
        assert stored.startswith(b"\x89PNG") and b"TRAILING" not in stored and b"<script" not in stored and b"PK\x03" not in stored


@pytest.mark.parametrize("name,data", [
    ("xxe.svg", b'<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x SYSTEM "file:///etc/passwd">]><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><title>&x;</title><rect width="9" height="9"/></svg>'),
    ("laughs.svg", b'<?xml version="1.0"?><!DOCTYPE s [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;"><!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">]><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><title>&c;</title><rect width="9" height="9"/></svg>'),
    ("xinclude.svg", b'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xi="http://www.w3.org/2001/XInclude" viewBox="0 0 9 9"><xi:include href="file:///etc/passwd" parse="text"/></svg>'),
    ("empty.svg", b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"></svg>'),
    ("html.svg", b'<html><svg xmlns="http://www.w3.org/2000/svg"/></html>'),
    ("big.png", _png(3000, 3000)[:0] + b"\x89PNG\r\n\x1a\n" + b"\x00" * 50),
    ("text.png", b"hello"),
    ("nul", b"\x00" * 100),
])
def test_hostile_logos_are_refused_cleanly(ws, name, data):
    r = ws.c.post(ws.url("/exports/template/logo"), files={"file": (name, data, "image/svg+xml")}, headers=ws.h)
    assert r.status_code in (413, 422), (name, r.status_code, r.text[:200])
    assert tpl.logo_png(ws.pid) is None


def test_svg_active_content_is_dropped(ws):
    svg = (b'<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10" onload="alert(1)">'
           b'<script>alert(1)</script><style>@import url(http://evil.example/x.css)</style>'
           b'<image xlink:href="file:///etc/passwd" width="5" height="5"/><use xlink:href="http://evil.example/a.svg#x"/>'
           b'<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>'
           b'<rect width="10" height="10" fill="url(http://evil.example/a)" style="fill:red"/><circle cx="5" cy="5" r="3" fill="#00f"/></svg>')
    r = ws.c.post(ws.url("/exports/template/logo"), files={"file": ("a.svg", svg, "image/svg+xml")}, headers=ws.h)
    assert r.status_code == 201, r.text
    assert tpl.logo_png(ws.pid).startswith(b"\x89PNG")


def test_png_decompression_bomb_is_refused(ws):
    import zlib, struct

    def chunk(t, d):
        c = struct.pack(">I", len(d)) + t + d
        return c + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
    w = h = 3900   # sous 4000 par côté mais au-dessus de 12 Mpx
    raw = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(b"\x00" * ((w + 1) * h), 9)) + chunk(b"IEND", b"")
    assert len(raw) < tpl.MAX_LOGO_BYTES
    r = ws.c.post(ws.url("/exports/template/logo"), files={"file": ("b.png", raw, "image/png")}, headers=ws.h)
    assert r.status_code == 422 and r.json()["detail"]


@pytest.mark.parametrize("depth", [30, 300, 1200, 20000])
def test_deeply_nested_svg_never_gives_a_500(ws, depth):
    """SEC-L59-07 (corrigé) : au-delà de 64 niveaux, refus propre 422 ; jamais de 500."""
    svg = b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9">' + b"<g>" * depth + b'<rect width="9" height="9"/>' + b"</g>" * depth + b"</svg>"
    r = ws.c.post(ws.url("/exports/template/logo"), files={"file": ("n.svg", svg, "image/svg+xml")}, headers=ws.h)
    assert r.status_code == (201 if depth <= 64 else 422), r.status_code


def test_oversize_logo_upload_is_bounded(ws):
    r = ws.c.post(ws.url("/exports/template/logo"), files={"file": ("big.png", b"\x89PNG\r\n\x1a\n" + b"0" * (tpl.MAX_LOGO_BYTES + 10), "image/png")}, headers=ws.h)
    assert r.status_code == 413


def test_template_settings_are_validated(ws):
    for bad in ({"primary": "red"}, {"primary": "#12345G"}, {"footer": "a\x00b"}, {"footer": "x" * 500}, {"language": "de"}, {"use_logo": "yes"}, {"evil": 1}, [1]):
        assert ws.put("/exports/template", bad).status_code in (413, 422), bad
    assert ws.put("/exports/template", {"footer": "<b>&</b>"}).status_code == 200
