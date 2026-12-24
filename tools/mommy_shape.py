"""Reshapes the cat sculpt into Mommy: a very fat short-haired tuxedo. +x is her left, -y is forward. Her own units: a cat's body
drawn at a boxer's size, so 0.42 of these is a meter on the ground (see src/dog/pets.js).
Run: blender -b --factory-startup --python tools/mommy_shape.py"""
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).parent))
import cuervo_mesh as M
from cuervo_shape import bump, turn

ss = M.ss
EYE_R = 0.0270
EYES = {}
IN = np.interp


def make():
    d = np.load(ROOT / "tmp/pets/mommy/base_raw.npz")
    co, tri = d["co"].copy(), d["tri"]
    # the sculpt looks a little to one side: straighten it, then to size
    co[:, 0] -= IN(co[:, 1], [-49, -42, -36, -30, -20, -14, 0, 11], [-1.22, -1.0, -0.6, -0.4, -0.1, 0.4, 0.62, 0.95])
    co = (co + [0, 28, 10.76]) * 0.0213
    e = M.edges(tri)
    x, y, z = co.T
    ax = np.abs(x)

    # --- the head: level, broad in the cheeks, set close on the body
    head = ss(-0.270, -0.330, y + 0.35 * (0.60 - z)) * ss(0.50, 0.56, z)
    co = turn(co, np.array([0, -0.315, 0.60]), np.array([1.0, 0, 0]), 0.20 * head)
    x, y, z = co.T
    ax = np.abs(x)
    ear = ss(0.755, 0.785, z) * ss(0.035, 0.050, ax) * ss(-0.24, -0.26, -np.abs(y + 0.32) - 0.12)
    for s in (1, -1):
        root = np.array([0.078 * s, -0.312, 0.755])
        k = ear * (co[:, 0] * s > 0)
        co += (k * -0.20)[:, None] * (co - root)
        co = turn(co, root, np.array([0, 1.0, 0]), 0.20 * s * k)
        co[:, 0] += 0.010 * s * k
    x, y, z = co.T
    ax = np.abs(x)
    cheek = bump(np.c_[ax, y, z], (0.095, -0.315, 0.635), (0.07, 0.075, 0.075))
    co[:, 0] *= 1 + 0.30 * cheek + 0.10 * bump(np.c_[ax, y, z], (0.08, -0.32, 0.73), (0.06, 0.08, 0.05))
    co[:, 2] -= 0.022 * bump(np.c_[ax, y, z], (0.075, -0.335, 0.60), (0.06, 0.06, 0.05))

    # --- fat: a round barrel that hangs, wide hips and shoulders, thick short legs, no neck to speak of
    x, y, z = co.T
    trunk = ss(-0.345, -0.24, y - 0.15 * (z - 0.45)) * ss(0.37, 0.335, y)
    along = lambda v: IN(y, [-0.32, -0.22, -0.10, 0.04, 0.16, 0.27, 0.35], v)
    round_ = np.exp(-(((z - 0.40) / 0.20) ** 2)) * ss(0.215, 0.30, z)
    wide = along([0.18, 0.50, 0.84, 1.10, 1.14, 0.80, 0.30]) * trunk * round_
    co[:, 0] *= 1 + wide
    sag = along([0, 0.02, 0.085, 0.125, 0.125, 0.05, 0]) * ss(0.44, 0.27, z) * ss(0.218, 0.256, z) * ss(0.24, 0.13, np.abs(co[:, 0]))
    co[:, 2] -= sag
    co[:, 2] += 0.022 * along([0, 0.2, 0.6, 1, 1, 0.8, 0]) * ss(0.45, 0.58, z) * trunk
    n = M.normals(co, tri)
    bib = bump(co, (0, -0.31, 0.50), (0.17, 0.12, 0.10)) + 1.2 * bump(co, (0, -0.17, 0.62), (0.16, 0.11, 0.10))  # a full soft chest, throat and nape
    co += (0.034 * np.clip(bib, 0, 1) * ss(0.33, 0.37, co[:, 2]) * np.maximum(ss(0.63, 0.58, co[:, 2]), ss(-0.27, -0.22, co[:, 1])))[:, None] * n
    co[:, 0] *= 1 + 0.16 * ss(-0.20, -0.27, co[:, 1]) * np.exp(-((co[:, 2] - 0.48) / 0.10) ** 2)
    # legs
    body = co[:, 1] < 0.40
    for fy, lean in ((-0.225, 0.0), (0.27, 0.0)):
        for s in (1, -1):
            leg = ss(0.300, 0.235, co[:, 2]) * (np.abs(co[:, 1] - fy) < 0.12) * body * (co[:, 0] * s > 0) * np.maximum(ss(0.028, 0.045, co[:, 0] * s), ss(0.215, 0.18, co[:, 2]))
            on = leg > 0.5
            co[:, 0] += leg * (0.040 if fy < 0 else 0.066) * s
            for lo in np.arange(0.0, 0.30, 0.02):  # each slice swells about its own middle
                sl = np.exp(-((co[:, 2] - lo) / 0.02) ** 2) * leg
                if sl.sum() < 3:
                    continue
                mid = (co * sl[:, None]).sum(0) / sl.sum()
                grow = IN(lo, [0, 0.03, 0.08, 0.20, 0.28], [0.0, 0.03, 0.15, 0.26, 0.34])
                co[:, :2] += (0.56 * grow * sl)[:, None] * (co - mid)[:, :2]
    low, back = co[:, 2].copy(), ss(0.33, 0.42, co[:, 1])
    short = IN(low, [0, 0.24, 0.27, 0.30, 0.33, 0.36, 1], [0, 0.192, 0.217, 0.243, 0.271, 0.300, 0.94])
    co[:, 2] = short + (low - 0.06 - short) * back
    soft = ss(0.12, 0.17, co[:, 2]) * ss(0.52, 0.44, co[:, 2]) * ss(-0.40, -0.34, co[:, 1]) * ss(0.40, 0.36, co[:, 1])
    co = M.relax(co, e, soft * 0.9, 70, 0.5)
    under = ss(0.085, 0.115, co[:, 2]) * ss(0.34, 0.26, co[:, 2]) * ss(-0.17, -0.12, co[:, 1]) * ss(0.235, 0.18, co[:, 1]) * ss(0.17, 0.12, np.abs(co[:, 0]))
    co = M.relax(co, e, under, 120, 0.6)
    throat = ss(-0.27, -0.31, co[:, 1]) * ss(0.24, 0.34, co[:, 2]) * ss(0.525, 0.49, co[:, 2])
    co = M.relax(co, e, throat * 0.9, 60, 0.6, 0.35)
    nape = ss(0.60, 0.56, co[:, 2]) * ss(0.40, 0.44, co[:, 2]) * ss(-0.375, -0.34, co[:, 1]) * ss(-0.02, -0.08, co[:, 1])
    co = M.relax(co, e, nape * 0.8, 60, 0.5)
    # --- the tail: long, carried low, thicker at the root
    return finish(co, tri, e)


def finish(co, tri, e):
    """The face, in her own measures."""
    def front(x, z):
        near = np.hypot(co[:, 0] - x, co[:, 2] - z) < 0.004
        return co[near][np.argmin(co[near][:, 1])] if near.any() else np.array([x, -0.42, z])

    src, dst, reach = [], [], []

    def pull(x, z, d, r):
        for s in (1, -1) if x else (1,):
            p = front(x * s, z)
            src.append(p)
            dst.append(p + np.array([d[0] * s, d[1], d[2]]))
            reach.append(r)

    ax = np.abs(co[:, 0])
    fold = bump(np.c_[ax, co[:, 1:]], (0.046, -0.395, 0.517), (0.022, 0.05, 0.026))  # the sculpt's mouth turns down at the corners: hers does not
    co = M.relax(co, e, np.clip(2.2 * fold, 0, 1), 220, 0.6)
    pull(0.034, 0.560, (0.008, -0.006, -0.004), 0.030)  # full whisker pads
    pull(0, 0.505, (0, 0.006, 0.0), 0.030)  # and no pout
    pull(0, 0.585, (0, 0.0, 0.0), 0.016)
    co = M.warp(co, src, dst, np.array(reach))

    # --- eyes: the sculpt's lids are right, its eyeballs give way to round ones
    n, hol = M.normals(co, tri), M.hollow(co, tri)
    near = [[] for _ in range(len(co))]
    for a, b in e:
        near[a].append(b)
        near[b].append(a)
    for s in (1, -1):
        start = M.closest(co, front(0.047 * s, 0.6185))
        c0, seen, todo = co[start].copy(), {start}, [start]
        while todo:
            v = todo.pop()
            for u in near[v]:
                if u not in seen and np.linalg.norm((co[u] - c0) * [1, 0.5, 1.2]) < 0.0265 and (hol[u] < 62 or np.linalg.norm(co[u] - c0) < 0.010):
                    seen.add(u)
                    todo.append(u)
        on = np.array(sorted(seen))
        rim = co[sorted({u for v in on for u in near[v]} - seen)]
        g = np.array([0.40 * s, -1.0, 0.02])
        g /= np.linalg.norm(g)
        mid = rim.mean(0)
        t = max(t for t in np.arange(-0.01, 0.04, 0.0005) if True and np.linalg.norm(rim - (mid - g * t), axis=1).min() < EYE_R + 0.0008)
        c = mid - g * t
        print("BALL", s, "points", len(on), "rim", len(rim), "depth", round(float(t), 4), "center", c.round(4), "gap", (np.linalg.norm(rim - c, axis=1) - EYE_R).round(4)[::8])
        out = np.cross(g, [0, 0, 1.0])
        out = out if out[0] * s > 0 else -out
        out /= np.linalg.norm(out)
        up = np.cross(out, g)
        up = up if up[2] > 0 else -up
        EYES["L" if s > 0 else "R"] = dict(c=c, g=g, out=out, up=up)
        co[on] -= 0.012 * g
    return co, tri


if __name__ == "__main__":
    co, tri = make()
    print("SHAPE", len(co), len(tri), co.min(0).round(3), co.max(0).round(3))
    print("EYES", {k: v["c"].round(4).tolist() for k, v in EYES.items()})
    np.savez(ROOT / "tmp/pets/mommy/shape.npz", co=co, tri=tri)
    try:
        import mommy_coat as C
    except ImportError:
        sys.exit()
    from cuervo_eye import ball

    col, _ = C.paint(co, M.normals(co, tri), EYES, M.hollow(co, tri))
    cs, ts, ks, at = [co], [tri], [col], len(co)
    for v in EYES.values():
        bc, bt, bk = ball(v, EYE_R)
        bk = C.preview_eye(bc, v)
        cs.append(bc), ts.append(bt + at), ks.append(bk)
        at += len(bc)
    np.savez(ROOT / "tmp/pets/mommy/painted.npz", co=np.concatenate(cs), tri=np.concatenate(ts), col=np.concatenate(ks))
