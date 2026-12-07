"""Word (.docx) rendering of an export document (L59). Text goes in as runs of plain text (python-docx escapes it): nothing a user
typed is ever a field, a hyperlink, a macro or markup. The only fields written are the page numbers, by this module.
The file imports as is into Google Docs (File > Open > Upload); there is no Google API in OntoForge."""
from __future__ import annotations

import io
from typing import Optional

from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

from . import exports_content as ec
from .exports_content import KV, Checks, Doc, H, Logic, Note, P, PageBreak, Table

FONT = "Calibri"
MONO = "Consolas"


def _rgb(hex_: str) -> RGBColor:
    return RGBColor(int(hex_[1:3], 16), int(hex_[3:5], 16), int(hex_[5:7], 16))


def _shade(cell, hex_: str) -> None:
    tcPr = cell._tc.get_or_add_tcPr()
    sh = OxmlElement("w:shd")
    sh.set(qn("w:val"), "clear")
    sh.set(qn("w:color"), "auto")
    sh.set(qn("w:fill"), hex_.lstrip("#"))
    tcPr.append(sh)


def _borders(table, color: str = "C9D1DA") -> None:
    tblPr = table._tbl.tblPr
    b = OxmlElement("w:tblBorders")
    for side in ("top", "left", "bottom", "right", "insideH", "insideV"):
        e = OxmlElement(f"w:{side}")
        e.set(qn("w:val"), "single")
        e.set(qn("w:sz"), "4")
        e.set(qn("w:space"), "0")
        e.set(qn("w:color"), color)
        b.append(e)
    tblPr.append(b)


def _field(par, instr: str, size: float, color: RGBColor) -> None:
    """Page number field written by this module (never from user text)."""
    for kind in ("begin", None, "end"):
        r = par.add_run()
        r.font.size = Pt(size)
        r.font.color.rgb = color
        if kind:
            c = OxmlElement("w:fldChar")
            c.set(qn("w:fldCharType"), kind)
            r._r.append(c)
        else:
            it = OxmlElement("w:instrText")
            it.set(qn("xml:space"), "preserve")
            it.text = instr
            r._r.append(it)


def _run(par, text: str, size: Optional[float] = None, bold: bool = False, color: Optional[RGBColor] = None, font: Optional[str] = None,
         italic: bool = False):
    r = par.add_run(ec.safe(text))
    if size:
        r.font.size = Pt(size)
    r.bold = bold
    r.italic = italic
    if color is not None:
        r.font.color.rgb = color
    if font:
        r.font.name = font
        r._r.get_or_add_rPr().rFonts.set(qn("w:eastAsia"), font)
    return r


def _spacing(par, before: float = 0, after: float = 4) -> None:
    par.paragraph_format.space_before = Pt(before)
    par.paragraph_format.space_after = Pt(after)


def render(doc: Doc, tpl: dict, logo_png: Optional[bytes]) -> bytes:
    lang = doc.lang
    primary, accent = _rgb(tpl["primary"]), _rgb(tpl["accent"])
    d = Document()
    cp = d.core_properties
    cp.title = ec.safe(f"{doc.title} — {doc.subtitle}" if doc.subtitle else doc.title, 250)
    cp.author = "OntoForge"
    cp.comments = ""
    cp.language = lang
    st = d.styles["Normal"]
    st.font.name = FONT
    st.font.size = Pt(10.5)
    st.element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
    for lvl, size in ((1, 16), (2, 12.5), (3, 11)):
        hs = d.styles[f"Heading {lvl}"]
        hs.font.name = FONT
        hs.font.size = Pt(size)
        hs.font.bold = True
        hs.font.color.rgb = primary if lvl == 1 else accent
        hs.element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
        hs.element.rPr.rFonts.set(qn("w:ascii"), FONT)
        hs.element.rPr.rFonts.set(qn("w:hAnsi"), FONT)
    sec = d.sections[0]
    sec.page_width, sec.page_height = Cm(21), Cm(29.7)
    sec.left_margin = sec.right_margin = Cm(2)
    sec.top_margin, sec.bottom_margin = Cm(2.4), Cm(2.2)
    usable = 17.0

    # header: logo or word mark on the left, document kind on the right
    hp = sec.header.paragraphs[0]
    hp.text = ""
    if logo_png and tpl.get("use_logo", True):
        hp.add_run().add_picture(io.BytesIO(logo_png), height=Cm(1.0))
    else:
        _run(hp, "Onto", 14, False, primary)
        _run(hp, "Forge", 14, True, primary)
    _run(hp, "\t\t" + doc.title, 9, False, accent)
    if doc.draft:
        _run(hp, "   " + ec.t(lang, "draft"), 9, True, RGBColor(0xB4, 0x3C, 0x2C))
    hp.paragraph_format.tab_stops.add_tab_stop(Cm(usable), alignment=2)   # right-aligned stop

    # footer: free text on the left, page x of y on the right
    fp = sec.footer.paragraphs[0]
    fp.text = ""
    grey = RGBColor(0x6B, 0x75, 0x80)
    _run(fp, tpl.get("footer") or ec.t(lang, "generated"), 8.5, False, grey)
    _run(fp, "\t\t" + ec.t(lang, "page") + " ", 8.5, False, grey)
    _field(fp, "PAGE", 8.5, grey)
    _run(fp, " " + ec.t(lang, "of") + " ", 8.5, False, grey)
    _field(fp, "NUMPAGES", 8.5, grey)
    fp.paragraph_format.tab_stops.add_tab_stop(Cm(usable), alignment=2)

    # title block
    tp = d.add_paragraph()
    _run(tp, doc.title, 22, True, primary)
    _spacing(tp, 0, 2)
    if doc.subtitle:
        sp = d.add_paragraph()
        _run(sp, doc.subtitle, 13, False, accent)
        _spacing(sp, 0, 4)
    if doc.meta:
        mp = d.add_paragraph()
        _run(mp, "   ·   ".join(f"{k} : {v}" for k, v in doc.meta), 9.5, False, grey)
        _spacing(mp, 0, 10)

    for blk in doc.blocks:
        if isinstance(blk, H):
            h = d.add_heading(level=min(blk.level, 3))
            _run(h, blk.text)
            _spacing(h, 12 if blk.level == 1 else 8, 4)
            h.paragraph_format.keep_with_next = True
        elif isinstance(blk, P):
            p = d.add_paragraph()
            _run(p, blk.text, color=grey if blk.muted else None, italic=blk.muted)
            _spacing(p, 0, 6)
        elif isinstance(blk, KV):
            _kv(d, blk, primary, usable)
        elif isinstance(blk, Table):
            _table(d, blk, primary, usable, lang)
        elif isinstance(blk, Checks):
            p = d.add_paragraph()
            _run(p, blk.label + " :   ", bold=True)
            for lab, on in blk.options:
                _run(p, ("☒ " if on else "☐ ") + lab + "     ", bold=on)
            _spacing(p, 4, 4)
        elif isinstance(blk, Logic):
            _logic(d, blk, primary, usable)
        elif isinstance(blk, Note):
            _note(d, blk, usable)
        elif isinstance(blk, PageBreak):
            d.add_paragraph().add_run().add_break(WD_BREAK.PAGE)
    out = io.BytesIO()
    d.save(out)
    return out.getvalue()


def _set_widths(table, widths: list[float]) -> None:
    table.autofit = False
    for col, w in zip(table.columns, widths):
        col.width = Cm(w)     # tblGrid: LibreOffice and Google Docs read the grid, Word the cell widths
    for row in table.rows:
        for c, w in zip(row.cells, widths):
            c.width = Cm(w)


def _rel(widths: Optional[list[float]], n: int, usable: float) -> list[float]:
    w = widths if widths and len(widths) == n else [1.0] * n
    tot = sum(w)
    return [usable * x / tot for x in w]


def _cell(cell, text: str, size: float = 9.5, bold: bool = False, color: Optional[RGBColor] = None, font: Optional[str] = None) -> None:
    p = cell.paragraphs[0]
    _run(p, text, size, bold, color, font)
    _spacing(p, 1, 1)


def _kv(d, blk: KV, primary: RGBColor, usable: float) -> None:
    t = d.add_table(rows=len(blk.pairs), cols=2)
    t.alignment = WD_TABLE_ALIGNMENT.LEFT
    _borders(t)
    for r, (k, v) in zip(t.rows, blk.pairs):
        _cell(r.cells[0], k, 9.5, True, primary)
        _shade(r.cells[0], "EEF2F6")
        _cell(r.cells[1], v)
    _set_widths(t, [usable * 0.32, usable * 0.68])
    d.add_paragraph().paragraph_format.space_after = Pt(2)


def _table(d, blk: Table, primary: RGBColor, usable: float, lang: str) -> None:
    if not blk.rows:
        p = d.add_paragraph()
        _run(p, ec.t(lang, "empty"), color=RGBColor(0x6B, 0x75, 0x80), italic=True)
        return
    rows = blk.rows[: ec.MAX_ROWS]
    t = d.add_table(rows=1 + len(rows), cols=len(blk.headers))
    _borders(t)
    for c, h in zip(t.rows[0].cells, blk.headers):
        _cell(c, h, 9.5, True, RGBColor(0xFF, 0xFF, 0xFF))
        _shade(c, "%02X%02X%02X" % (primary[0], primary[1], primary[2]))
    # header row repeats on each page
    trPr = t.rows[0]._tr.get_or_add_trPr()
    th = OxmlElement("w:tblHeader")
    th.set(qn("w:val"), "true")
    trPr.append(th)
    for r, row in zip(t.rows[1:], rows):
        for c, v in zip(r.cells, row):
            _cell(c, v)
    _set_widths(t, _rel(blk.widths, len(blk.headers), usable))
    d.add_paragraph().paragraph_format.space_after = Pt(2)


def _logic(d, blk: Logic, primary: RGBColor, usable: float) -> None:
    t = d.add_table(rows=len(blk.steps), cols=2)
    _borders(t)
    for r, (k, v) in zip(t.rows, blk.steps):
        _cell(r.cells[0], k, 9.5, True, primary)
        _shade(r.cells[0], "EEF2F6")
        _cell(r.cells[1], v, 10, False, None, MONO)
    _set_widths(t, [usable * 0.26, usable * 0.74])
    d.add_paragraph().paragraph_format.space_after = Pt(2)


def _note(d, blk: Note, usable: float) -> None:
    t = d.add_table(rows=1, cols=1)
    _borders(t, "B43C2C" if blk.kind in ("draft", "warn") else "C9D1DA")
    c = t.rows[0].cells[0]
    _shade(c, "FBEDEA" if blk.kind in ("draft", "warn") else "EEF2F6")
    _cell(c, blk.text, 10, True, RGBColor(0x8A, 0x2A, 0x1E) if blk.kind in ("draft", "warn") else None)
    _set_widths(t, [usable])
    d.add_paragraph().paragraph_format.space_after = Pt(2)
