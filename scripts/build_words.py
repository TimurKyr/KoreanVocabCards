#!/usr/bin/env python3
"""Собирает data/words.json из списков в data/raw/.

Запуск из корня проекта:  python3 scripts/build_words.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
OUT = ROOT / "data" / "words.json"

CATEGORIES = [
    {"id": "1gup", "name": "1급", "subtitle": "первый гып · TOPIK I"},
]

# Порядок тем = порядок на главном экране.
TOPICS = [
    {"id": "food", "name": "Еда", "emoji": "🍞"},
    {"id": "fruits", "name": "Фрукты", "emoji": "🍓"},
    {"id": "drinks", "name": "Напитки", "emoji": "🥛"},
    {"id": "numbers-native", "name": "Числа (корейские)", "emoji": "🔢"},
    {"id": "location", "name": "Где? Местоположение", "emoji": "📍"},
    {"id": "places", "name": "Места в городе", "emoji": "🏙️"},
    {"id": "verbs", "name": "Глаголы действия", "emoji": "🏃"},
]

# Готовые наборы для блока «⭐ Главное».
SETS = [
    {"id": "unit-3", "name": "3단원", "hint": "еда, числа, где"},
    {"id": "unit-4", "name": "4단원", "hint": "глаголы, места"},
]


def read_tsv(path):
    rows = []
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        rows.append(line.split("\t"))
    return rows


def main():
    topic_ids = {t["id"] for t in TOPICS}
    words, seen = [], {}

    for ko, ru, en, topic, unit in read_tsv(RAW / "photo-units.tsv"):
        if topic not in topic_ids:
            raise SystemExit(f"Неизвестная тема {topic!r} у слова {ko}")
        if ko in seen:
            seen[ko]["sets"].append(f"unit-{unit}")
            continue
        word = {
            "id": ko,
            "ko": ko,
            "ru": ru,
            "en": en,
            "category": "1gup",
            "topic": topic,
            "sets": [f"unit-{unit}"],
            "priority": 1,
        }
        seen[ko] = word
        words.append(word)

    for t in TOPICS:
        t["category"] = "1gup"
    for s in SETS:
        s["category"] = "1gup"

    data = {
        "version": 1,
        "categories": CATEGORIES,
        "topics": TOPICS,
        "sets": SETS,
        "words": words,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)}: {len(words)} слов, {len(TOPICS)} тем")


if __name__ == "__main__":
    main()
