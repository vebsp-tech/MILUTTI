# -*- coding: utf-8 -*-
import os
from PIL import Image, ImageDraw, ImageFont

from compose_final import (
    BASE, F_BAHN, F_ROBOTO, LEGAL1, LEGAL2,
    fit_font, render_line, with_shadow, put, put_center,
)

SRC = os.path.join(BASE, "banner_dd_new_year_1000x1000_clean.png")
OUT_PNG = os.path.join(BASE, "banner_dd_new_year_1000x1000_v5.png")
OUT_WEBP = os.path.join(BASE, "banner_dd_new_year_1000x1000_v5.webp")

GOLD = (203, 181, 148)
WHITE = (255, 255, 255)

RING_L, RING_R = 340.0, 700.0
HEAD_RIGHT = 390.0
CY = 470.0
SH = 10.0
GAP = 24.0


def main():
    canvas = Image.open(SRC).convert("RGBA")
    assert canvas.size == (1000, 1000), canvas.size

    f_head, _, _ = fit_font(F_BAHN, "С НОВЫМ", 64, 380, [560])
    l_h1 = render_line("С НОВЫМ", f_head, WHITE, 2.0)
    l_h2 = render_line("ГОДОМ", f_head, WHITE, 2.0)
    h1, h2 = with_shadow(l_h1, blur=4, alpha=95, dy=2), with_shadow(l_h2, blur=4, alpha=95, dy=2)

    f_ds, _, _ = fit_font(F_BAHN, "доп. скидка", 34, None, [480])
    ds = render_line("доп. скидка", f_ds, WHITE, 1.2)

    f_pct, _, _ = fit_font(F_BAHN, "25%", 74, None, [620])
    pct = render_line("25%", f_pct, GOLD)

    f_pc, _, tr_pc = fit_font(F_BAHN, "ПРОМОКОД", 26, None, [480])
    pc = render_line("ПРОМОКОД", f_pc, WHITE, max(tr_pc, 6.0))

    f_code, _, _ = fit_font(F_BAHN, "25NG2026", 42, None, [560])
    code = render_line("25NG2026", f_code, WHITE, 2.0)
    fx, fy = 24, 15
    fw, fh = code.width + fx * 2, code.height + fy * 2
    frame = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
    fd = ImageDraw.Draw(frame)
    fd.rounded_rectangle((1, 1, fw - 2, fh - 2), radius=12, outline=GOLD + (235,), width=2)
    frame.alpha_composite(code, (fx, fy))

    x_head = 90.0 - SH
    head_h = h1.height + 8 + h2.height
    y = 258.0
    put(canvas, h1, x_head, y)
    put(canvas, h2, x_head, y + h1.height + 8)
    print("head: ink left", x_head + SH, "ink right", x_head + SH + l_h1.width, "y", round(y), "-", round(y + head_h))

    x_right = 560.0 - SH
    dx = max(0, x_right + ds.width - 950)
    x_right -= dx
    COL_CY = 560.0
    G1, G2, G3 = 0, 12, 0
    col = [
        with_shadow(ds, blur=3, alpha=90, dy=2),
        with_shadow(pct, blur=3, alpha=90, dy=2),
        with_shadow(pc, blur=3, alpha=90, dy=2),
        with_shadow(frame, blur=3, alpha=70, dy=2),
    ]
    col_h = col[0].height + G1 + col[1].height + G2 + col[2].height + G3 + col[3].height
    y = COL_CY - col_h / 2
    for i, blk in enumerate(col):
        put(canvas, blk, x_right, y)
        y += blk.height + (G1 if i == 0 else G2 if i == 1 else G3 if i == 2 else 0)
    print("right col: x", round(x_right), "ink left", round(x_right + SH), "y", round(COL_CY - col_h / 2), "-", round(COL_CY + col_h / 2))

    f_legal = ImageFont.truetype(F_ROBOTO, 20)
    try:
        f_legal.set_variation_by_axes([100.0, 100.0])
    except Exception:
        pass
    l1 = with_shadow(render_line(LEGAL1, f_legal, WHITE, 0.2), blur=2, alpha=85, dy=1)
    l2 = with_shadow(render_line(LEGAL2, f_legal, WHITE, 0.2), blur=2, alpha=85, dy=1)
    put_center(canvas, l1, 500, 906)
    put_center(canvas, l2, 500, 940)

    canvas.convert("RGB").save(OUT_PNG)
    canvas.convert("RGB").save(OUT_WEBP, "WEBP", quality=92, method=6)
    print("saved", OUT_PNG)


if __name__ == "__main__":
    main()
