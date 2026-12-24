"""The mole on his right cheek, behind the corner of his mouth.

  node tools/dump_parts.mjs CUERVO.glb P/a
  python3 tools/cheek_cuervo.py P/a IN.webp OUT.webp OUT_half.webp
"""
import sys
import numpy as np
from PIL import Image

SRC, IN, OUT, HALF = sys.argv[1:5]
P = np.fromfile(SRC + '_coat.pos', '<f4').reshape(-1, 3).astype(float)
U = np.fromfile(SRC + '_coat.uv', '<f4').reshape(-1, 2).astype(float)
F = np.fromfile(SRC + '_coat.tri', '<u4').reshape(-1, 3)
im = np.asarray(Image.open(IN).convert('RGB')).astype(float) / 255
S = im.shape[0]
soft = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
lin = lambda h: np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)]) / 255


def mark(y, z, reach, paint):
    side = (P[:, 0] < -0.04) & (np.hypot(P[:, 1] - y, P[:, 2] - z) < 0.02)
    c = P[side][np.argmin(np.hypot(P[side, 1] - y, P[side, 2] - z))]
    n = 0
    for t in F[(np.linalg.norm(P[F] - c, axis=2).min(1) < reach + 0.012)]:
        q = U[t] * S
        x0, y0 = np.floor(q.min(0)).astype(int) - 1
        x1, y1 = np.ceil(q.max(0)).astype(int) + 1
        X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
        a, b, d = q
        D = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])
        if abs(D) < 1e-9 or min(x0, y0) < 0 or max(x1, y1) > S:
            continue
        b1 = ((X + .5 - a[0]) * (d[1] - a[1]) - (Y + .5 - a[1]) * (d[0] - a[0])) / D
        b2 = ((b[0] - a[0]) * (Y + .5 - a[1]) - (b[1] - a[1]) * (X + .5 - a[0])) / D
        ok = (b1 >= 0) & (b2 >= 0) & (b1 + b2 < 1)
        if not ok.any():
            continue
        w = P[t[0]] * (1 - b1 - b2)[ok][:, None] + P[t[1]] * b1[ok][:, None] + P[t[2]] * b2[ok][:, None]
        im[Y[ok], X[ok]] = paint(im[Y[ok], X[ok]], np.linalg.norm(w - c, axis=1), w - c)
        n += int((np.linalg.norm(w - c, axis=1) < reach).sum())
    print('at', c.round(3), 'pixels', n)


def mole(old, r, d):
    return old + (lin('2A1A19') - old) * (0.93 * soft(r, 0.0062, 0.0034))[:, None]


mark(0.738, 0.390, 0.0062, mole)
new = Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype('uint8'))
new.save(OUT, quality=90, method=6)
new.resize((S // 2, S // 2), Image.LANCZOS).save(HALF, quality=88, method=6)
