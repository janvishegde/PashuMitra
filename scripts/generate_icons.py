#!/usr/bin/env python3
"""Generate PashuMitra PWA icons (pure Python, no third-party dependencies).

Draws a white cloven-hoof print on the brand green (#1b5e20).
Usage: ./pashumitra/bin/python scripts/generate_icons.py
Outputs into frontend/public/: icon-192.png, icon-512.png,
icon-maskable-512.png (content kept inside the 80% safe zone) and
apple-touch-icon.png (180x180).
"""

import math
import struct
import zlib
from pathlib import Path

BG = (0x1B, 0x5E, 0x20)
FG = (0xFF, 0xFF, 0xFF)
SS = 3  # supersampling per axis


def _inside_ellipse(x, y, cx, cy, rx, ry, angle_deg):
    a = math.radians(angle_deg)
    dx, dy = x - cx, y - cy
    u = dx * math.cos(a) + dy * math.sin(a)
    v = -dx * math.sin(a) + dy * math.cos(a)
    return (u / rx) ** 2 + (v / ry) ** 2 <= 1.0


def _coverage(px, py, size, scale):
    """Fraction (0..1) of the pixel covered by the hoof print."""
    hits = 0
    for sy in range(SS):
        for sx in range(SS):
            # normalised coords centred on 0, scaled so content fits the safe zone
            x = ((px + (sx + 0.5) / SS) / size - 0.5) / scale
            y = ((py + (sy + 0.5) / SS) / size - 0.5) / scale
            left = _inside_ellipse(x, y, -0.135, 0.02, 0.105, 0.30, 9)
            right = _inside_ellipse(x, y, 0.135, 0.02, 0.105, 0.30, -9)
            if left or right:
                hits += 1
    return hits / (SS * SS)


def _png_bytes(size, scale):
    rows = bytearray()
    for py in range(size):
        rows.append(0)  # filter type 0
        for px in range(size):
            c = _coverage(px, py, size, scale)
            rows.extend(int(BG[i] + (FG[i] - BG[i]) * c) for i in range(3))

    def chunk(tag, data):
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(bytes(rows), 9))
        + chunk(b"IEND", b"")
    )


def main():
    out = Path(__file__).resolve().parent.parent / "frontend" / "public"
    out.mkdir(parents=True, exist_ok=True)
    targets = {
        "icon-192.png": (192, 1.0),
        "icon-512.png": (512, 1.0),
        "icon-maskable-512.png": (512, 0.72),  # inside the 80% maskable safe zone
        "apple-touch-icon.png": (180, 1.0),
    }
    for name, (size, scale) in targets.items():
        (out / name).write_bytes(_png_bytes(size, scale))
        print(f"wrote {out / name}")


if __name__ == "__main__":
    main()
