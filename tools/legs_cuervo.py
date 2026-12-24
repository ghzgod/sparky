"""Gives the boxer his legs: a hock with a point to it, a thin shank and cannon, a knee, and a straight, lean forearm under the shoulder.

  node tools/dump_parts.mjs IN.glb P/a
  python3 tools/legs_cuervo.py P/a P/b
  node tools/face_put.mjs IN.glb P/b OUT.glb

Each leg is cut into level slices. What a slice measures now is stretched to what it ought to measure, in meters at his own size.
"""
import sys
import numpy as np

SRC, OUT = sys.argv[1], sys.argv[2]
soft = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

# height: back and front in meters (0 leaves that alone), then how far the outer and the inner side come in, in millimeters
HIND = [(.045, 0, 0, 0, 0), (.06, -.450, -.386, 3, 3), (.08, -.456, -.402, 6, 6), (.10, -.461, -.408, 7, 7), (.12, -.467, -.412, 7, 7), (.14, -.477, -.414, 6, 6), (.16, -.489, -.413, 3.5, 3.5), (.18, -.492, -.407, 3, 3),
        (.20, -.480, -.396, 4.5, 4), (.22, -.463, -.378, 6, 5), (.24, -.449, -.352, 6.5, 6), (.26, -.438, -.321, 6, 5), (.28, -.432, -.291, 5, 2.5), (.30, -.428, -.267, 4, 0), (.32, -.424, -.252, 3, 0), (.34, 0, -.224, 2, 0), (.38, 0, 0, 0, 0)]
FORE = [(.045, 0, 0, 0, 0), (.06, .143, .206, 4, 4), (.08, .140, .187, 3, 3), (.10, .133, .185, 3.5, 3.5), (.12, .126, .184, 6, 6), (.14, .121, .182, 6.5, 6.5), (.16, .115, .181, 6.5, 6.5), (.18, .109, .181, 7.5, 7.5),
        (.20, .100, .183, 8, 8), (.22, .091, .186, 8, 8), (.24, .081, .191, 7.5, 6), (.26, .070, .198, 7, 4), (.28, .052, .206, 6.2, 1.5), (.30, 0, .216, 5.4, 0), (.32, 0, .226, 4.6, 0), (.34, 0, .238, 3.8, 0), (.36, 0, .254, 3, 0), (.38, 0, .271, 2, 0), (.40, 0, .286, 1, 0), (.42, 0, 0, 0, 0)]


def reshape(P, side, table, mine):
    """Moves the points of one leg. mine: which points are looked at."""
    x = P[:, 0] * side
    ys = np.arange(.03, .46, .005)
    now = np.full((len(ys), 4), np.nan)
    for i, y in enumerate(ys):
        q = mine & (np.abs(P[:, 1] - y) < .009)
        if q.sum() > 8:
            now[i] = P[q, 2].min(), P[q, 2].max(), x[q].min(), x[q].max()
    ok = ~np.isnan(now[:, 0])
    now = np.stack([np.interp(ys, ys[ok], now[ok, c]) for c in range(4)], 1)
    k = np.array([.25, .5, .25])
    for _ in range(2):
        now = np.stack([np.convolve(np.pad(now[:, c], 1, 'edge'), k, 'valid') for c in range(4)], 1)
    T = np.array(table)
    want = now.copy()
    for c, col in ((0, 1), (1, 2)):
        d = np.array([(t[col] - np.interp(t[0], ys, now[:, c])) if t[col] else 0 for t in T])
        want[:, c] += smooth(ys, T[:, 0], d)
    outer, inner = (smooth(ys, T[:, 0], T[:, c] / 1000) for c in (3, 4))
    y = P[:, 1]
    b, f, xl, xr = (np.interp(y, ys, now[:, c]) for c in range(4))
    B, F, o, i = (np.interp(y, ys, c) for c in (want[:, 0], want[:, 1], outer, inner))
    u = np.clip((P[:, 2] - b) / (f - b), 0, 1)
    out = P.copy()
    across = soft(x, .035, .075)
    shift = (B - b) * (1 - u) + (F - f) * u  # both ends go where they belong, and what lies between goes along
    high = soft(y, .24, .33)  # up where the leg is part of the body only its outer side moves, and only near the edge that does
    shift = shift * (1 - high) + high * across * ((B - b) * soft(1 - u, .45, 1) + (F - f) * soft(u, .45, 1))
    edge = soft(P[:, 2], .015, .055) + soft(-P[:, 2], .165, .205)  # nothing moves where the belly begins
    out[:, 2] += np.where(mine, shift * edge, 0)
    v = np.clip((x - xl) / (xr - xl), 0, 1)
    out[:, 0] = np.where(mine, side * (x + edge * (i * (1 - v) - o * np.where(high > 0, soft(v, .2 * high, 1) * high + v * (1 - high), v))), P[:, 0])
    return out


def smooth(x, X, Y):
    """A curve through the points without corners."""
    m = np.gradient(Y, X)
    i = np.clip(np.searchsorted(X, x) - 1, 0, len(X) - 2)
    h = X[i + 1] - X[i]
    t = np.clip((x - X[i]) / h, 0, 1)
    return (2 * t**3 - 3 * t**2 + 1) * Y[i] + (t**3 - 2 * t**2 + t) * h * m[i] + (-2 * t**3 + 3 * t**2) * Y[i + 1] + (t**3 - t**2) * h * m[i + 1]


P = np.fromfile(SRC + '_coat.pos', '<f4').reshape(-1, 3).astype(float)
F = np.fromfile(SRC + '_coat.tri', '<u4').reshape(-1, 3)
N = np.fromfile(SRC + '_coat.nor', '<f4').reshape(-1, 3).astype(float)
old = P.copy()
for side in (1, -1):
    x = P[:, 0] * side
    P = reshape(P, side, HIND, (x > .028) & (P[:, 2] < -.158) & (P[:, 1] < .45))
    P = reshape(P, side, FORE, (x > .028) & (P[:, 2] > -.001) & (P[:, 1] < .45))


def normals(P):
    """Smooth normals; points that share a place share one."""
    key, back = np.unique(np.round(old, 5), axis=0, return_inverse=True)
    back = back.ravel()
    a, b, c = (P[F[:, i]] for i in range(3))
    f = np.cross(b - a, c - a)
    n = np.zeros((len(key), 3))
    for i in range(3):
        np.add.at(n, back[F[:, i]], f)
    n = n[back]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


moved = np.linalg.norm(P - old, axis=1)
A, B = normals(old), normals(P)
turn = np.where((moved > 1e-5)[:, None], N + (B - A), N)
turn /= np.linalg.norm(turn, axis=1, keepdims=True)
P.astype('<f4').tofile(OUT + '_coat.pos')
turn.astype('<f4').tofile(OUT + '_coat.nor')
print('moved', int((moved > 1e-4).sum()), 'most', round(moved.max() * 1000, 1), 'mm')
