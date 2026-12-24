"""Builds the range cattle from one downloaded cow (see CREDITS.md).
  python3 tools/build_cattle.py source.glb [work dir]
Writes public/models/cattle.bin and public/textures/cattle.webp, cattle_mask.webp; prints what it measured. The format of
cattle.bin is described at the top of src/world/cattle_model.js, which reads it. Meters, +y up, she faces +z, +x her left.
Needs numpy, scipy, Pillow and the node modules of the game."""
import json
import os
import struct
import subprocess
import sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cattle_rig as rig
import cattle_coat
import cattle_move

ROOT = os.path.dirname(HERE)
KINDS = ['cow', 'calf', 'bull']
LODS = [10500, 3000, 500]
node = lambda *a: subprocess.run(['node', os.path.join(HERE, 'build_cattle.mjs'), *a], check=True, cwd=ROOT)


def switch(P, uv):
    """The source's tail ends bare: it gets a longer, full switch down to the hocks."""
    tail = (P[:, 2] < -.83) & (np.abs(P[:, 0]) < .12) & (P[:, 1] < 1.0)
    y = P[tail, 1]
    low = y.min()
    u = rig.smooth(.92, low, y)
    z = np.interp(y, [low, .7, .9, 1.0], [-.955, -.955, -.945, -.93])
    fat = 1 + 1.9 * np.sin(np.pi * np.clip(u * 1.05 - .05, 0, 1) ** 1.3).clip(0)
    lock = 1 + .35 * np.sin(np.arctan2(P[tail, 0], P[tail, 2] - z) * 7) * u
    Q = P[tail]
    Q[:, 0] *= fat * lock
    Q[:, 2] = z + (Q[:, 2] - z) * fat * lock
    Q[:, 1] = y - .17 * u ** 1.5
    P[tail] = Q


def main(src, work):
    d = os.path.join(work, 'open')
    node('open', src, d)
    parts = rig.place(rig.load(d))
    P, uv, I, _ = parts[0]
    # the eyes share one square of the color map, in a corner no chart uses
    on, _ = cattle_coat.charts(uv, I, np.ones((len(P), 1)), 256)
    S = np.cumsum(np.cumsum(np.pad(on.astype(int), ((1, 0), (1, 0))), 0), 1)
    k = 12  # 48 texels of 1024
    free = (S[k:, k:] - S[:-k, k:] - S[k:, :-k] + S[:-k, :-k]) == 0
    fy, fx = np.argwhere(free)[0]
    box = (int(fx) * 4 + 4, int(fy) * 4 + 4, 40)
    eyes = parts[1:]
    Pe = np.concatenate([p[0] for p in eyes])
    uve = np.concatenate([(np.clip(p[1], 0, 1) * box[2] + box[:2]) / 1024 for p in eyes])
    Ie, base = [], len(P)
    for p in eyes:
        Ie.append(p[2] + base)
        base += len(p[0])
    allP, alluv, allI = np.concatenate([P, Pe]), np.concatenate([uv, uve]), np.concatenate([I, *Ie])

    Pw, inv = rig.weld(P)
    order, w = rig.weigh(Pw, inv[I])
    order, w = order[inv], w[inv]
    switch(P, uv)  # after the weights, which go by where the bare tail is
    head = rig.IX['head']
    order = np.concatenate([order, np.tile([head, 0, 0, 0], (len(Pe), 1))])
    w = np.concatenate([w, np.tile([1.0, 0, 0, 0], (len(Pe), 1))])
    Wd = rig.shares(order, w)
    allP[:len(P)] = P
    N = rig.normals(allP, allI)

    eye_pic = os.path.join(d, 'tex1.img')
    color, mask, _ = cattle_coat.paint(P, uv, I, N[:len(P)], Wd[:len(P)], os.path.join(d, 'tex0.img'), box, eye_pic)
    tex = os.path.join(ROOT, 'public/textures')
    Image.fromarray(color).save(os.path.join(tex, 'cattle.webp'), quality=84, method=6)
    Image.fromarray(mask).resize((512, 512), Image.LANCZOS).save(os.path.join(tex, 'cattle_mask.webp'), quality=82, method=6)

    # thinned once, on the cow: the calf and the bull use the same triangles
    allP.astype(np.float32).tofile(os.path.join(d, 'thin.pos'))
    np.concatenate([alluv, N], 1).astype(np.float32).tofile(os.path.join(d, 'thin.att'))
    allI.astype(np.uint32).tofile(os.path.join(d, 'thin.idx'))
    node('thin', d, *map(str, LODS))
    lods = []
    for k in range(len(LODS)):
        idx = np.fromfile(os.path.join(d, f'lod{k}.idx'), np.uint32).astype(int)
        used, small = np.unique(idx, return_inverse=True)
        lods.append((used, small.reshape(-1, 3)))

    built = {kind: rig.build(kind, allP, allI, Wd, rig.JOINT) for kind in KINDS}
    blob, head_ = bytearray(), {'bones': rig.NAMES, 'parents': rig.PARENT, 'kinds': {}, 'lods': []}

    def put(a):
        while len(blob) % 4:
            blob.append(0)
        at = len(blob)
        blob.extend(np.ascontiguousarray(a).tobytes())
        return at

    for used, tri in lods:
        lod = {'vertices': len(used), 'triangles': len(tri), 'index': put(tri.astype(np.uint16)),
               'uv': put((np.clip(alluv[used], 0, 1) * 65535 + .5).astype(np.uint16)),
               'joints': put(order[used].astype(np.uint8)), 'weights': put((w[used] * 255 + .5).astype(np.uint8)), 'kinds': {}}
        for kind in KINDS:
            Q = built[kind][0]
            NQ = rig.normals(Q, allI)
            lod['kinds'][kind] = {'position': put(np.round(Q[used] * 8000).astype(np.int16)), 'normal': put(np.round(NQ[used] * 127).astype(np.int8))}
        head_['lods'].append(lod)

    for kind in KINDS:
        Q, J = built[kind]
        clips, frames, report = cattle_move.bake(kind, J, Q[lods[0][0]], order[lods[0][0]], w[lods[0][0]])
        q = np.round(frames[..., :4] * 32767).astype(np.int16)
        t = np.round(frames[..., 4:] * 8000).astype(np.int16)
        head_['kinds'][kind] = {'joints': np.round(J, 4).tolist(), 'clips': clips, 'frames': len(frames),
                                'poses': put(np.concatenate([q, t], -1)), **cattle_move.sizes(kind, Q)}
        for line in report:
            print(kind, line)
        np.save(os.path.join(work, f'{kind}_frames.npy'), frames)

    js = json.dumps(head_, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    out = os.path.join(ROOT, 'public/models/cattle.bin')
    open(out, 'wb').write(struct.pack('<I', len(js)) + js + bytes(blob))
    print('lods', [(l['vertices'], l['triangles']) for l in head_['lods']])
    for f in (out, os.path.join(tex, 'cattle.webp'), os.path.join(tex, 'cattle_mask.webp')):
        print(os.path.relpath(f, ROOT), os.path.getsize(f))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, 'tmp/cattle'))
