#!/usr/bin/env python3
"""Извлекает список TOPIK I (1671 слово) из PDF в data/raw/topik-1671.tsv.

Нужен pdftotext (brew install poppler).
Запуск:  python3 scripts/extract_topik.py sources/TOPIK-I-1671.pdf
"""
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data" / "raw" / "topik-1671.tsv"

# номер, корейское слово (хангыль, пробелы, скобки, ~), 2+ пробела, английский
CELL = re.compile(r"(\d{1,4})\s+([가-힣][가-힣()~/?. ]*?)\s{2,}(.+?)(?=\s{3,}\d{1,4}\s+[가-힣]|\s*$)")


def main():
    pdf = sys.argv[1] if len(sys.argv) > 1 else str(ROOT / "sources" / "TOPIK-I-1671.pdf")
    text = subprocess.run(["pdftotext", "-layout", pdf, "-"], capture_output=True, text=True, check=True).stdout
    rows = {}
    for line in text.splitlines():
        for m in CELL.finditer(line):
            n = int(m.group(1))
            rows[n] = (m.group(2).strip(), re.sub(r"\s+", " ", m.group(3)).strip())
    missing = [n for n in range(1, 1672) if n not in rows]
    lines = ["# TOPIK I Vocabulary (Beginner), 1671 слово. Колонки: no\tko\ten"]
    lines += [f"{n}\t{ko}\t{en}" for n, (ko, en) in sorted(rows.items())]
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"{len(rows)} строк, пропущено: {missing[:30]}{'…' if len(missing) > 30 else ''}")


if __name__ == "__main__":
    main()
