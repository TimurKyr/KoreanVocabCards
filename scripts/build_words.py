#!/usr/bin/env python3
"""Собирает data/words.json из списков в data/raw/.

Источники (по приоритету):
  1. photo-units.tsv  — слова с фото 3단원 / 4단원         (ko, ru, en, topic, unit)
  2. 1a-glossary.tsv  — глоссарий учебника 서울대 한국어+ 1A (ko, ru, en, topic)
  3. topik-1671.tsv   — TOPIK I, 1671 слово               (no, ko, en)
     + topik-ru-*.tsv — перевод TOPIK по номеру            (no, ru, topic)

Слово, которое есть в нескольких источниках, остаётся одно: перевод и тема берутся
из самого приоритетного источника, наборы (sets) объединяются.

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
    {"id": "food", "name": "Еда и блюда", "emoji": "🍚"},
    {"id": "fruits", "name": "Фрукты и овощи", "emoji": "🍓"},
    {"id": "drinks", "name": "Напитки", "emoji": "🥛"},
    {"id": "numbers-native", "name": "Числа (корейские)", "emoji": "🔢"},
    {"id": "numbers-sino", "name": "Числа (китайские) и счёт", "emoji": "💯"},
    {"id": "time", "name": "Время и календарь", "emoji": "📅"},
    {"id": "weather", "name": "Погода и природа", "emoji": "⛅"},
    {"id": "location", "name": "Где? Местоположение", "emoji": "📍"},
    {"id": "places", "name": "Места в городе", "emoji": "🏙️"},
    {"id": "transport", "name": "Транспорт и дорога", "emoji": "🚌"},
    {"id": "home", "name": "Дом и вещи", "emoji": "🏠"},
    {"id": "shopping", "name": "Покупки, деньги, одежда", "emoji": "🛍️"},
    {"id": "study", "name": "Учёба и язык", "emoji": "📚"},
    {"id": "people", "name": "Люди и профессии", "emoji": "🧑‍💼"},
    {"id": "family", "name": "Семья", "emoji": "👨‍👩‍👧"},
    {"id": "body", "name": "Тело и здоровье", "emoji": "🩺"},
    {"id": "hobby", "name": "Хобби, спорт, отдых", "emoji": "⚽"},
    {"id": "countries", "name": "Страны, города, языки", "emoji": "🌏"},
    {"id": "colors", "name": "Цвета", "emoji": "🎨"},
    {"id": "pronouns", "name": "Местоимения и вопросы", "emoji": "❓"},
    {"id": "phrases", "name": "Фразы и выражения", "emoji": "💬"},
    {"id": "verbs", "name": "Глаголы", "emoji": "🏃"},
    {"id": "adjectives", "name": "Прилагательные", "emoji": "✨"},
    {"id": "adverbs", "name": "Наречия и связки", "emoji": "🔗"},
    {"id": "misc", "name": "Общие понятия", "emoji": "🧩"},
]

# Готовые наборы. main=True — показываются в блоке «⭐ Главное».
SETS = [
    {"id": "unit-3", "name": "3단원", "hint": "еда, числа, где", "main": True},
    {"id": "unit-4", "name": "4단원", "hint": "глаголы, места", "main": True},
    {"id": "1a", "name": "Учебник 1A", "hint": "어휘 색인 · 서울대 한국어+", "main": False},
    {"id": "topik", "name": "TOPIK I", "hint": "1671 слово", "main": False},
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
    words, by_ko = [], {}
    problems = []

    def add(ko, ru, en, topic, set_id, priority, origin):
        if topic not in topic_ids:
            problems.append(f"{origin}: неизвестная тема {topic!r} у слова {ko}")
        w = by_ko.get(ko)
        if w:
            if set_id not in w["sets"]:
                w["sets"].append(set_id)
            return
        w = {
            "id": ko,
            "ko": ko,
            "ru": ru,
            "en": en,
            "category": "1gup",
            "topic": topic,
            "sets": [set_id],
            "priority": priority,
        }
        by_ko[ko] = w
        words.append(w)

    # 1. Фото
    for ko, ru, en, topic, unit in read_tsv(RAW / "photo-units.tsv"):
        add(ko, ru, en, topic, f"unit-{unit}", 1, "photo")

    # 2. Учебник 1A
    for ko, ru, en, topic in read_tsv(RAW / "1a-glossary.tsv"):
        add(ko, ru, en, topic, "1a", 2, "1A")

    # 3. TOPIK I
    tr = {}
    for path in sorted(RAW.glob("topik-ru-*.tsv")):
        for no, ru, topic in read_tsv(path):
            if no in tr:
                problems.append(f"{path.name}: номер {no} переведён дважды")
            tr[no] = (ru, topic)
    used = set()
    for no, ko, en in read_tsv(RAW / "topik-1671.tsv"):
        if ko in by_ko:
            add(ko, None, en, by_ko[ko]["topic"], "topik", 3, "TOPIK")
            continue
        if no not in tr:
            problems.append(f"TOPIK {no} {ko}: нет перевода")
            continue
        used.add(no)
        ru, topic = tr[no]
        add(ko, ru, en, topic, "topik", 3, f"TOPIK {no}")
    for no in sorted(set(tr) - used, key=int):
        problems.append(f"TOPIK {no}: перевод есть, но слово уже взято из учебника (лишняя строка)")

    for t in TOPICS:
        t["category"] = "1gup"
    for s in SETS:
        s["category"] = "1gup"

    data = {
        "version": 2,
        "categories": CATEGORIES,
        "topics": TOPICS,
        "sets": SETS,
        "words": words,
    }
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

    for p in problems:
        print("⚠️ ", p)
    by_topic = {}
    for w in words:
        by_topic[w["topic"]] = by_topic.get(w["topic"], 0) + 1
    print(f"{OUT.relative_to(ROOT)}: {len(words)} слов, {len(TOPICS)} тем")
    for t in TOPICS:
        print(f"  {t['emoji']} {t['name']}: {by_topic.get(t['id'], 0)}")
    for s in SETS:
        print(f"  [{s['name']}] {sum(1 for w in words if s['id'] in w['sets'])}")


if __name__ == "__main__":
    main()
