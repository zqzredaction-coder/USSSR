"""Refresh the offline scripts and CSS in public.html with Python 3, no dependencies."""

import argparse
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HTML = ROOT / "public.html"
FIRE = ROOT / "hearth" / "fire"
SOURCES = ("fire.css", "book.js", "chronicle.js", "reports.js", "decisions.js",
           "journeys.js", "tales.js", "text.js", "russian.js", "encounters.js",
           "forks.js", "bargains.js", "scenes.js", "orders.js", "assembly.js",
           "council.js", "startup.js")
BLOCK = re.compile(r'<(style|script) data-fire="([a-z]+\.(?:css|js))">.*?</\1>', re.S)


def inline(match):
    tag, name = match.groups()
    source = (FIRE / name).read_text(encoding="utf-8")
    if f"</{tag}" in source.lower():
        raise ValueError(f"Unescaped closing tag in {name}")
    if tag == "style":
        source = source.replace("url(../", "url(hearth/")
    return f'<{tag} data-fire="{name}">\n{source.rstrip()}\n</{tag}>'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Fail if public.html needs refreshing")
    args = parser.parse_args()
    html = HTML.read_bytes().decode("utf-8")
    if tuple(name for _, name in BLOCK.findall(html)) != SOURCES:
        raise SystemExit("Missing, duplicated or reordered data-fire blocks in public.html")
    packed = BLOCK.sub(inline, html)
    if packed != html:
        if args.check:
            raise SystemExit("Run python3 tools/pack_fire.py to update public.html")
        HTML.write_bytes(packed.encode("utf-8"))


if __name__ == "__main__":
    main()
