# -*- coding: utf-8 -*-
import os
from PIL import Image, ImageDraw, ImageFont

BASE = r"C:\Users\Андрей\Desktop\ПРОЕКТЫ GPT\Баннеры DD-ZG-PL\Баннеры DD"
TMP = r"C:\Users\A4F7~1\AppData\Local\Temp\rufp"
F_BAHN = r"C:\Windows\Fonts\bahnschrift.ttf"
F_ROBOTO = os.path.join(TMP, "fonts", "roboto", "Roboto-VF.ttf")

SRC = os.path.join(BASE, "banner_dd_new_year_1920x630_v2.png")
OUT = os.path.join(BASE, "banner_dd_new_year_1920x630_v3.png")

LEGAL1 = "Акция распространяется на изделия с бриллиантами с 25.12.2026 по 31.12.2026"
LEGAL2 = "Реклама ООО “Даймонд Дистрикт” ОГРН 1227700460998 ИНН 9709084021"


def load_bahn(sz, wght=None):
    f = ImageFont.truetype(F_BAHN, sz)
    if wght is not None:
        try:
            f.set_variation_by_axes([wght])
        except Exception:
            pass
    return f


def load_roboto_thin(sz):
    f = ImageFont.truetype(F_ROBOTO, sz)
    try:
        f.set_variation_by_axes([100.0, 100.0])
    except Exception:
        try:
            f.set_variation_by_name("Thin")
        except Exception:
            pass
    return f


def render_line(text, font, fill, tracking=0.0):
    pad = 8
    bbox = font.getbbox(text)
    ink_w = bbox[2] - bbox[0]
    ink_h = bbox[3] - bbox[1]
    W = int(ink_w + tracking * max(0, len(text) - 1)) + pad * 2 + 4
    H = ink_h + pad * 2
    L = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(L)
    x = float(pad - bbox[0])
    if abs(tracking) > 0.01:
        for ch in text:
            d.text((x, pad - bbox[1]), ch, font=font, fill=fill + (255,))
            x += font.getlength(ch) + tracking
    else:
        d.text((x, pad - bbox[1]), text, font=font, fill=fill + (255,))
    box = L.getbbox()
    return L.crop(box)


def render_block(lines, font, fill, tracking=0.0, gap=10, align="center"):
    parts = [render_line(t, font, fill, tracking) for t in lines]
    W = max(p.width for p in parts)
    H = sum(p.height for p in parts) + gap * (len(parts) - 1)
    B = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    y = 0
    for p in parts:
        if align == "center":
            x = (W - p.width) // 2
        elif align == "right":
            x = W - p.width
        else:
            x = 0
        B.alpha_composite(p, (x, y))
        y += p.height + gap
    return B


def center_at(canvas, block, cx, cy):
    canvas.alpha_composite(block, (int(cx - block.width / 2), int(cy - block.height / 2)))


def main():
    canvas = Image.open(SRC).convert("RGBA")
    assert canvas.size == (1920, 630), canvas.size
    draw = ImageDraw.Draw(canvas)

    white = (255, 255, 255)

    f_small = load_bahn(40, 520)
    f_big = load_bahn(86, 600)
    t_small = render_block(["доп. скидка"], f_small, white, tracking=2.0)
    t_big = render_line("25%", f_big, white)
    gap = 14
    H = t_small.height + gap + t_big.height
    promo_left = Image.new("RGBA", (max(t_small.width, t_big.width), H), (0, 0, 0, 0))
    promo_left.alpha_composite(t_small, ((promo_left.width - t_small.width) // 2, 0))
    promo_left.alpha_composite(t_big, ((promo_left.width - t_big.width) // 2, t_small.height + gap))
    center_at(canvas, promo_left, 1215, 300)

    f_head = load_bahn(44, 520)
    f_code = load_bahn(72, 620)
    t_head = render_block(["ПРОМОКОД"], f_head, white, tracking=6.0)
    t_code = render_line("25NG2026", f_code, white)
    promo_right = Image.new("RGBA", (max(t_head.width, t_code.width), t_head.height + gap + t_code.height), (0, 0, 0, 0))
    promo_right.alpha_composite(t_head, ((promo_right.width - t_head.width) // 2, 0))
    promo_right.alpha_composite(t_code, ((promo_right.width - t_code.width) // 2, t_head.height + gap))
    center_at(canvas, promo_right, 1600, 300)

    f_legal = load_roboto_thin(24)
    l1 = render_line(LEGAL1, f_legal, white, tracking=0.3)
    l2 = render_line(LEGAL2, f_legal, white, tracking=0.3)
    center_at(canvas, l1, 960, 566)
    center_at(canvas, l2, 960, 600)

    canvas.convert("RGB").save(OUT)
    print("saved", OUT)
    print("promo_left", promo_left.size, "promo_right", promo_right.size)
    print("legal1", l1.size, "legal2", l2.size)


if __name__ == "__main__":
    main()
