"""Paints Mommy from her photos: a black cat with a white blaze, muzzle, bib, belly patch and paws, each with its own shape.
+x is her left. Every color is a function of the place on her resting body."""
import numpy as np

from cuervo_coat import blob, fbm, lin, mix, noise, ss

BLACK, RUST, WHITE = lin("131110"), lin("2A1B13"), lin("F2EEE8")
PINK, DUSK = lin("D08C86"), lin("6B5A58")
IN = np.interp

# down the middle of her, from under the chin, over the chest and along the belly: (y, z)
MID = np.array([(-0.415, 0.500), (-0.395, 0.470), (-0.385, 0.430), (-0.372, 0.380), (-0.345, 0.325), (-0.305, 0.275), (-0.255, 0.235), (-0.19, 0.205), (-0.10, 0.180), (0.0, 0.160), (0.10, 0.150), (0.20, 0.165), (0.28, 0.210), (0.32, 0.27)])


def down(p):
    """How far along that line a point is, and how far off it to the side of her body."""
    best, s = np.full(len(p), 9.0), np.zeros(len(p))
    at = 0.0
    for a, b in zip(MID[:-1], MID[1:]):
        d = b - a
        l = np.linalg.norm(d)
        t = np.clip(((p[:, 1:] - a) @ d) / l ** 2, 0, 1)
        far = np.linalg.norm(p[:, 1:] - a - t[:, None] * d, axis=1)
        s = np.where(far < best, at + t * l, s)
        best = np.minimum(best, far)
        at += l
    return s, best


def paint(p, n, eyes, hollow=None, hairs=None):
    x, y, z = p.T
    ax = np.abs(x)
    big, mid, fine = fbm(p, 9, 3, 1), fbm(p, 34, 3, 5), fbm(p, 240, 2, 9)
    hair = np.zeros(len(p)) if hairs is None else hairs - 0.5
    rag = 0.42 * mid + 0.30 * fine + 0.75 * hair  # how ragged an edge is, about -0.5 to 0.5
    s, off = down(p)
    s = s / 1.36  # measured on the photos, where she lies stretched out on her back
    c = np.repeat(BLACK[None], len(p), 0)
    c = mix(c, RUST, 0.30 * ss(0.3, -0.7, n[:, 2]) * ss(0.42, 0.25, z) * (y > -0.2) + 0.16 * np.maximum(big, 0))
    c *= (1 + 0.10 * mid + 0.12 * fine)[:, None]

    # --- the face: a white wedge that comes to a point between her eyes, spreads over the nose and takes in the whole muzzle
    face = ss(-0.335, -0.365, y) * ss(0.455, 0.475, z)
    left = IN(z, [0.528, 0.545, 0.560, 0.574, 0.584, 0.592, 0.604, 0.619, 0.634, 0.648, 0.656], [0.066, 0.060, 0.055, 0.046, 0.034, 0.026, 0.020, 0.0145, 0.0095, 0.0045, 0.0])
    right = IN(z, [0.528, 0.545, 0.560, 0.574, 0.584, 0.592, 0.604, 0.619, 0.634, 0.648, 0.656], [0.066, 0.062, 0.057, 0.050, 0.043, 0.030, 0.0165, 0.0115, 0.0080, 0.0045, 0.0])
    lean = IN(z, [0.60, 0.655], [0.0, 0.0025])
    d = np.where(x - lean > 0, left - (x - lean), right + (x - lean))
    white = ss(-0.0022, 0.0022, d + 0.0040 * rag) * face * ss(0.660, 0.654, z + 0.004 * rag) * ss(0.500, 0.520, z)
    # the chin, and a thin white line running back from it under each cheek
    chin = ss(-0.004, 0.004, IN(z, [0.482, 0.495, 0.512, 0.530], [0.014, 0.040, 0.056, 0.067]) - ax + 0.008 * rag) * ss(-0.350, -0.372, y) * ss(0.476, 0.488, z + 0.006 * rag) * ss(0.540, 0.530, z)
    white = np.maximum(white, chin)
    jaw = np.stack([ax, y, z], 1)
    for a, b, w in (((0.050, -0.375, 0.510), (0.096, -0.335, 0.522), 0.0060), ((0.096, -0.335, 0.522), (0.128, -0.285, 0.545), 0.0036)):
        a, b = np.array(a), np.array(b)
        t = np.clip(((jaw - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
        r = np.linalg.norm(jaw - a - t[:, None] * (b - a), axis=1)
        white = np.maximum(white, 0.92 * ss(1.35, 0.65, r / (w * (1 - 0.45 * t)) / 1.6 + 0.8 * rag))

    # --- the bib: a thread of white down the throat opens into a ragged star, one arm out to her right foreleg, one point low on her left
    S = [0.0, 0.030, 0.055, 0.075, 0.100, 0.125, 0.150, 0.180, 0.205, 0.235, 0.262, 0.285]
    L = [0.030, 0.012, 0.010, 0.026, 0.050, 0.064, 0.078, 0.096, 0.112, 0.050, 0.030, 0.0]
    R = [0.030, 0.012, 0.010, 0.030, 0.056, 0.080, 0.150, 0.130, 0.084, 0.062, 0.026, 0.0]
    d = np.where(x > 0, IN(s, S, L) - x, IN(s, S, R) + x)
    low = (n[:, 2] < 0.45) & (y < -0.05)
    star = ss(-0.010, 0.008, d + 0.024 * rag) * ss(0.292, 0.276, s + 0.02 * rag) * low * ss(0.075, 0.045, off) * (z > 0.13) * (z < 0.505)
    white = np.maximum(white, star)
    # a few white hairs down the middle of the belly
    strand = noise(np.c_[x * 420, s * 26, 0 * x], 1, 41) * 0.5 + 0.5
    thread = ss(0.70, 0.98, strand + 0.40 * hair) * ss(0.026, 0.004, np.abs(x + 0.004 + 0.006 * big)) * ss(0.285, 0.33, s) * ss(0.47, 0.42, s) * (n[:, 2] < -0.3)
    white = np.maximum(white, 0.42 * thread)
    # the big patch low on her belly: thin soft hair that frays out into the black all round, longest toward her chest
    P = [0.470, 0.492, 0.520, 0.560, 0.600, 0.635, 0.668]
    d = np.where(x > 0, IN(s, P, [0.012, 0.044, 0.066, 0.074, 0.070, 0.052, 0.008]) - x, IN(s, P, [0.030, 0.060, 0.074, 0.072, 0.064, 0.050, 0.014]) + x)
    fray = 0.030 * rag + 0.016 * big + 0.020 * (strand - 0.5)
    patch = ss(-0.020, 0.018, d + fray) * ss(0.462, 0.506, s + 0.040 * rag + 0.030 * (strand - 0.5)) * ss(0.680, 0.640, s + 0.030 * rag) * ss(0.25, -0.15, n[:, 2]) * ss(0.115, 0.135, z)
    white = np.maximum(white, patch)

    # --- paws: white mitts in front, her right hind white to the hock, her left hind only the toes
    fore, hind = (y < -0.05) & (z < 0.17), (y > 0.08) & (z < 0.2)
    edge = np.where(x > 0, 0.066, 0.070) + 0.018 * ss(0.3, 1, -n[:, 1]) * (x < 0) + 0.010 * ss(0.2, 0.9, np.where(x > 0, -n[:, 0], n[:, 0]))
    white = np.maximum(white, ss(0.006, -0.006, z - edge + 0.014 * rag) * fore)
    sock = np.where(x < 0, 0.096 + 0.016 * ss(-0.2, 0.8, n[:, 1]), 0.036 + 0.010 * ss(0, -1, n[:, 1]))
    front_only = np.where(x > 0, ss(0.292, 0.272, y + 0.01 * rag), 1.0)
    white = np.maximum(white, ss(0.006, -0.006, z - sock + 0.014 * rag) * hind * front_only)
    white = np.clip(white, 0, 1)
    snow = WHITE[None] * (1 + 0.05 * fine + 0.05 * mid)[:, None]
    c = mix(c, snow, white)
    c = mix(c, PINK, 0.13 * patch * ss(0.0, 0.5, mid + 0.3))  # skin shows through the thin hair there

    # --- bare skin: nose, lids, inside of the ears, pads
    nose = ss(1.12, 0.92, np.hypot(x / 0.0165, (z - 0.5865) / np.where(z > 0.5865, 0.0085, 0.0125))) * ss(-0.438, -0.444, y)
    c = mix(c, lin("BE8780"), nose)
    rim = np.zeros(len(p))
    for v in eyes.values():
        q = p - v["c"]
        r = np.linalg.norm(q, axis=1)
        a, b = q @ v["out"], q @ v["up"]
        rim = np.maximum(rim, ss(0.0325, 0.0285, r) * ((q @ v["g"]) > 0) * ss(1.35, 1.15, np.hypot(a / 0.0235, b / 0.0175)))
    c = mix(c, lin("0D0B0A"), 0.9 * rim)
    lip = np.zeros(len(p))
    if hollow is not None:
        lip = ss(35, 110, hollow) * ss(-0.385, -0.405, y) * ss(0.562, 0.554, z) * ss(0.515, 0.525, z)
        c = mix(c, lin("7A4744"), 0.75 * lip)
        nostril = ss(60, 160, hollow) * ss(-0.435, -0.442, y) * ss(0.575, 0.579, z) * ss(0.592, 0.586, z) * ss(0.018, 0.013, ax)
        c = mix(c, lin("3A1D1B"), nostril)
    # her ears are thin: dusky pink inside, with pale hairs along the inner edge
    from_root = ss(0.655, 0.685, z) * ss(0.045, 0.060, ax)
    bowl = from_root * ss(0.15, 0.55, -n[:, 1] + 0.35 * n[:, 0] * np.sign(x)) * ss(0.738, 0.722, z) * ss(-0.335, -0.322, y)
    c = mix(c, DUSK, 0.62 * bowl)
    c = mix(c, WHITE * 0.55, 0.40 * bowl * ss(0.10, 0.35, hair + 0.4 * mid) * ss(0.105, 0.075, ax))
    pads = ss(-0.80, -0.93, n[:, 2]) * ss(0.012, 0.004, z)
    c = mix(c, lin("C98A84"), 0.85 * pads)
    return np.clip(c, 0, 1), dict(bare=np.maximum(np.maximum(nose, rim), 0.9 * pads), nose=nose, rim=rim, white=white, ear=bowl, lip=lip)


def preview_eye(co, v):
    q = co - v["c"]
    r = np.linalg.norm(q, axis=1)
    a, b, f = q @ v["out"] / r, q @ v["up"] / r, q @ v["g"] / r
    ang = np.arccos(np.clip(f, -1, 1))
    iris = mix(np.repeat(lin("8E9A3E")[None], len(co), 0), lin("B89A45"), ss(0.75, 0.30, ang))
    iris = mix(iris, lin("20240F"), ss(0.86, 0.98, ang))
    slit = np.hypot(a / 0.085, b / 0.46) < 1
    return np.where((slit & (f > 0))[:, None], [0.003, 0.003, 0.003], iris)
