"""
Deterministic generator for Ziphro's ANSI Shadow ASCII brand logo assets.

Builds pixel-exact SVG and high-DPI antialiased PNG renders directly from the
canonical 44x6 box-drawing ASCII grid used by the CLI and auth experience,
converted into Ziphro's obsidian dark palette:
  - "ZIPH": #F5F4EF solid fill with #9E9C93 wireframe shadow
  - "RO":   #F54E00 solid fill with #FF945C wireframe shadow

Outputs:
  - public/logo.png      (transparent high-DPI website & brand logo)
  - public/logo.svg      (matching geometric SVG vector logo)
  - public/logo-og.png   (1200x630 obsidian #090908 social/OG preview card)
"""

from __future__ import annotations

import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT_DIR = Path(__file__).resolve().parent.parent
PUBLIC_DIR = ROOT_DIR / "public"

ASCII_LOGO_LINES = [
    ("███████╗██╗██████╗ ██╗  ██╗", "██████╗  ██████╗ "),
    ("╚══███╔╝██║██╔══██╗██║  ██║", "██╔══██╗██╔═══██╗"),
    ("  ███╔╝ ██║██████╔╝███████║", "██████╔╝██║   ██║"),
    (" ███╔╝  ██║██╔═══╝ ██╔══██║", "██╔══██╗██║   ██║"),
    ("███████╗██║██║     ██║  ██║", "██║  ██║╚██████╔╝"),
    ("╚══════╝╚═╝╚═╝     ╚═╝  ╚═╝", "╚═╝  ╚═╝ ╚═════╝ "),
]

COLORS = {
    "ziph_fill": "#F5F4EF",
    "ziph_shadow": "#9E9C93",
    "ro_fill": "#F54E00",
    "ro_shadow": "#FF945C",
    "canvas": "#090908",
    "card": "#121211",
    "hairline": "#22221F",
}

CELL_W = 24
CELL_H = 54
PADDING_X = 8
PADDING_Y = 6
SUPERSAMPLE = 4


def get_box_rects(ch: str, x0: float, y0: float, w: float, h: float) -> list[tuple[float, float, float, float]]:
    """Returns crisp pixel-snapped horizontal/vertical rectangles for each ASCII box glyph."""
    if ch == "█":
        # Tiny overlap prevents subpixel seams between adjacent solid blocks
        return [(x0, y0, x0 + w + 0.35, y0 + h + 0.35)]

    t = max(2.8, w * 0.145)  # double-line stroke thickness visible even at small navbar scale
    xa = x0 + w * 0.30
    xb = x0 + w * 0.70
    ya = y0 + h * 0.40
    yb = y0 + h * 0.60
    x1 = x0 + w + 0.35
    y1 = y0 + h + 0.35

    def hseg(sx: float, ex: float, cy: float) -> tuple[float, float, float, float]:
        return (sx, cy - t / 2, ex, cy + t / 2)

    def vseg(cx: float, sy: float, ey: float) -> tuple[float, float, float, float]:
        return (cx - t / 2, sy, cx + t / 2, ey)

    if ch == "═":
        return [hseg(x0, x1, ya), hseg(x0, x1, yb)]
    if ch == "║":
        return [vseg(xa, y0, y1), vseg(xb, y0, y1)]
    if ch == "╔":
        return [
            hseg(xa - t / 2, x1, ya),
            vseg(xa, ya - t / 2, y1),
            hseg(xb - t / 2, x1, yb),
            vseg(xb, yb - t / 2, y1),
        ]
    if ch == "╗":
        return [
            hseg(x0, xb + t / 2, ya),
            vseg(xb, ya - t / 2, y1),
            hseg(x0, xa + t / 2, yb),
            vseg(xa, yb - t / 2, y1),
        ]
    if ch == "╚":
        return [
            vseg(xa, y0, yb + t / 2),
            hseg(xa - t / 2, x1, yb),
            vseg(xb, y0, ya + t / 2),
            hseg(xb - t / 2, x1, ya),
        ]
    if ch == "╝":
        return [
            vseg(xb, y0, yb + t / 2),
            hseg(x0, xb + t / 2, yb),
            vseg(xa, y0, ya + t / 2),
            hseg(x0, xa + t / 2, ya),
        ]
    return []


def collect_glyph_shapes() -> tuple[int, int, list[tuple[str, float, float, float, float]]]:
    cols = max(len(ziph) + len(ro) for ziph, ro in ASCII_LOGO_LINES)
    rows = len(ASCII_LOGO_LINES)
    width = cols * CELL_W + PADDING_X * 2
    height = rows * CELL_H + PADDING_Y * 2
    shapes: list[tuple[str, float, float, float, float]] = []

    for r, (ziph_part, ro_part) in enumerate(ASCII_LOGO_LINES):
        line = ziph_part + ro_part
        split_col = len(ziph_part)
        y0 = PADDING_Y + r * CELL_H
        for c, ch in enumerate(line):
            if ch == " ":
                continue
            x0 = PADDING_X + c * CELL_W
            is_ro = c >= split_col
            if ch == "█":
                color = COLORS["ro_fill"] if is_ro else COLORS["ziph_fill"]
            else:
                color = COLORS["ro_shadow"] if is_ro else COLORS["ziph_shadow"]

            for rx0, ry0, rx1, ry1 in get_box_rects(ch, x0, y0, CELL_W, CELL_H):
                shapes.append((color, rx0, ry0, rx1, ry1))

    return width, height, shapes


def render_transparent_png(output_path: Path) -> Image.Image:
    width, height, shapes = collect_glyph_shapes()
    hi_w, hi_h = width * SUPERSAMPLE, height * SUPERSAMPLE
    img_hi = Image.new("RGBA", (hi_w, hi_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img_hi)

    for color, rx0, ry0, rx1, ry1 in shapes:
        draw.rectangle(
            (rx0 * SUPERSAMPLE, ry0 * SUPERSAMPLE, rx1 * SUPERSAMPLE, ry1 * SUPERSAMPLE),
            fill=color,
        )

    final_img = img_hi.resize((width, height), Image.Resampling.LANCZOS)
    final_img.save(output_path, format="PNG", optimize=True)
    return final_img


def render_svg(output_path: Path) -> None:
    width, height, shapes = collect_glyph_shapes()
    lines = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" fill="none" role="img" aria-label="Ziphro">',
        "  <title>Ziphro</title>",
    ]
    for color, rx0, ry0, rx1, ry1 in shapes:
        rw = rx1 - rx0
        rh = ry1 - ry0
        lines.append(
            f'  <rect x="{rx0:.2f}" y="{ry0:.2f}" width="{rw:.2f}" height="{rh:.2f}" fill="{color}"/>'
        )
    lines.append("</svg>")
    output_path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def render_og_card(logo_img: Image.Image, output_path: Path) -> None:
    card_w, card_h = 1200, 630
    bg = Image.new("RGBA", (card_w, card_h), COLORS["canvas"])

    # Subtle ambient Cursor Orange radial glow matching Ziphro dark theme
    glow = Image.new("RGBA", (card_w, card_h), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse((240, 120, 960, 520), fill=(245, 78, 0, 46))
    glow = glow.filter(ImageFilter.GaussianBlur(radius=95))
    bg = Image.alpha_composite(bg, glow)

    # Outer hairline border
    border_draw = ImageDraw.Draw(bg)
    border_draw.rounded_rectangle(
        (40, 40, card_w - 40, card_h - 40),
        radius=20,
        outline=COLORS["hairline"],
        width=2,
    )

    target_w = 880
    target_h = int(logo_img.height * (target_w / logo_img.width))
    resized_logo = logo_img.resize((target_w, target_h), Image.Resampling.LANCZOS)
    ox = (card_w - target_w) // 2
    oy = (card_h - target_h) // 2
    bg.alpha_composite(resized_logo, (ox, oy))
    bg.convert("RGB").save(output_path, format="PNG", optimize=True)


def main() -> None:
    os.makedirs(PUBLIC_DIR, exist_ok=True)
    logo_png = PUBLIC_DIR / "logo.png"
    logo_svg = PUBLIC_DIR / "logo.svg"
    logo_og = PUBLIC_DIR / "logo-og.png"

    rendered = render_transparent_png(logo_png)
    render_svg(logo_svg)
    render_og_card(rendered, logo_og)

    print(f"Generated {logo_png.relative_to(ROOT_DIR)} ({rendered.size[0]}x{rendered.size[1]}, RGBA)")
    print(f"Generated {logo_svg.relative_to(ROOT_DIR)}")
    print(f"Generated {logo_og.relative_to(ROOT_DIR)} (1200x630)")


if __name__ == "__main__":
    main()
