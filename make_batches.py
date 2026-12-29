# -*- coding: utf-8 -*-
"""Teilt points.json in Batch-Dateien fuer die parallele Texterstellung auf."""
import json
from pathlib import Path

BASE = Path(__file__).parent
points = json.loads((BASE / "data" / "points.json").read_text(encoding="utf-8"))
outdir = BASE / "texts" / "batches"
outdir.mkdir(parents=True, exist_ok=True)

long_pts = [p for p in points if p["textType"] == "long"]
short_pts = [p for p in points if p["textType"] == "short"]

LONG_BATCH_SIZE = 10
SHORT_BATCH_SIZE = 17

batches = []
for i in range(0, len(long_pts), LONG_BATCH_SIZE):
    batches.append(("long", long_pts[i:i + LONG_BATCH_SIZE]))
for i in range(0, len(short_pts), SHORT_BATCH_SIZE):
    batches.append(("short", short_pts[i:i + SHORT_BATCH_SIZE]))

index = []
for n, (kind, pts) in enumerate(batches, start=1):
    name = f"batch-{n:02d}"
    (outdir / f"{name}.json").write_text(
        json.dumps({"kind": kind, "places": pts}, ensure_ascii=False, indent=1),
        encoding="utf-8")
    index.append(name)

(BASE / "texts" / "batches" / "index.json").write_text(
    json.dumps(index, indent=1), encoding="utf-8")
print(f"{len(batches)} Batches: {len(long_pts)} lang, {len(short_pts)} kurz")
for n in index:
    print(" ", n)
