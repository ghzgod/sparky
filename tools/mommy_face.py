"""Mommy's face against her photos: full round jowls, and corners of the mouth that lie level instead of turning down.
Run: node tools/dump_parts.mjs IN.glb P/a && python3 -I tools/mommy_face.py P/a P/b && node tools/face_put.mjs IN.glb P/b OUT.glb"""
import sys
from pathlib import Path

import numpy as np

src, dst = sys.argv[1:3]
bump = lambda ax, y, z, c, r: np.exp(-(((ax - c[0]) / r[0]) ** 2 + ((y - c[1]) / r[1]) ** 2 + ((z - c[2]) / r[2]) ** 2))
for f in Path(src).parent.glob(Path(src).name + "_*.pos"):
    kind = f.stem.split("_")[-1]
    if kind == "eye":
        continue
    p = np.fromfile(f, "<f4").reshape(-1, 3).astype(float)
    x, y, z = p.T.copy()
    ax = np.abs(x)
    s = np.sign(x)
    away = np.clip((np.hypot(np.hypot(ax - 0.047, y - 0.6185), z - 0.385) - 0.028) / 0.02, 0, 1)  # the lids stay on the eyes
    jowl = bump(ax, y, z, (0.105, 0.575, 0.325), (0.055, 0.048, 0.060)) * away
    pad = bump(ax, y, z, (0.036, 0.548, 0.425), (0.024, 0.020, 0.030)) * away
    corner = bump(ax, y, z, (0.044, 0.520, 0.400), (0.020, 0.016, 0.030))
    p[:, 0] += s * (0.015 * jowl + 0.003 * pad + 0.002 * corner)
    p[:, 1] += 0.0085 * corner - 0.004 * jowl
    p[:, 2] += 0.003 * pad
    p.astype("<f4").tofile(f"{dst}_{kind}.pos")
    print(kind, len(p), "moved at most %.1f mm" % (1000 * np.abs(p - np.c_[x, y, z]).max()))
