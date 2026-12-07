"""PDF rendering of an export document (L59) with reportlab (pure Python, no browser, no LibreOffice: light on Cloud Run memory).

User text is escaped before it reaches reportlab's mini-markup (``<b>``, ``<font>``, ``<a>``, ``<img>`` ... would otherwise be
interpreted), and every glyph the embedded font lacks is replaced by « ? » rather than drawn as an empty box. The PDF carries no
JavaScript, no link and no attachment."""
from __future__ import annotations

import io
import os
from typing import Optional
from xml.sax.saxutils import escape

import reportlab
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as rl_canvas
from reportlab.platypus import BaseDocTemplate, Flowable, Frame, KeepTogether, PageBreak as RLPageBreak, PageTemplate, Paragraph, Spacer, Table as RLTable, TableStyle

from . import exports_content as ec
from .exports_content import KV, Checks, Doc, H, Logic, Note, P, PageBreak, Table

_FONTS = os.path.join(os.path.dirname(reportlab.__file__), "fonts")
_REG, _BOLD, _IT = "OF-Vera", "OF-Vera-Bold", "OF-Vera-Italic"
_registered = False
_GLYPHS: set[int] = set()


def _register() -> None:
    global _registered
    if _registered:
        return
    for name, f in ((_REG, "Vera.ttf"), (_BOLD, "VeraBd.ttf"), (_IT, "VeraIt.ttf")):
        pdfmetrics.registerFont(TTFont(name, os.path.join(_FONTS, f)))
    pdfmetrics.registerFontFamily(_REG, normal=_REG, bold=_BOLD, italic=_IT, boldItalic=_BOLD)
    face = pdfmetrics.getFont(_REG).face
    _GLYPHS.update(c for c, g in face.charToGlyph.items() if g)
    _registered = True


def _txt(s: str) -> str:
    """Plain text -> reportlab-safe markup: glyphs the font lacks become « ? », markup characters are escaped, newline -> <br/>."""
    s = ec.safe(s)
    s = "".join(c if c in "\n\t" or ord(c) in _GLYPHS else "?" for c in s)
    return escape(s).replace("\t", "    ").replace("\n", "<br/>")


def _hex(c: str):
    return colors.HexColor(c)


class _Checks(Flowable):
    """One line: label, then a drawn box per option (crossed when chosen). Drawn, so it needs no symbol font."""

    def __init__(self, blk: Checks, primary, width: float) -> None:
        super().__init__()
        self.blk, self.primary, self.w = blk, primary, width
        self.height = 16

    def wrap(self, aw, ah):
        self.w = aw
        return aw, self.height

    def draw(self) -> None:
        c = self.canv
        x = 0
        c.setFont(_BOLD, 9.5)
        c.setFillColor(self.primary)
        label = ec.safe(self.blk.label) + " :"
        c.drawString(x, 4, "".join(ch if ord(ch) in _GLYPHS else "?" for ch in label))
        x += pdfmetrics.stringWidth(label, _BOLD, 9.5) + 12
        for lab, on in self.blk.options:
            lab = "".join(ch if ord(ch) in _GLYPHS else "?" for ch in ec.safe(lab))
            c.setStrokeColor(colors.HexColor("#4B5563"))
            c.setLineWidth(0.8)
            c.rect(x, 3, 9, 9, stroke=1, fill=0)
            if on:
                c.setStrokeColor(colors.HexColor("#111827"))
                c.setLineWidth(1.4)
                c.line(x + 1.5, 4.5, x + 7.5, 10.5)
                c.line(x + 1.5, 10.5, x + 7.5, 4.5)
            c.setFillColor(colors.HexColor("#111827"))
            c.setFont(_BOLD if on else _REG, 9.5)
            c.drawString(x + 13, 4, lab)
            x += 13 + pdfmetrics.stringWidth(lab, _BOLD if on else _REG, 9.5) + 16


class _NumberedCanvas(rl_canvas.Canvas):
    """Canvas that knows the page count, to print « Page x of y »."""

    def __init__(self, *a, **kw) -> None:
        super().__init__(*a, **kw)
        self._saved: list[dict] = []

    def showPage(self) -> None:
        self._saved.append(dict(self.__dict__))
        self._startPage()

    def save(self) -> None:
        n = len(self._saved)
        for st in self._saved:
            self.__dict__.update(st)
            self._draw_chrome(n)
            super().showPage()
        super().save()


def render(doc: Doc, tpl: dict, logo_png: Optional[bytes]) -> bytes:
    _register()
    lang = doc.lang
    primary, accent = _hex(tpl["primary"]), _hex(tpl["accent"])
    grey = colors.HexColor("#6B7580")
    W, Hh = A4
    lm = rm = 2 * cm
    usable = W - lm - rm
    logo = None
    if logo_png and tpl.get("use_logo", True):
        try:
            logo = ImageReader(io.BytesIO(logo_png))
        except Exception:  # noqa: BLE001
            logo = None
    foot = tpl.get("footer") or ec.t(lang, "generated")

    def chrome(canv, n: int) -> None:
        canv.saveState()
        top = Hh - 1.5 * cm
        if logo is not None:
            iw, ih = logo.getSize()
            h = 1.0 * cm
            w = min(h * iw / ih, 5 * cm)
            canv.drawImage(logo, lm, top - h + 0.2 * cm, width=w, height=w * ih / iw, mask="auto")
        else:
            canv.setFont(_REG, 14)
            canv.setFillColor(primary)
            canv.drawString(lm, top - 0.5 * cm, "Onto")
            canv.setFont(_BOLD, 14)
            canv.drawString(lm + pdfmetrics.stringWidth("Onto", _REG, 14), top - 0.5 * cm, "Forge")
        canv.setFont(_REG, 8.5)
        canv.setFillColor(accent)
        canv.drawRightString(W - rm, top - 0.4 * cm, _plain(doc.title))
        if doc.draft:
            canv.setFont(_BOLD, 8.5)
            canv.setFillColor(colors.HexColor("#B43C2C"))
            canv.drawRightString(W - rm, top - 0.9 * cm, ec.t(lang, "draft"))
        canv.setStrokeColor(colors.HexColor("#C9D1DA"))
        canv.setLineWidth(0.6)
        canv.line(lm, top - 1.15 * cm, W - rm, top - 1.15 * cm)
        canv.line(lm, 1.6 * cm, W - rm, 1.6 * cm)
        canv.setFont(_REG, 8)
        canv.setFillColor(grey)
        canv.drawString(lm, 1.1 * cm, _plain(foot))
        canv.drawRightString(W - rm, 1.1 * cm, f"{ec.t(lang, 'page')} {canv.getPageNumber()} {ec.t(lang, 'of')} {n}")
        if doc.draft:   # discreet diagonal mark on a draft
            canv.setFont(_BOLD, 70)
            canv.setFillColor(colors.Color(0.7, 0.24, 0.17, alpha=0.07))
            canv.translate(W / 2, Hh / 2)
            canv.rotate(40)
            canv.drawCentredString(0, 0, ec.t(lang, "draft"))
        canv.restoreState()

    class Canvas(_NumberedCanvas):
        def _draw_chrome(self, n: int) -> None:
            chrome(self, n)

    st_body = ParagraphStyle("b", fontName=_REG, fontSize=10, leading=13.5, alignment=TA_LEFT, spaceAfter=6)
    st_cell = ParagraphStyle("c", fontName=_REG, fontSize=8.8, leading=11.2)
    st_cell_b = ParagraphStyle("cb", parent=st_cell, fontName=_BOLD, textColor=primary)
    st_head = ParagraphStyle("th", parent=st_cell, fontName=_BOLD, textColor=colors.white)
    st_h = {1: ParagraphStyle("h1", fontName=_BOLD, fontSize=15, leading=19, textColor=primary, spaceBefore=12, spaceAfter=5, keepWithNext=1),
            2: ParagraphStyle("h2", fontName=_BOLD, fontSize=11.5, leading=15, textColor=accent, spaceBefore=8, spaceAfter=4, keepWithNext=1),
            3: ParagraphStyle("h3", fontName=_BOLD, fontSize=10.5, leading=14, textColor=accent, spaceBefore=6, spaceAfter=3, keepWithNext=1)}
    grid = [("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#C9D1DA")), ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("LEFTPADDING", (0, 0), (-1, -1), 4), ("RIGHTPADDING", (0, 0), (-1, -1), 4), ("TOPPADDING", (0, 0), (-1, -1), 3),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]

    story: list = []
    story.append(Paragraph(_txt(doc.title), ParagraphStyle("t", fontName=_BOLD, fontSize=22, leading=26, textColor=primary, spaceAfter=3)))
    if doc.subtitle:
        story.append(Paragraph(_txt(doc.subtitle), ParagraphStyle("s", fontName=_REG, fontSize=13, leading=17, textColor=accent, spaceAfter=4)))
    if doc.meta:
        story.append(Paragraph(_txt("   ·   ".join(f"{k} : {v}" for k, v in doc.meta)),
                               ParagraphStyle("m", fontName=_REG, fontSize=9, leading=12, textColor=grey, spaceAfter=10)))

    def table(headers, rows, widths=None, head=True, key_col=False, mono_col=None):
        n = len(headers) if headers else len(rows[0])
        w = widths if widths and len(widths) == n else [1.0] * n
        w = [usable * x / sum(w) for x in w]
        data = []
        if head:
            data.append([Paragraph(_txt(h), st_head) for h in headers])
        for r in rows:
            data.append([Paragraph(_txt(v), st_cell_b if (key_col and i == 0) else st_cell) for i, v in enumerate(r)])
        tb = RLTable(data, colWidths=w, repeatRows=1 if head else 0)
        style = list(grid)
        if head:
            style.append(("BACKGROUND", (0, 0), (-1, 0), primary))
        if key_col:
            style.append(("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#EEF2F6")))
        tb.setStyle(TableStyle(style))
        return tb

    for blk in doc.blocks:
        if isinstance(blk, H):
            story.append(Paragraph(_txt(blk.text), st_h[min(blk.level, 3)]))
        elif isinstance(blk, P):
            story.append(Paragraph(_txt(blk.text), ParagraphStyle("pm", parent=st_body, fontName=_IT, textColor=grey) if blk.muted else st_body))
        elif isinstance(blk, KV):
            story += [table(None, [[k, v] for k, v in blk.pairs], [0.32, 0.68], head=False, key_col=True), Spacer(1, 7)]
        elif isinstance(blk, Table):
            if not blk.rows:
                story.append(Paragraph(_txt(ec.t(lang, "empty")), ParagraphStyle("e", parent=st_body, fontName=_IT, textColor=grey)))
            else:
                story += [table(blk.headers, blk.rows[: ec.MAX_ROWS], blk.widths), Spacer(1, 7)]
        elif isinstance(blk, Checks):
            story += [Spacer(1, 3), _Checks(blk, primary, usable), Spacer(1, 3)]
        elif isinstance(blk, Logic):
            story += [table(None, [[k, v] for k, v in blk.steps], [0.26, 0.74], head=False, key_col=True), Spacer(1, 7)]
        elif isinstance(blk, Note):
            bad = blk.kind in ("draft", "warn")
            tb = RLTable([[Paragraph(_txt(blk.text), ParagraphStyle("n", fontName=_BOLD, fontSize=9.5, leading=12.5,
                                                                    textColor=colors.HexColor("#8A2A1E") if bad else colors.black))]], colWidths=[usable])
            tb.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 0.8, colors.HexColor("#B43C2C") if bad else colors.HexColor("#C9D1DA")),
                                    ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FBEDEA") if bad else colors.HexColor("#EEF2F6")),
                                    ("LEFTPADDING", (0, 0), (-1, -1), 6), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))
            story += [tb, Spacer(1, 7)]
        elif isinstance(blk, PageBreak):
            story.append(RLPageBreak())

    out = io.BytesIO()
    tmpl = BaseDocTemplate(out, pagesize=A4, leftMargin=lm, rightMargin=rm, topMargin=2.9 * cm, bottomMargin=2.2 * cm,
                           title=ec.safe(f"{doc.title} — {doc.subtitle}" if doc.subtitle else doc.title, 250), author="OntoForge",
                           creator="OntoForge", subject="", invariant=True, lang=lang)
    tmpl.addPageTemplates([PageTemplate(id="p", frames=[Frame(lm, 2.2 * cm, usable, Hh - 5.1 * cm, id="f", leftPadding=0, rightPadding=0,
                                                                 topPadding=0, bottomPadding=0)])])
    tmpl.build(story, canvasmaker=Canvas)
    return out.getvalue()


def _plain(s: str) -> str:
    """Text for canvas.drawString (no markup there): only the glyph filter applies."""
    return "".join(c if ord(c) in _GLYPHS else "?" for c in ec.safe(s).replace("\n", " "))
