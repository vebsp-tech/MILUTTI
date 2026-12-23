"""Вырезает товар из исходного фото в RGBA — reference для режима «вписать».

Использует ту же вырезку, что и локальное наложение: белый фон и мягкая серая
тень удаляются, блики металла остаются. Дополнительно обрезается прозрачная
рамка, чтобы модель получила только само украшение.
"""
import json
import sys

from place_product import _cut_product


def main():
    with open(sys.argv[1], encoding="utf-8") as fh:
        cfg = json.load(fh)
    image = _cut_product(cfg["product"])
    image.save(cfg["output"])
    print(json.dumps({
        "ok": True,
        "output": cfg["output"],
        "size": list(image.size)
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
