"""A boxer's neck: as thick as it is strong. The skin moves out from the middle of his neck by as much as it follows the neck, and the rings his collar slides over go with it.
Then smaller eyes under the same lids.

  node tools/dump_skin.mjs IN.glb P/skin.json && node tools/dump_parts.mjs IN.glb P/a
  python3 tools/neck_cuervo.py P NECK_IN.bin NECK_OUT.bin
  node tools/face_put.mjs IN.glb P/b OUT.glb
"""
import json
import sys
import numpy as np

P0, RING, RING_OUT = sys.argv[1:4]
WIDE, DEEP, EYES = 0.24, 0.20, 0.90
soft = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
S = json.load(open(P0 + '/skin.json'))
P = np.fromfile(P0 + '/a_coat.pos', '<f4').reshape(-1, 3).astype(float)
N = np.fromfile(P0 + '/a_coat.nor', '<f4').reshape(-1, 3).astype(float)
F = np.fromfile(P0 + '/a_coat.tri', '<u4').reshape(-1, 3)
E = np.fromfile(P0 + '/a_eye.pos', '<f4').reshape(-1, 3).astype(float)
old = P.copy()

neck = [S['names'].index(n) for n in ('neck1', 'neck2', 'neck3')]
on, how = np.array(S['on']), np.array(S['how'])
follows = (np.isin(on, neck) * how).sum(1)
rings = np.fromfile(RING, '<f4').reshape(-1, 48, 13).astype(float)
mid = rings[:, :, :3].mean(1)
mid[:, 0] = 0
fine = np.stack([np.interp(np.linspace(0, len(mid) - 1, 200), np.arange(len(mid)), mid[:, c]) for c in range(3)], 1)
way = np.gradient(fine, axis=0)
way /= np.linalg.norm(way, axis=1, keepdims=True)


def fuller(p, w):
    i = np.array([np.argmin(((fine - q) ** 2).sum(1)) for q in p])
    d = p - fine[i]
    d -= way[i] * (d * way[i]).sum(1, keepdims=True)
    k = soft(w, 0.05, 0.95)[:, None]
    return p + d * k * np.array([WIDE, DEEP, DEEP])


near = follows > 0.05
P[near] = fuller(P[near], follows[near])
flat = rings.reshape(-1, 13)
flat[:, :3] = fuller(flat[:, :3], flat[:, 4:7].sum(1))
flat.astype('<f4').tofile(RING_OUT)
r = flat.reshape(-1, 48, 13)[:, :, :3]
print('girth', np.linalg.norm(r - np.roll(r, 1, 1), axis=2).sum(1).round(3))

ball = E[E[:, 0] > 0]
c0 = (ball.min(0) + ball.max(0)) / 2
R = np.linalg.norm(ball - c0, axis=1).max()
for Q in (E, P):
    for side in (1, -1):
        d = Q - c0 * (side, 1, 1)
        Q -= d * ((1 - EYES) * (1 - soft(np.linalg.norm(d, axis=1) / R, 1.15, 2.4)))[:, None]


def normals(p):
    """Smooth normals; points that share a place share one."""
    key, back = np.unique(np.round(old, 5), axis=0, return_inverse=True)
    back = back.ravel()
    a, b, c = (p[F[:, i]] for i in range(3))
    f = np.cross(b - a, c - a)
    n = np.zeros((len(key), 3))
    for i in range(3):
        np.add.at(n, back[F[:, i]], f)
    n = n[back]
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


moved = np.linalg.norm(P - old, axis=1)
turn = np.where((moved > 1e-5)[:, None], N + normals(P) - normals(old), N)
turn /= np.linalg.norm(turn, axis=1, keepdims=True)
P.astype('<f4').tofile(P0 + '/b_coat.pos')
turn.astype('<f4').tofile(P0 + '/b_coat.nor')
E.astype('<f4').tofile(P0 + '/b_eye.pos')
print('moved', int((moved > 1e-4).sum()), 'most', round(moved.max() * 1000, 1), 'mm; eye radius', round(R, 4))
