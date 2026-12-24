"""Smaller eyes for the little one: the ball, its lids and the skin round them drawn in toward the middle of each eye.

  node tools/dump_parts.mjs IN.glb P/a
  python3 tools/eyes_boozy.py P/a P/b [how much of their size is left]
  node tools/face_put.mjs IN.glb P/b OUT.glb
"""
import sys
import numpy as np

SRC, OUT, left = sys.argv[1], sys.argv[2], float(sys.argv[3]) if len(sys.argv) > 3 else 0.86
eye = np.fromfile(SRC + '_eye.pos', '<f4').reshape(-1, 3).astype(float)
L = eye[eye[:, 0] > 0]
mid = (L.min(0) + L.max(0)) / 2
R = np.linalg.norm(L - mid, axis=1).max()
print('eye', mid.round(4), 'radius', round(R, 4))
for part in ('eye', 'coat'):
    P = np.fromfile(f'{SRC}_{part}.pos', '<f4').reshape(-1, 3).astype(float)
    for side in (1, -1):
        c = mid * (side, 1, 1)
        d = P - c
        far = np.linalg.norm(d, axis=1) / R
        t = np.clip((far - 1.15) / 1.6, 0, 1)
        P -= d * ((1 - left) * (1 - t * t * (3 - 2 * t)))[:, None]
    P.astype('<f4').tofile(f'{OUT}_{part}.pos')
