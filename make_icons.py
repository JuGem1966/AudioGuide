# -*- coding: utf-8 -*-
"""Erzeugt die PWA-Icons (SVG + PNG 192/512) ohne externe Abhaengigkeiten."""
import struct
import zlib
from pathlib import Path

OUT = Path(__file__).parent / "icons"
OUT.mkdir(exist_ok=True)

BG = (18, 53, 36)        # #123524
CIRCLE = (212, 162, 76)  # #d4a24c
TRI = (18, 53, 36)

SVG = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" fill="#123524"/>
  <circle cx="256" cy="256" r="150" fill="#d4a24c"/>
  <path d="M216 176 L216 336 L352 256 Z" fill="#123524"/>
</svg>
"""
(OUT / "icon.svg").write_text(SVG, encoding="utf-8")


def render(size):
    ss = 2  # Supersampling
    n = size * ss
    px = bytearray()
    cx = cy = n / 2
    r_circle = 0.586 * n / 2 * 2  # r=150/512 * n
    r_circle = 150 / 512 * n
    # Dreieck: Spitze rechts, via Halbebene-Tests (Punkt im Dreieck)
    tri = [(216 / 512 * n, 176 / 512 * n), (216 / 512 * n, 336 / 512 * n), (352 / 512 * n, 256 / 512 * n)]

    def in_tri(x, y):
        (x1, y1), (x2, y2), (x3, y3) = tri
        d = (y2 - y3) * (x1 - x3) + (x3 - x2) * (y1 - y3)
        a = ((y2 - y3) * (x - x3) + (x3 - x2) * (y - y3)) / d
        b = ((y3 - y1) * (x - x3) + (x1 - x3) * (y - y3)) / d
        c = 1 - a - b
        return a >= 0 and b >= 0 and c >= 0

    for j in range(n):
        row = bytearray()
        for i in range(n):
            dx, dy = i - cx, j - cy
            dist = (dx * dx + dy * dy) ** 0.5
            x, y = i + 0.5, j + 0.5
            if dist <= r_circle:
                color = TRI if in_tri(x, y) else CIRCLE
            else:
                color = BG
            row += bytes(color)
        px += b"\x00" + row  # Filterbyte 0

    # Downsampling
    img = memoryview(bytes(px))
    stride = 1 + n * 3
    out = bytearray()
    for j in range(size):
        out.append(0)
        base = (j * ss) * stride
        for i in range(size):
            acc = [0, 0, 0]
            for dj in range(ss):
                rowbase = base + dj * stride + 1 + (i * ss) * 3
                for di in range(ss):
                    off = rowbase + di * 3
                    acc[0] += img[off]
                    acc[1] += img[off + 1]
                    acc[2] += img[off + 2]
            out += bytes(v // (ss * ss) for v in acc)
    return bytes(out)


def write_png(path, size, raw):
    def chunk(tag, data):
        c = struct.pack(">I", len(data)) + tag + data
        return c + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    png = (b"\x89PNG\r\n\x1a\n"
           + chunk(b"IHDR", ihdr)
           + chunk(b"IDAT", zlib.compress(raw, 9))
           + chunk(b"IEND", b""))
    path.write_bytes(png)


for s in (192, 512):
    write_png(OUT / f"icon-{s}.png", s, render(s))
    print("icon-" + str(s) + ".png")
print("icon.svg")
