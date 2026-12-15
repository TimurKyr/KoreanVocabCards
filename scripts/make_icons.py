#!/usr/bin/env python3
"""Рисует иконки приложения: карточка с «한» на тёмном фоне. Нужен Pillow."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
FONTS = [
    "/System/Library/Fonts/AppleSDGothicNeo.ttc",
    "/System/Library/Fonts/Supplemental/AppleGothic.ttf",
]


def font(size):
    for path in FONTS:
        try:
            return ImageFont.truetype(path, size, index=6 if path.endswith(".ttc") else 0)
        except (OSError, IndexError):
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    raise SystemExit("Не найден корейский шрифт")


def draw(size):
    s = 4  # рисуем крупнее и уменьшаем — так края гладкие
    S = size * s
    img = Image.new("RGB", (S, S), "#0f1115")
    d = ImageDraw.Draw(img)
    # задняя карточка
    d.rounded_rectangle([S * .30, S * .16, S * .84, S * .78], radius=S * .07, fill="#2a2f3b")
    # передняя карточка
    d.rounded_rectangle([S * .18, S * .24, S * .72, S * .86], radius=S * .07, fill="#7c9cff")
    f = font(int(S * .36))
    cx, cy = S * .45, S * .55
    d.text((cx, cy), "한", font=f, fill="#0f1115", anchor="mm")
    return img.resize((size, size), Image.LANCZOS)


def main():
    OUT.mkdir(exist_ok=True)
    for name, size in [("apple-touch-icon.png", 180), ("icon-192.png", 192), ("icon-512.png", 512)]:
        draw(size).save(OUT / name)
        print("icons/" + name)


if __name__ == "__main__":
    main()
