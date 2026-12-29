# -*- coding: utf-8 -*-
"""Mergt alle Ergebnis-Batches zu data/texts.json und prueft Vollstaendigkeit."""
import json
import sys
from pathlib import Path

BASE = Path(__file__).parent
points = json.loads((BASE / "data" / "points.json").read_text(encoding="utf-8"))
batches = sorted((BASE / "texts" / "results").glob("batch-*.json"))

texts = {}
problems = []
for b in batches:
    try:
        data = json.loads(b.read_text(encoding="utf-8"))
    except Exception as e:
        problems.append(f"{b.name}: ungueltiges JSON ({e})")
        continue
    for entry in data:
        if "id" not in entry or "text" not in entry:
            problems.append(f"{b.name}: Eintrag ohne id/text")
            continue
        if entry["id"] in texts:
            problems.append(f"{b.name}: doppelte ID {entry['id']}")
        texts[entry["id"]] = entry["text"].strip()

expected = {p["id"] for p in points}
have = set(texts)
missing = expected - have
extra = have - expected
if missing:
    problems.append("Fehlende IDs: " + ", ".join(sorted(missing)))
if extra:
    problems.append("Unerwartete IDs: " + ", ".join(sorted(extra)))

word_counts = [len(t.split()) for t in texts.values()]
for p in points:
    t = texts.get(p["id"], "")
    if p["textType"] == "long" and t:
        n = len(t.split())
        if n < 200 or n > 450:
            problems.append(f"Wortzahl {n} bei {p['id']} (long)")

if problems:
    print("PROBLEME:")
    for x in problems:
        print(" -", x)
    if missing or any("ungueltiges" in x for x in problems):
        sys.exit(1)

out = BASE / "data" / "texts.json"
merged = {p["id"]: texts[p["id"]] for p in points}
out.write_text(json.dumps(merged, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"{len(merged)} Texte nach {out} gemergt.")
long_n = sum(1 for p in points if p["textType"] == "long")
print(f"Lang: {long_n}, Kurz: {len(points) - long_n}")
