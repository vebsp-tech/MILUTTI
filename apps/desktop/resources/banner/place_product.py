"""Накладывает исходное фото товара на чистый фон без перерисовки товара.

Фон рисует модель (без предметов), товар берётся из JPG пользователя как есть:
вырезается только белый вокруг, пиксели самого изделия не меняются.

«Вживление» делается только в слоях вокруг товара: лёгкое вдавливание ткани,
падающая и контактная тени, мягкий ореол по контуру и отражение. Сам товар
накладывается последним и остаётся пиксель-в-пиксель.
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image, ImageChops, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import banner as engine  # noqa: E402  — общие cover_resize и т.д.


def _cut_product(path):
    prod = np.array(Image.open(path).convert("RGB"))
    h, w = prod.shape[:2]
    mx = prod.max(axis=2)
    mn = prod.min(axis=2)

    def drop(mask, large_too):
        """Удалить светлые зоны, связанные с краем; при large_too — и крупные дырки."""
        count, labels, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
        out = np.zeros((h, w), np.uint8)
        for i in range(1, count):
            x, y, cw, ch, area = stats[i]
            touches_border = x == 0 or y == 0 or x + cw == w or y + ch == h
            if touches_border or (large_too and area > 8000):
                out[labels == i] = 255
        return out

    # Почти белый фон удаляем вместе с крупными замкнутыми зонами (дырка в кольце).
    near_white = (mn >= 245).astype(np.uint8)
    # Мягкая серая тень на белом фото тоже фон, но блики металла трогать нельзя:
    # они низконасыщенные, но не связаны с краем снимка.
    soft_shadow = ((mn >= 205) & ((mx - mn) <= 18)).astype(np.uint8)
    background = cv2.bitwise_or(drop(near_white, True), drop(soft_shadow, False))
    alpha = 255 - cv2.GaussianBlur(background, (5, 5), 1.0)
    rgba = np.dstack([prod, alpha])
    ys, xs = np.where(alpha > 8)
    if not len(xs):
        raise ValueError("Не удалось выделить товар на фото")
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    return Image.fromarray(rgba[y0:y1 + 1, x0:x1 + 1], "RGBA")


def _mask_at(size, alpha, xy, grow=0, blur=0, opacity=1.0):
    """Маска нужного размера с копией альфы товара в заданной точке."""
    mask = Image.new("L", size, 0)
    mask.paste(alpha, xy)
    if grow:
        k = grow if grow % 2 else grow + 1
        mask = mask.filter(ImageFilter.MaxFilter(k))
    if blur:
        mask = mask.filter(ImageFilter.GaussianBlur(blur))
    if opacity != 1.0:
        mask = mask.point(lambda v: int(v * opacity))
    return mask


def _tint(canvas, mask, color):
    """Залить область маски цветом и мягко наложить на фон."""
    layer = Image.new("RGBA", canvas.size, color + (0,))
    layer.paste(color + (255,), (0, 0), mask)
    return Image.alpha_composite(canvas, layer)


def main():
    with open(sys.argv[1], "r", encoding="utf-8") as fh:
        cfg = json.load(fh)

    target = engine.parse_size(cfg.get("size"))
    canvas = engine.cover_resize(Image.open(cfg["background"]).convert("RGBA"), target)
    product = _cut_product(cfg["product"])

    coef = 0.52 if target[0] / target[1] < 1.3 else 0.68
    height = int(cfg.get("productHeight") or round(target[1] * coef))
    scale = height / product.height
    product = product.resize(
        (max(1, int(product.width * scale)), height), Image.Resampling.LANCZOS
    )

    cx = int(cfg.get("centerX", target[0] / 2))
    cy = int(cfg.get("centerY", target[1] / 2))
    px, py = cx - product.width // 2, cy - product.height // 2
    alpha = product.getchannel("A")

    # 1. Вдавливание ткани: широкая мягкая тень под товаром — фон как бы
    #    «провисает» под тяжестью кольца. 0 — выключить.
    press = float(cfg.get("fabricPress", 0.12))
    if press > 0:
        canvas = _tint(canvas, _mask_at(canvas.size, alpha, (px, py), grow=21, blur=26, opacity=press), (0, 0, 0))

    # 2. Падающая тень: смещена вниз-вправо, размыта сильнее.
    cast = float(cfg.get("castShadow", 0.45))
    if cast > 0:
        canvas = _tint(canvas, _mask_at(canvas.size, alpha, (px + 12, py + 18), blur=18, opacity=cast), (0, 0, 0))

    # 3. Контактная тень: плотная, почти у самого контура — «прижимает» к ткани.
    contact = float(cfg.get("contactShadow", 0.55))
    if contact > 0:
        canvas = _tint(canvas, _mask_at(canvas.size, alpha, (px + 4, py + 8), grow=3, blur=6, opacity=contact), (0, 0, 0))

    # 4. Ореол по контуру: тонкий светлый ободок сверху-слева — мягкий блик.
    rim = float(cfg.get("rimLight", 0.14))
    if rim > 0:
        outer = _mask_at(canvas.size, alpha, (px - 2, py - 3), grow=5, blur=5, opacity=rim)
        inner = _mask_at(canvas.size, alpha, (px - 2, py - 3), blur=3, opacity=0.08)
        canvas = _tint(canvas, ImageChops.subtract(outer, inner), (255, 255, 255))

    # 5. Отражение: перевёрнутая размытая копия под товаром с затуханием вниз.
    reflection = float(cfg.get("reflection", 0.22))
    if reflection > 0:
        refl = product.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        refl = refl.filter(ImageFilter.GaussianBlur(8))
        rw, rh = refl.size
        ramp2d = np.repeat(
            (np.linspace(1.0, 0.0, rh, dtype=np.float32) ** 1.6)[:, None], rw, axis=1
        )
        ramp_img = Image.fromarray(np.uint8(np.clip(ramp2d * 255, 0, 255)), "L")
        ra = ImageChops.multiply(refl.getchannel("A"), ramp_img)
        refl.putalpha(ra.point(lambda v: int(v * reflection)))
        rlayer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
        rlayer.paste(refl, (px, py + product.height + 6))
        canvas = Image.alpha_composite(canvas, rlayer)

    # 6. Сам товар — последним слоем, без изменений пикселей изделия.
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    layer.paste(product, (px, py))
    canvas = Image.alpha_composite(canvas, layer)

    output = cfg["output"]
    out_dir = os.path.dirname(output)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    rgb = canvas.convert("RGB")
    rgb.save(output)
    webp = os.path.splitext(output)[0] + ".webp"
    rgb.save(webp, "WEBP", quality=92, method=6)
    print(json.dumps({
        "ok": True, "output": output, "webp": webp, "size": list(rgb.size)
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
