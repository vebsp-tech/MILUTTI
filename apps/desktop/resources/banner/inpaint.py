"""Inpainting фона под товар.

prepare — делает композит (фон + товар) и маску: область вокруг товара
          прозрачная (её перерисует модель), сам товар остаётся сохранённым.
finish  — поверх результата модели вклеивает исходные пиксели товара.

Вызов:  inpaint.py prepare config.json
        inpaint.py finish  config.json
"""
import json
import math
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import banner as engine  # noqa: E402
from place_product import _cut_product  # noqa: E402


def _target(size):
    return engine.parse_size(size)


def _work_size(size):
    """Размер, который принимает модель редактирования (кратен 16)."""
    w, h = _target(size)
    round16 = lambda n: min(2048, max(64, math.ceil(n / 16) * 16))
    return (round16(w), round16(h))


def _placed(cfg, canvas_size):
    target = _target(cfg.get("size"))
    product = _cut_product(cfg["product"])
    coef = 0.52 if target[0] / target[1] < 1.3 else 0.68
    height = int(cfg.get("productHeight") or round(target[1] * coef))
    scale = height / product.height
    product = product.resize(
        (max(1, int(product.width * scale)), height), Image.Resampling.LANCZOS
    )
    cx = int(cfg.get("centerX", canvas_size[0] / 2))
    cy = int(cfg.get("centerY", canvas_size[1] / 2))
    return product, cx - product.width // 2, cy - product.height // 2, cx, cy


def prepare(cfg):
    work = _work_size(cfg.get("size"))
    bg = engine.cover_resize(Image.open(cfg["background"]).convert("RGBA"), work)
    product, px, py, cx, cy = _placed(cfg, work)

    # Композит: чистый фон + товар как есть — его видит модель.
    base = Image.new("RGBA", work, (0, 0, 0, 0))
    base.alpha_composite(bg)
    layer = Image.new("RGBA", work, (0, 0, 0, 0))
    layer.paste(product, (px, py))
    base = Image.alpha_composite(base, layer)
    base.convert("RGB").save(cfg["image"])

    # Маска: белое = оставить, чёрное = перерисовать. Зона вокруг кольца
    # отдаётся модели, а альфа товара возвращается в маску, чтобы кольцо
    # осталось нетронутым.
    zone = Image.new("L", work, 0)
    pad_x = max(40, int(180 * work[0] / 1920.0))
    pad_y = max(40, int(150 * work[1] / 630.0))
    ImageDraw.Draw(zone).ellipse(
        (
            cx - product.width // 2 - pad_x,
            cy - product.height // 2 - pad_y,
            cx + product.width // 2 + pad_x,
            cy + product.height // 2 + pad_y,
        ),
        fill=255,
    )
    zone = zone.filter(ImageFilter.GaussianBlur(14))
    arr = np.array(zone)
    mask = np.full(arr.shape, 255, np.uint8)
    mask[arr > 0] = 0
    mask_img = Image.fromarray(mask, "L")
    keep = (
        product.getchannel("A")
        .filter(ImageFilter.MaxFilter(9))
        .filter(ImageFilter.GaussianBlur(2))
    )
    mask_img.paste(keep, (px, py))
    mask_img.save(cfg["mask"])

    print(json.dumps({
        "ok": True, "image": cfg["image"], "mask": cfg["mask"],
        "size": list(work)
    }, ensure_ascii=False))


def finish(cfg):
    target = _target(cfg.get("size"))
    edited = Image.open(cfg["edited"]).convert("RGBA")
    if edited.size != target:
        edited = engine.cover_resize(edited, target)
    product, px, py, _, _ = _placed(cfg, target)

    restore = Image.new("RGBA", target, (0, 0, 0, 0))
    restore.paste(product, (px, py))
    final = Image.alpha_composite(edited, restore).convert("RGB")

    output = cfg["output"]
    out_dir = os.path.dirname(output)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)
    final.save(output)
    webp = os.path.splitext(output)[0] + ".webp"
    final.save(webp, "WEBP", quality=92, method=6)
    print(json.dumps({
        "ok": True, "output": output, "webp": webp, "size": list(final.size)
    }, ensure_ascii=False))


def main():
    mode = sys.argv[1]
    with open(sys.argv[2], "r", encoding="utf-8") as fh:
        cfg = json.load(fh)
    if mode == "prepare":
        prepare(cfg)
    elif mode == "finish":
        finish(cfg)
    else:
        raise ValueError("неизвестный режим: " + mode)


if __name__ == "__main__":
    main()
