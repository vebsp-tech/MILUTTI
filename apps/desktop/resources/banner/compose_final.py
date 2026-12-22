# -*- coding: utf-8 -*-
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

BASE = r"C:\Users\Андрей\Desktop\ПРОЕКТЫ GPT\Баннеры DD-ZG-PL\Баннеры DD"
TMP = r"C:\Users\A4F7~1\AppData\Local\Temp\rufp"
F_BAHN = r"C:\Windows\Fonts\bahnschrift.ttf"
F_ROBOTO = os.path.join(TMP, "fonts", "roboto", "Roboto-VF.ttf")

SRC = os.path.join(BASE, "banner_dd_new_year_1920x630_clean.png")
OUT_PNG = os.path.join(BASE, "banner_dd_new_year_1920x630_v9.png")
OUT_WEBP = os.path.join(BASE, "banner_dd_new_year_1920x630_v9.webp")

LEGAL1 = "Акция распространяется на изделия с бриллиантами с 25.12.2026 по 31.12.2026"
LEGAL2 = "Реклама ООО “Даймонд Дистрикт” ОГРН 1227700460998 ИНН 9709084021"

X_LEFT = 130


def fit_font(path, text, target_h, target_w=None, axes=None):
    lo, hi = 8, 400

    def ink(sz):
        f = ImageFont.truetype(path, sz)
        if axes:
            try:
                f.set_variation_by_axes(axes)
            except Exception:
                pass
        b = f.getbbox(text)
        return b[3] - b[1], b[2] - b[0], b, f

    for _ in range(24):
        mid = (lo + hi) // 2
        ih, iw, b, f = ink(mid)
        if ih < target_h:
            lo = mid
        else:
            hi = mid
    sz = hi
    if target_w and len(text) > 1 and ink(sz)[1] > target_w:
        lo2, hi2 = 8, sz
        while lo2 < hi2:
            mid = (lo2 + hi2 + 1) // 2
            if ink(mid)[1] <= target_w:
                lo2 = mid
            else:
                hi2 = mid - 1
        sz = lo2
    ih, iw, b, f = ink(sz)
    tracking = 0.0
    if target_w and len(text) > 1:
        tracking = (target_w - iw) / (len(text) - 1)
    return f, b, tracking


def render_line(text, font, fill, tracking=0.0):
    pad = 8
    bbox = font.getbbox(text)
    W = int((bbox[2] - bbox[0]) + tracking * max(0, len(text) - 1)) + pad * 2 + 4
    H = (bbox[3] - bbox[1]) + pad * 2
    L = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(L)
    if abs(tracking) > 0.01:
        x = float(pad - bbox[0])
        for ch in text:
            d.text((x, pad - bbox[1]), ch, font=font, fill=fill + (255,))
            x += font.getlength(ch) + tracking
    else:
        d.text((pad - bbox[0], pad - bbox[1]), text, font=font, fill=fill + (255,))
    return L.crop(L.getbbox())


def with_shadow(L, blur=5, alpha=95, dy=3):
    W, H = L.width + blur * 4, L.height + blur * 4 + dy
    sh = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    mask = L.split()[3].point(lambda a: min(a, alpha))
    black = Image.new("RGBA", L.size, (10, 16, 11, 0))
    black.putalpha(mask)
    sh.alpha_composite(black, (blur * 2, blur * 2 + dy))
    sh = sh.filter(ImageFilter.GaussianBlur(blur))
    sh.alpha_composite(L, (blur * 2, blur * 2))
    return sh


def put(canvas, L, x, y):
    canvas.alpha_composite(L, (int(x), int(y)))


def put_center(canvas, L, cx, cy):
    put(canvas, L, cx - L.width / 2, cy - L.height / 2)


def sample_gold(a):
    zone = a[100:300, 100:700]
    mask = ((zone[:, :, 0] - zone[:, :, 2]) > 30) & (zone[:, :, 0] > 140)
    if mask.sum() < 50:
        return (214, 178, 112)
    med = np.median(zone[mask], axis=0).astype(int)
    return tuple(med)


def main():
    canvas = Image.open(SRC).convert("RGBA")
    assert canvas.size == (1920, 630), canvas.size
    a = np.array(canvas.convert("RGB"))
    gold = sample_gold(a)
    print("gold:", gold)

    white = (255, 255, 255)

    f_head, _, _ = fit_font(F_BAHN, "С НОВЫМ", 58, None, [560])
    l_h1 = render_line("С НОВЫМ", f_head, white, 3.0)
    l_h2 = render_line("ГОДОМ", f_head, white, 3.0)
    h1 = with_shadow(l_h1)
    h2 = with_shadow(l_h2)

    f_ds, _, _ = fit_font(F_BAHN, "доп. скидка", 34, None, [480])
    ds = render_line("доп. скидка", f_ds, white, 1.5)

    f_pct, _, _ = fit_font(F_BAHN, "25%", 66, None, [620])
    pct = render_line("25%", f_pct, gold)

    f_pc, _, tr_pc = fit_font(F_BAHN, "ПРОМОКОД", 24, None, [480])
    pc = render_line("ПРОМОКОД", f_pc, white, max(tr_pc, 6.0))

    f_code, _, _ = fit_font(F_BAHN, "25NG2026", 38, None, [560])
    code = render_line("25NG2026", f_code, white, 2.0)
    fx, fy = 26, 16
    fw, fh = code.width + fx * 2, code.height + fy * 2
    frame = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
    fd = ImageDraw.Draw(frame)
    fd.rounded_rectangle((1, 1, fw - 2, fh - 2), radius=12, outline=gold + (235,), width=2)
    frame.alpha_composite(code, (fx, fy))

    RING_L, RING_R = 830.0, 1105.0
    BAUBLE = 736.0
    CY = 305.0
    SH = 10.0

    x_head = BAUBLE - l_h1.width - SH
    head_h = h1.height + 10 + h2.height
    y = CY - head_h / 2
    put(canvas, h1, x_head, y)
    put(canvas, h2, x_head, y + h1.height + 10)
    print("head: ink right", x_head + SH + l_h1.width, "y", round(y), "-", round(y + head_h))

    GAP = RING_L - BAUBLE
    x_right = RING_R + GAP - SH
    G1, G2, G3 = -6, 10, -6
    col = [
        with_shadow(ds, blur=3, alpha=90, dy=2),
        with_shadow(pct, blur=3, alpha=90, dy=2),
        with_shadow(pc, blur=3, alpha=90, dy=2),
        with_shadow(frame, blur=3, alpha=70, dy=2),
    ]
    col_h = col[0].height + G1 + col[1].height + G2 + col[2].height + G3 + col[3].height
    y = CY - col_h / 2
    for i, blk in enumerate(col):
        put(canvas, blk, x_right, y)
        y += blk.height + (G1 if i == 0 else G2 if i == 1 else G3 if i == 2 else 0)
    print("right col: x", round(x_right), "gap", GAP, "y", round(CY - col_h / 2), "-", round(CY + col_h / 2))

    f_legal = ImageFont.truetype(F_ROBOTO, 24)
    try:
        f_legal.set_variation_by_axes([100.0, 100.0])
    except Exception:
        pass
    l1 = render_line(LEGAL1, f_legal, white, 0.3)
    l2 = render_line(LEGAL2, f_legal, white, 0.3)
    put_center(canvas, l1, 960, 566)
    put_center(canvas, l2, 960, 600)

    canvas.convert("RGB").save(OUT_PNG)
    canvas.convert("RGB").save(OUT_WEBP, "WEBP", quality=92, method=6)
    print("saved", OUT_PNG)


if __name__ == "__main__":
    main()
