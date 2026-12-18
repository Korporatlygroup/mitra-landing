"""Builds the favicon and web-app icon set from the approved INOK mark (the shop-and-arrow logo).

usage: python tools/make_icons.py <inok-mark.png> <out-dir>
Writes: favicon.ico (16, 32, 48), favicon-16.png, favicon-32.png, apple-touch-icon.png (180, opaque white, as iOS fills
transparency with black), icon-192.png, icon-512.png (transparent) and icon-maskable-512.png (opaque, mark inside the 80% safe zone).
The mark is never stretched: it is fitted into a square with padding.
"""
import sys
from pathlib import Path
from PIL import Image

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
mark = Image.open(src).convert('RGBA')
bbox = mark.getbbox()
mark = mark.crop(bbox) if bbox else mark


def tile(size: int, fill: float, background=None) -> Image.Image:
    scale = size * fill / max(mark.size)
    m = mark.resize((max(1, round(mark.width * scale)), max(1, round(mark.height * scale))), Image.LANCZOS)
    canvas = Image.new('RGBA', (size, size), background or (0, 0, 0, 0))
    canvas.alpha_composite(m, ((size - m.width) // 2, (size - m.height) // 2))
    return canvas


tile(512, 0.92).save(out / 'icon-512.png', optimize=True)
tile(192, 0.92).save(out / 'icon-192.png', optimize=True)
tile(512, 0.62, (255, 255, 255, 255)).convert('RGB').save(out / 'icon-maskable-512.png', optimize=True)
tile(180, 0.84, (255, 255, 255, 255)).convert('RGB').save(out / 'apple-touch-icon.png', optimize=True)
tile(32, 0.96).save(out / 'favicon-32.png', optimize=True)
tile(16, 0.96).save(out / 'favicon-16.png', optimize=True)
tile(256, 0.96).save(out / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])
print('ok', sorted(p.name for p in out.iterdir()))
