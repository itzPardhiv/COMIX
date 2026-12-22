"""Draws build/icon.png and build/icon.ico: one comic page, three panels, a slanted gutter.

Small sizes are drawn on the pixel grid instead of being scaled down, so they stay sharp in the
taskbar and in Explorer. Needs Pillow: pip install pillow
"""
from pathlib import Path
from PIL import Image, ImageDraw

INK, PAPER, RED = (22, 22, 22, 255), (243, 241, 236, 255), (226, 58, 46, 255)
BUILD = Path(__file__).resolve().parent.parent / "build"


def draw(size: int) -> Image.Image:
    scale = 1 if size <= 32 else 8
    s = size * scale
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    def box(x0, y0, x1, y1, fill):  # x1 and y1 are exclusive
        d.rectangle((x0, y0, x1 - 1, y1 - 1), fill=fill)

    h = s
    w = round(s * 0.78 / 2) * 2
    left = (s - w) // 2
    edge = max(1, round(s * 0.045))  # ink outline, so the page also reads on white
    margin = max(1, round(s * 0.07))
    gutter = max(1, round(s * 0.05))

    box(left, 0, left + w, h, INK)
    box(left + edge, edge, left + w - edge, h - edge, PAPER)

    x0, x1 = left + edge + margin, left + w - edge - margin
    y0, y1 = edge + margin, h - edge - margin
    split = y0 + round((y1 - y0) * 0.44)
    box(x0, y0, x1, split, RED)

    top = split + gutter
    mid, slant = (x0 + x1) / 2, (x1 - x0) * 0.11
    a, b = mid + slant - gutter / 2, mid - slant - gutter / 2
    if size <= 24:  # too few pixels for a slant
        cut = (x0 + x1 - gutter) // 2
        box(x0, top, cut, y1, INK)
        box(cut + gutter, top, x1, y1, INK)
        return img
    d.polygon([(x0, top), (a, top), (b, y1 - 1), (x0, y1 - 1)], fill=INK)
    d.polygon([(a + gutter, top), (x1 - 1, top), (x1 - 1, y1 - 1), (b + gutter, y1 - 1)], fill=INK)
    return img if scale == 1 else img.resize((size, size), Image.LANCZOS)


sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
frames = [draw(n) for n in sizes]
draw(512).save(BUILD / "icon.png", optimize=True)
frames[-1].save(BUILD / "icon.ico", sizes=[(n, n) for n in sizes], append_images=frames[:-1])
print("icons written:", sizes)
