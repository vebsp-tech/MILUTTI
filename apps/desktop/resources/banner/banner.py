# -*- coding: utf-8 -*-
"""
Сборка баннера произвольного размера.

AI рисует фон вместе с надписями (поле «текст»), поэтому единственное, что
верстает код, — это юртекст. Он добавляется точно, без участия модели.

Вызов: python banner.py <config.json>
"""
import base64
import io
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
_FONTS = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts")
F_GOTHIC = os.path.join(_FONTS, "GOTHIC.TTF")
F_GOTHIC_BOLD = os.path.join(_FONTS, "GOTHICB.TTF")
F_BAHN = os.path.join(_FONTS, "bahnschrift.ttf")
F_BOOK = os.path.join(_FONTS, "BOOKOS.TTF")
F_BOOK_BOLD = os.path.join(_FONTS, "BOOKOSB.TTF")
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


def _font_choice(cfg):
    """Возвращает (шрифт заголовка, axes, обычный шрифт) по конфигу."""
    if str(cfg.get("font", "")).lower().startswith("bahn"):
        return F_BAHN, [700.0, 100.0], F_BAHN
    if str(cfg.get("font", "")).lower().startswith("book"):
        return F_BOOK_BOLD, None, F_BOOK
    return F_GOTHIC_BOLD, None, F_GOTHIC


def _legal_font(size, path=F_ROBOTO):
    f = ImageFont.truetype(path, size)
    try:
        f.set_variation_by_axes([400.0, 100.0])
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


def _fit_legal(line, size, max_width, font_path=F_ROBOTO):
    """Подбирает кегль, чтобы строка влезла в ширину баннера."""
    px = max(8, int(size))
    f = _legal_font(px, font_path)
    while px > 8 and f.getbbox(line)[2] > max_width:
        px -= 1
        f = _legal_font(px, font_path)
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
    font_path = str(cfg.get("legalFont") or F_ROBOTO)

    for idx, line in enumerate(legal[:2]):
        if not line:
            continue
        f = _fit_legal(line, size, max_width, font_path)
        layer = render_line(line, f, WHITE, 0.3)
        layer = with_shadow(layer, blur=2, alpha=150, dy=1)
        put_center(canvas, layer, center_x, ly1 if idx == 0 else ly2)


def _load_logo(value):
    """Логотип: data URL или путь к файлу."""
    if not value:
        return None
    if isinstance(value, str) and value.startswith("data:"):
        raw = base64.b64decode(value.split(",", 1)[1])
        return Image.open(io.BytesIO(raw)).convert("RGBA")
    return Image.open(value).convert("RGBA")


def _paste_shadow(canvas, layer, x, y, blur=3, alpha=100, dy=2):
    """with_shadow добавляет поля — компенсируем их при вставке."""
    put(canvas, with_shadow(layer, blur=blur, alpha=alpha, dy=dy),
        x - blur * 2, y - blur * 2)


def build_promo(canvas, cfg):
    """Надписи и логотип кодом — для режима, где модель их не рисует."""
    if not cfg.get("renderText"):
        return
    lines = [str(x) for x in (cfg.get("text") or []) if str(x).strip()]
    if not lines:
        return

    w, h = canvas.size
    wide = w / h >= 1.3
    L = cfg.get("layout") or {}
    f_head, axes_head, f_regular = _font_choice(cfg)
    tight = bool(L.get("tightTracking"))

    logo = _load_logo(cfg.get("logo"))
    if logo is not None:
        target_w = int(L.get("logoWidth", w * (0.22 if wide else 0.32)))
        if logo.width != target_w:
            ratio = target_w / logo.width
            logo = logo.resize((target_w, max(1, round(logo.height * ratio))),
                               Image.Resampling.LANCZOS)
        _paste_shadow(canvas, logo,
                      int(L.get("logoX", w / 2 - logo.width / 2)),
                      int(L.get("logoY", h * 0.05)))

    headline = lines[0]
    font, _, tracking = fit_font(
        f_head, headline, int(h * (0.075 if wide else 0.07)),
        int(w * 0.76), axes=axes_head
    )
    tracking = 0.0 if tight else min(tracking, h * 0.008)
    layer = render_line(headline, font, WHITE, tracking)
    _paste_shadow(canvas, layer,
                  int(L.get("headlineX", w / 2)) - layer.width / 2,
                  int(L.get("headlineY", h * 0.20)), blur=4, alpha=120, dy=2)

    promo = cfg.get("promo")
    if promo:
        groups = []
        for item in promo:
            code = str(item.get("code", "")).strip()
            labels = [str(x).strip() for x in (item.get("label") or []) if str(x).strip()]
            position = str(item.get("labelPosition", "under")).lower()
            offset = int(item.get("labelOffsetY", 0) or 0)
            if code:
                groups.append((code, labels, position, offset))
    else:
        groups = [(line, [], "under", 0) for line in lines[1:3]]

    promo_y = int(L.get("promoY", h * (0.66 if wide else 0.60)))
    xs = [w * 0.22, w * 0.78] if wide else [w * 0.27, w * 0.73]
    label_size = int(h * (0.035 if wide else 0.03))

    # Коды рендерим заранее: при sharedLabelSize все подписи одного размера —
    # равны одной строке «доп.»/«скидка» (половина высоты кода «25%»).
    blocks = []
    for idx, (code, labels, label_position, label_offset) in enumerate(groups[:2]):
        font, _, tracking = fit_font(
            f_regular, code, int(h * (0.078 if wide else 0.065)),
            int(w * 0.36)
        )
        tracking = 0.0 if tight else min(tracking, h * 0.006)
        blocks.append((idx, render_line(code, font, WHITE, tracking), labels, label_position, label_offset))

    shared = bool(L.get("sharedLabelSize"))
    if shared:
        ref = next((b for b in blocks if len(b[2][:2]) >= 2), None)
        ref_img = ref[1] if ref else max((b[1] for b in blocks), key=lambda x: x.height)
        shared_label_h = max(1, round(ref_img.height / 2))

    for idx, big, labels, label_position, label_offset in blocks:
        group_y = int(L.get(f"promoY{idx + 1}", promo_y))

        # Равные зазоры от кольца: левый блок у левого края, правый — у правого.
        if idx == 0 and "ringLeft" in L:
            cx = int(L["ringLeft"]) - int(L.get("promoGap", h * 0.02)) - big.width // 2
        elif idx == 1 and "ringRight" in L:
            cx = int(L["ringRight"]) + int(L.get("promoGap", h * 0.02)) + big.width // 2
        else:
            cx = int(L.get(f"promoX{idx + 1}", xs[idx]))
        cx += int(L.get(f"promoShift{idx + 1}", 0))
        _paste_shadow(canvas, big, cx - big.width / 2, group_y,
                      blur=3, alpha=175, dy=2)

        shown = labels[:2]
        if shared:
            line_h = shared_label_h
        else:
            line_h = max(1, round(big.height / len(shown))) if shown else label_size
        for j, label in enumerate(shown):
            f, _, tr = fit_font(f_regular, label, line_h, int(w * 0.30))
            tr = 0.0 if tight else min(tr, h * 0.004)
            small = render_line(label, f, WHITE, tr)
            if small.height != line_h:
                small = small.resize((small.width, line_h), Image.Resampling.LANCZOS)
            block_h = len(shown) * line_h
            if label_position == "right":
                lx = cx + big.width / 2 + int(h * 0.018)
                ly = group_y + j * line_h
            elif label_position == "left":
                lx = cx - big.width / 2 - int(h * 0.018) - small.width
                ly = group_y + max(0, (big.height - block_h) // 2) + j * line_h
            elif label_position == "above":
                lx = cx - small.width / 2
                ly = group_y - block_h - int(h * 0.008) + j * line_h
            else:
                lx = cx - small.width / 2
                ly = group_y + big.height + int(h * 0.008) + j * line_h
            _paste_shadow(canvas, small, lx, ly + label_offset,
                          blur=3, alpha=160, dy=2)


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
    build_promo(canvas, cfg)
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
