"""OntoForge template of the Word / PDF exports of the workshop (L59): per-project logo, colours, footer, language.

Stored in two annex files of the project (never in ``project.json``, so nothing else of the workshop changes):
``workshop-export-template.json`` (settings) and ``workshop-export-logo.png`` (the logo as used by the exports).

The logo is never kept as uploaded. A PNG or JPEG is decoded by Pillow (size and pixel limits, no animation) and re-encoded as a
PNG without any metadata; an SVG is parsed with ``defusedxml``, rebuilt from an allow-list of drawing elements and attributes
(no script, no external reference, no style sheet, no ``foreignObject``), then rasterised once with svglib + pypdfium2. Whatever
the format, the exports only ever embed a PNG that this module produced.
"""
from __future__ import annotations

import io
import json
import re
import unicodedata
from typing import Any, Optional

from ..projects import store

SETTINGS_FILE = "workshop-export-template.json"
LOGO_FILE = "workshop-export-logo.png"

MAX_LOGO_BYTES = 512 * 1024          # uploaded file
MAX_LOGO_SIDE = 4000                 # pixels, PNG / JPEG as uploaded
MAX_LOGO_PIXELS = 12_000_000
LOGO_OUT_SIDE = 800                  # longest side of the stored PNG
MAX_SVG_NODES = 2000
FOOTER_MAX = 160
LANGS = ("auto", "fr", "en")

DEFAULTS: dict[str, Any] = {"primary": "#1F3A5F", "accent": "#5B7C99", "footer": "", "language": "auto", "use_logo": True}
_HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")


class TemplateError(ValueError):
    """Invalid template input; ``code`` is stable (tests), ``params`` fill the message."""

    def __init__(self, code: str, **params: Any) -> None:
        super().__init__(code)
        self.code = code
        self.params = params


# ---- settings ------------------------------------------------------------------------------------------------------------

def _clean_text(v: Any, field: str, max_len: int) -> str:
    if v is None:
        return ""
    if not isinstance(v, str):
        raise TemplateError("bad_type", field=field)
    s = unicodedata.normalize("NFC", v).replace("\r", " ").replace("\n", " ").strip()
    if any(unicodedata.category(c) in ("Cc", "Cs", "Co", "Cf") for c in s):
        raise TemplateError("bad_chars", field=field)
    if len(s) > max_len:
        raise TemplateError("too_long", field=field, max=max_len)
    return s


def load_settings(pid: str) -> dict[str, Any]:
    """Saved settings completed with the defaults (an unreadable file gives the defaults)."""
    out = dict(DEFAULTS)
    try:
        raw = json.loads(store.read_file(pid, SETTINGS_FILE) or "{}")
    except (ValueError, OSError):
        raw = {}
    if isinstance(raw, dict):
        for k in DEFAULTS:
            if k in raw:
                out[k] = raw[k]
    # a stored value that no longer passes the checks falls back to the default (file edited by hand)
    if not (isinstance(out["primary"], str) and _HEX.match(out["primary"])):
        out["primary"] = DEFAULTS["primary"]
    if not (isinstance(out["accent"], str) and _HEX.match(out["accent"])):
        out["accent"] = DEFAULTS["accent"]
    if not isinstance(out["footer"], str) or len(out["footer"]) > FOOTER_MAX:
        out["footer"] = ""
    if out["language"] not in LANGS:
        out["language"] = "auto"
    out["use_logo"] = bool(out["use_logo"])
    return out


def update_settings(pid: str, body: Any) -> dict[str, Any]:
    """Partial update (only the fields present change); unknown fields are refused."""
    if not isinstance(body, dict):
        raise TemplateError("bad_body")
    unknown = sorted(set(body) - set(DEFAULTS))
    if unknown:
        raise TemplateError("unknown_field", field=unknown[0])
    cur = load_settings(pid)
    for k in ("primary", "accent"):
        if k in body:
            v = body[k]
            if v is None:
                cur[k] = DEFAULTS[k]
            elif isinstance(v, str) and _HEX.match(v):
                cur[k] = v.upper()
            else:
                raise TemplateError("bad_color", field=k)
    if "footer" in body:
        cur["footer"] = _clean_text(body["footer"], "footer", FOOTER_MAX)
    if "language" in body:
        if body["language"] not in LANGS:
            raise TemplateError("bad_value", field="language", allowed=", ".join(LANGS))
        cur["language"] = body["language"]
    if "use_logo" in body:
        if not isinstance(body["use_logo"], bool):
            raise TemplateError("bad_type", field="use_logo")
        cur["use_logo"] = body["use_logo"]
    store.write_file(pid, SETTINGS_FILE, json.dumps(cur, ensure_ascii=False, indent=2))
    return cur


def view(pid: str) -> dict[str, Any]:
    return {**load_settings(pid), "has_logo": logo_png(pid) is not None, "defaults": dict(DEFAULTS),
            "limits": {"logo_bytes": MAX_LOGO_BYTES, "logo_formats": ["png", "jpeg", "svg"], "footer": FOOTER_MAX}}


# ---- logo ----------------------------------------------------------------------------------------------------------------

def logo_png(pid: str) -> Optional[bytes]:
    """The stored logo (PNG produced by this module), or None."""
    try:
        path = store.project_dir(pid) / LOGO_FILE
        return path.read_bytes() if path.is_file() else None
    except OSError:
        return None


def delete_logo(pid: str) -> bool:
    path = store.project_dir(pid) / LOGO_FILE
    if path.is_file():
        path.unlink()
        return True
    return False


def save_logo(pid: str, data: bytes) -> dict[str, Any]:
    """Check, sanitise and store an uploaded logo; returns ``{format, width, height, bytes}``."""
    png, fmt = sanitize_logo(data)
    store.write_file(pid, LOGO_FILE, png)
    from PIL import Image
    with Image.open(io.BytesIO(png)) as im:
        w, h = im.size
    return {"format": fmt, "width": w, "height": h, "bytes": len(png)}


def sniff(data: bytes) -> str:
    """Format from the content, never from the file name or the declared type."""
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if data[:3] == b"\xff\xd8\xff":
        return "jpeg"
    head = data[:2048].lstrip(b"\xef\xbb\xbf \t\r\n")
    if head.startswith(b"<?xml") or head.startswith(b"<svg") or head.startswith(b"<!--") or head.startswith(b"<!DOCTYPE"):
        return "svg"
    raise TemplateError("logo_format")


def sanitize_logo(data: bytes) -> tuple[bytes, str]:
    if not isinstance(data, (bytes, bytearray)) or not data:
        raise TemplateError("logo_empty")
    if len(data) > MAX_LOGO_BYTES:
        raise TemplateError("logo_too_big", max=MAX_LOGO_BYTES // 1024)
    fmt = sniff(bytes(data))
    if fmt == "svg":
        return _svg_to_png(bytes(data)), "svg"
    return _raster_to_png(bytes(data), fmt), fmt


def _fit_png(im) -> bytes:
    from PIL import Image
    im = im.convert("RGBA")
    im.thumbnail((LOGO_OUT_SIDE, LOGO_OUT_SIDE), Image.LANCZOS)
    out = io.BytesIO()
    im.save(out, "PNG", optimize=True)     # a fresh image: no EXIF, ICC, text chunks or trailing data
    return out.getvalue()


def _raster_to_png(data: bytes, fmt: str) -> bytes:
    from PIL import Image, UnidentifiedImageError
    Image.MAX_IMAGE_PIXELS = MAX_LOGO_PIXELS
    try:
        with Image.open(io.BytesIO(data)) as im:
            if (im.format or "").lower() != fmt:
                raise TemplateError("logo_corrupt")
            w, h = im.size
            if w < 1 or h < 1 or w > MAX_LOGO_SIDE or h > MAX_LOGO_SIDE or w * h > MAX_LOGO_PIXELS:
                raise TemplateError("logo_dimensions", max=MAX_LOGO_SIDE)
            if getattr(im, "n_frames", 1) > 1:
                im.seek(0)
            im.load()                      # full decode: a truncated or hostile file fails here
            return _fit_png(im)
    except TemplateError:
        raise
    except (UnidentifiedImageError, Image.DecompressionBombError, Image.DecompressionBombWarning, OSError, ValueError, SyntaxError):
        raise TemplateError("logo_corrupt") from None


# SVG: allow-list of what a logo needs. Anything else (script, style, image, use, foreignObject, a, animate, ...) is dropped.
_SVG_NS = "http://www.w3.org/2000/svg"
_SVG_TAGS = {"svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "defs", "linearGradient",
             "radialGradient", "stop", "clipPath", "title", "desc"}
_SVG_ATTRS = {"viewBox", "width", "height", "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "d", "points",
              "fill", "fill-opacity", "fill-rule", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin",
              "stroke-miterlimit", "opacity", "transform", "id", "offset", "stop-color", "stop-opacity", "gradientUnits",
              "gradientTransform", "clip-path", "preserveAspectRatio", "clip-rule"}
_SAFE_VALUE = re.compile(r"^[\w\s#.,;:%()\-+\"'/]*$")
_URL_REF = re.compile(r"url\(\s*#[\w\-]+\s*\)")


def _svg_value_ok(name: str, value: str) -> bool:
    if len(value) > 20000:
        return False
    if name in ("fill", "stroke", "stop-color", "clip-path"):
        v = value.strip()
        if "url(" in v.lower():
            return bool(_URL_REF.fullmatch(v)) or bool(re.fullmatch(r"url\(\s*#[\w\-]+\s*\)\s*\w*", v))
    low = value.lower()
    if any(b in low for b in ("javascript", "data:", "http:", "https:", "file:", "<", ">", "&", "@import", "expression(")):
        return False
    return bool(_SAFE_VALUE.match(value))


MAX_SVG_DEPTH = 64   # SEC-L59-07 : niveaux d'éléments imbriqués d'un logo SVG


def _svg_to_png(data: bytes) -> bytes:
    from defusedxml import ElementTree as DET
    from defusedxml.common import DefusedXmlException
    from xml.etree import ElementTree as ET
    try:
        root = DET.fromstring(data, forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except (DefusedXmlException, ET.ParseError, ValueError):
        raise TemplateError("logo_svg_unsafe") from None
    if root.tag != f"{{{_SVG_NS}}}svg":
        raise TemplateError("logo_svg_unsafe")
    count = [0]

    def rebuild(src, depth: int = 0) -> Optional[Any]:
        if depth > MAX_SVG_DEPTH:              # SEC-L59-07 : imbrication bornée, jamais de RecursionError (500)
            raise TemplateError("logo_svg_too_complex")
        ns, _, tag = src.tag.partition("}") if src.tag.startswith("{") else ("", "", src.tag)
        if (ns[1:] if ns else "") != _SVG_NS or tag not in _SVG_TAGS:
            return None                        # element (and everything under it) dropped
        count[0] += 1
        if count[0] > MAX_SVG_NODES:
            raise TemplateError("logo_svg_too_complex")
        el = ET.Element(f"{{{_SVG_NS}}}{tag}")
        for k, v in src.attrib.items():
            if k.startswith("{") or k not in _SVG_ATTRS or not _svg_value_ok(k, v):
                continue                       # namespaced attributes (xlink:href, xml:...), events, style: dropped
            el.set(k, v)
        if tag in ("title", "desc"):
            el.text = ""
        for child in src:
            c = rebuild(child, depth + 1)
            if c is not None:
                el.append(c)
        return el

    try:
        clean = rebuild(root)
    except RecursionError:
        raise TemplateError("logo_svg_too_complex") from None
    if clean is None or not any(True for _ in clean.iter() if _ is not clean):
        raise TemplateError("logo_svg_unsafe")
    if "viewBox" not in clean.attrib and not ("width" in clean.attrib and "height" in clean.attrib):
        raise TemplateError("logo_svg_size")
    ET.register_namespace("", _SVG_NS)
    xml = ET.tostring(clean, encoding="utf-8")
    try:
        from svglib.svglib import SvgRenderer
        from lxml import etree
        import pypdfium2 as pdfium
        from reportlab.graphics import renderPDF
        # lxml parser without entity resolution nor network, on bytes we rebuilt ourselves
        parser = etree.XMLParser(resolve_entities=False, no_network=True, load_dtd=False, huge_tree=False)
        tree = etree.fromstring(xml, parser)
        drawing = SvgRenderer("logo.svg").render(tree)
        if drawing is None or not drawing.width or not drawing.height:
            raise TemplateError("logo_svg_size")
        w, h = float(drawing.width), float(drawing.height)
        if not (0 < w < 100000 and 0 < h < 100000):
            raise TemplateError("logo_svg_size")
        pdf = io.BytesIO()
        from reportlab.pdfgen import canvas
        c = canvas.Canvas(pdf, pagesize=(w, h))
        renderPDF.draw(drawing, c, 0, 0)
        c.showPage()
        c.save()
        doc = pdfium.PdfDocument(pdf.getvalue())
        scale = min(LOGO_OUT_SIDE / max(w, h), 8.0)
        bitmap = doc[0].render(scale=scale, may_draw_forms=False)
        im = bitmap.to_pil()
        doc.close()
    except TemplateError:
        raise
    except Exception:  # noqa: BLE001 — any renderer failure on a hostile or odd file is a refusal, never a 500
        raise TemplateError("logo_svg_unsafe") from None
    return _fit_png(im)
