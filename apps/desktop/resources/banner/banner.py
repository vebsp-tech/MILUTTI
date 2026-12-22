# -*- coding: utf-8 -*-
"""
Сборка баннера произвольного размера.

AI рисует фон вместе с надписями (поле «текст»), поэтому единственное, что
верстает код, — это юртекст. Он добавляется точно, без участия модели.

Вызов: python banner.py <config.json>
"""
import json
import os
import re
import sys

import numpy as np
from PIL import Image, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import compose_final as cf

F_ROBOTO = os.path.join(HERE, "fonts", "Roboto-VF.ttf")
WHITE = (255, 255, 255)
GOLD_FIXED = (203, 181, 148)

fit_font = cf.fit_font
render_line = cf.render_line
with_shadow = cf.with_shadow
put = cf.put
put_center = cf.put_center

LEGAL_DEFAULT = [
    'Акция распространяется на изделия с бриллиантами с 25.12.2026 по 31.12.2026',
    'Реклама ООО “Даймонд Дистрикт” ОГРН 1227700460998 ИНН 9709084021'
]

_SIZE_RE = re.compile(r"^(\d{2,4})\s*[xх×]\s*(\d{2,4})$", re.I)


def parse_size(value, default=(1920, 630)):
    """Размер «1920x630» → (1920, 630). Некорректный — fallback."""
    match = _SIZE_RE.match(str(value or "").strip())
    if not match:
        return default
    width, height = int(match.group(1)), int(match.group(2))
    if width < 200 or height < 200 or width > 4096 or height > 4096:
        return default
    return (width, height)


def _gold(canvas, cfg, fixed=None):
    g = cfg.get("gold")
    if g and g != "auto":
        return tuple(int(v) for v in g)
    if fixed is not None:
        return fixed
    a = np.array(canvas.convert("RGB"))
    return tuple(int(v) for v in cf.sample_gold(a))


def _legal_font(size):
    f = ImageFont.truetype(F_ROBOTO, size)
    try:
        f.set_variation_by_axes([100.0, 100.0])
    except Exception:
        pass
    return f


def cover_resize(img, target):
    """Вписываем фон в нужный размер без растяжения (аналог object-fit: cover)."""
    tw, th = target
    w, h = img.size
    if (w, h) == target:
        return img
    scale = max(tw / w, th / h)
    nw, nh = int(round(w * scale)), int(round(h * scale))
    if (nw, nh) != (w, h):
        img = img.resize((nw, nh), Image.LANCZOS)
    left, top = (nw - tw) // 2, (nh - th) // 2
    return img.crop((left, top, left + tw, top + th))


def _fit_legal(line, size, max_width):
    """Подбирает кегль, чтобы строка влезла в ширину баннера."""
    px = max(8, int(size))
    f = _legal_font(px)
    while px > 8 and f.getbbox(line)[2] > max_width:
        px -= 1
        f = _legal_font(px)
    return f


def build_legal(canvas, cfg):
    """Юртекст внизу, по центру. Позиции можно сдвинуть через layout."""
    legal = cfg.get("legal") or LEGAL_DEFAULT
    w, h = canvas.size
    wide = w / h >= 1.3
    base_h = 630 if wide else 1000
    base_size = 24 if wide else 20

    L = cfg.get("layout") or {}
    size = L.get("legalSize") or max(10, round(base_size * h / base_h))
    max_width = int(w - max(24, w * 0.04))
    center_x = int(L.get("legalCenterX", w / 2))
    ly1, ly2 = L.get("legalY", [round(h * 0.90), round(h * 0.95)])

    shadow = not wide
    for idx, line in enumerate(legal[:2]):
        if not line:
            continue
        f = _fit_legal(line, size, max_width)
        layer = render_line(line, f, WHITE, 0.3)
        if shadow:
            layer = with_shadow(layer, blur=2, alpha=85, dy=1)
        put_center(canvas, layer, center_x, ly1 if idx == 0 else ly2)


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"ok": False, "error": "Нужен путь к JSON-конфигу"}))
        return
    with open(sys.argv[1], "r", encoding="utf-8") as fh:
        cfg = json.load(fh)

    target = parse_size(cfg.get("size"))
    canvas = Image.open(cfg["background"]).convert("RGBA")
    canvas = cover_resize(canvas, target)

    gold = _gold(canvas, cfg, fixed=GOLD_FIXED)
    build_legal(canvas, cfg)

    output = cfg["output"]
    out_dir = os.path.dirname(output)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    rgb = canvas.convert("RGB")
    rgb.save(output)
    webp = os.path.splitext(output)[0] + ".webp"
    rgb.save(webp, "WEBP", quality=92, method=6)
    print(json.dumps({
        "ok": True, "output": output, "webp": webp,
        "size": list(canvas.size), "gold": gold
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
