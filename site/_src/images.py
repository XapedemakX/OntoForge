"""Convert raw app captures (journal/L54/site/app-raw, from app-captures.mjs) to WebP for the site:
python3 -I site/_src/images.py   (RAW_DIR=journal/L79/site/app-raw for the L79 Query and OGS captures)
- desktop <name>.png (1440x900) -> assets/img/app/<lang>/<theme>/<name>.webp
- mobile m-<name>.png (400 css px at 2.26x) -> <name>-m.webp, cropped on the useful top part, served under 600 px"""
import os
from pathlib import Path
from PIL import Image
ROOT = Path(__file__).resolve().parents[2]
RAW, OUT = ROOT / os.environ.get('RAW_DIR', 'journal/L54/site/app-raw'), ROOT / 'site/assets/img/app'
USED = {'ontologie', 'carte-metier', 'conformite', 'analyse', 'modele', 'exports', 'workshop-ba', 'workshop-projected', 'requete', 'ogs'}
# Screens with no phone layout (business workshop, desktop and projector only): phone variant = crop of the desktop shot
DESKTOP_CROP = {'workshop-projected': (958, 130, 1418, 840), 'workshop-ba': (410, 230, 1056, 662)}
MOBILE_W, MOBILE_CROP_H = 720, 1400   # crop height in raw pixels (about 620 css px of the phone screen)
total = 0
for png in sorted(RAW.glob('*/*/*.png')):
    lang, theme = png.parent.parent.name, png.parent.name
    stem = png.stem
    mobile = stem.startswith('m-')
    name = stem[2:] if mobile else stem
    if name not in USED:
        continue
    im = Image.open(png).convert('RGB')
    if mobile:
        im = im.crop((0, 0, im.width, min(im.height, MOBILE_CROP_H)))
        im = im.resize((MOBILE_W, round(im.height * MOBILE_W / im.width)), Image.LANCZOS)
    dst = OUT / lang / theme / (name + ('-m' if mobile else '') + '.webp')
    dst.parent.mkdir(parents=True, exist_ok=True)
    im.save(dst, 'WEBP', quality=80, method=6)
    total += dst.stat().st_size
    if not mobile and name in DESKTOP_CROP:
        m = im.crop(DESKTOP_CROP[name])
        m = m.resize((MOBILE_W, round(m.height * MOBILE_W / m.width)), Image.LANCZOS)
        mdst = dst.with_name(name + '-m.webp'); m.save(mdst, 'WEBP', quality=82, method=6)
        total += mdst.stat().st_size
        print(name, lang, theme, m.size)
print(f'{total // 1024} KiB written')
