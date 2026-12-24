"""The cow's color map and its mask, painted in 3D over the cow so both sides match and nothing shows a seam.
Color map: a Hereford (red with a white head, crest, brisket, belly, socks and switch), hair grain taken from the source.
Mask: R red hair, G white hair (both can be recolored), B brindle stripes on hair, wet shine on bare skin."""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt
from cattle_rig import IX, smooth

SIZE = 1024
RED, WHITE = np.array([103, 46, 28]) / 255, np.array([216, 206, 188]) / 255


def noise(P, freq, seed):
    """Smooth value noise at 3D points, -1..1."""
    q = P * freq + seed * 17.31
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0
    for c in range(8):
        o = np.array([c & 1, (c >> 1) & 1, (c >> 2) & 1])
        k = i + o
        h = (k[:, 0] * 374761393 + k[:, 1] * 668265263 + k[:, 2] * 2147483647) & 0xffffffff
        h = ((h ^ (h >> 13)) * 1274126177) & 0xffffffff
        w = np.prod(np.where(o, f, 1 - f), axis=1)
        out = out + w * ((h >> 8) & 0xffff) / 32767.5
    return out - 1


def charts(uv, I, attrs, size=SIZE):
    """Draws the triangles flat in the color map and keeps what each texel is: returns (mask, values[size, size, k])."""
    U = uv * size - .5
    out = np.zeros((size, size, attrs.shape[1]), np.float32)
    on = np.zeros((size, size), bool)
    for tri in I:
        a, b, c = U[tri]
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9:
            continue
        x0, y0 = np.maximum(0, np.floor(np.minimum(np.minimum(a, b), c) - 1).astype(int))
        x1, y1 = np.minimum(size - 1, np.ceil(np.maximum(np.maximum(a, b), c) + 1).astype(int))
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        w1 = ((X - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (Y - a[1])) / d
        w2 = ((b[0] - a[0]) * (Y - a[1]) - (X - a[0]) * (b[1] - a[1])) / d
        w0 = 1 - w1 - w2
        inside = (w0 >= -.02) & (w1 >= -.02) & (w2 >= -.02)
        v = w0[inside, None] * attrs[tri[0]] + w1[inside, None] * attrs[tri[1]] + w2[inside, None] * attrs[tri[2]]
        out[Y[inside], X[inside]] = v
        on[Y[inside], X[inside]] = True
    return on, out


def paint(P, uv, I, N, Wd, source, eye_uv_box, eye_pic):
    """P, uv, N, Wd: the coat mesh (not the eyes). Returns (color, mask) pictures."""
    W = lambda *n: sum(Wd[:, IX[k]] for k in n)
    legs = sum(Wd[:, i] for n, i in IX.items() if n.split('_')[0] in ('forearm', 'cannonF', 'pasternF', 'gaskin', 'cannonH', 'pasternH'))
    attrs = np.concatenate([P, N, np.stack([W('head', 'jaw'), W('earL', 'earR'), W('tail1', 'tail2', 'tail3', 'tail4', 'tail5'), W('udder'), legs], 1)], 1).astype(np.float32)
    on, A = charts(uv, I, attrs)
    Q, n = A[on, :3].astype(float), A[on, 3:6]
    head, ear, tail, udder, leg = A[on, 6:].T
    x, y, z = Q.T
    src = np.asarray(Image.open(source).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS), np.float32) / 255
    s = src[on]
    lum = src @ [.299, .587, .114]
    # hair grain: the source's own light and dark against its neighborhood, kept apart for its pale and dark parts
    pale = lum > .42
    grain = np.ones_like(lum)
    for part in (pale & on, ~pale & on):
        m = part.astype(float)
        mean = gaussian_filter(lum * m, 7) / np.maximum(gaussian_filter(m, 7), 1e-4)
        grain[part] = (lum[part] + .02) / (mean[part] + .02)
    grain = np.clip(grain[on], .72, 1.3)

    # where the white is, with ragged edges
    rag = .045 * noise(Q, 9, 1) + .018 * noise(Q, 38, 2)
    e = lambda d: smooth(-.008, .008, d + rag * .8)
    H = np.array((0, 1.26, 1.13))
    face = e((z - 1.10) + (y - 1.2) * .12) * (head > .5) * (1 - smooth(.3, .6, ear))
    patch = 1 - smooth(.8, 1.1, np.linalg.norm((np.stack([np.abs(x), y, z], 1) - (.135, 1.235, 1.27)) / (.05, .04, .075), axis=1) + rag * 4)
    face *= 1 - .9 * patch * (x < 0)  # one red eye patch, so she has a face of her own
    crest = e(.075 - np.abs(x) - .06 * smooth(.9, .6, z)) * e(z - .70) * e(y - 1.27) * e(1.2 - z)
    brisket = e(z - .66) * e(.99 - y - .9 * np.maximum(0, .95 - z) - .5 * np.abs(x)) * (leg < .5)
    throat = e(z - .8) * e(1.14 - y - .55 * (z - .8) * -1) * e(-n[:, 1] - .1)
    belly = e(.66 - y - .9 * np.maximum(0, np.abs(x) - .2)) * e(z + .40) * e(.75 - z) * (leg < .6)
    socks = e(.36 + .07 * noise(Q * (1, 0, 1), 7, 3) - y)
    switch = e(.78 - y) * (tail > .5)
    white = np.clip(np.maximum.reduce([face, crest, brisket, throat, belly, socks, switch]), 0, 1)

    # fine hair: short streaks that run down her sides and back along the face
    fine = noise(Q * (1, .34, 1), 210, 4) * .09 + noise(Q * (1, .5, 1), 80, 5) * .07
    broad = noise(Q, 3.2, 6) * .10 + noise(Q, 11, 7) * .06
    red = RED * (1 + broad)[:, None]
    red *= (1 - .22 * smooth(1.2, 1.4, y) * smooth(.7, .3, z))[:, None]  # duller along the back
    red = red * (1 - .25 * smooth(.62, .3, y) * (1 - white))[:, None]
    wht = WHITE * (1 + broad * .35)[:, None]
    dirt = smooth(.30, .06, y) * .8 + smooth(.62, .5, y) * .3 * (1 - leg)
    wht = wht * (1 - np.clip(dirt + .25 * noise(Q, 6, 8), 0, 1)[:, None] * (1 - np.array([.66, .55, .40])))
    c = red * (1 - white[:, None]) + wht * white[:, None]
    c *= (grain ** .85 * (1 + fine))[:, None]
    # poll: a whorl of curly forelock
    curl = face * smooth(1.30, 1.36, y)
    c *= (1 + .14 * noise(Q, 70, 9) * curl)[:, None]

    # bare parts keep the source: muzzle, eyelids, horns, hooves, udder
    muzzle = smooth(1.445, 1.475, z + rag * .25) * (head > .5) * smooth(1.115, 1.085, y)
    horn = ((y > 1.385) & (z > .98) & (np.abs(x) > .11) & (ear < .5) & (s[:, 0] > s[:, 2] * 1.05)).astype(float)
    hoof = smooth(.078, .066, y) * (tail < .5)
    pink = smooth(.69, .64, y) * smooth(-.18, -.26, z) * smooth(-.66, -.58, z) * (np.abs(x) < .19) * (s[:, 0] > s[:, 1] * 1.12)
    rim = 1 - smooth(.75, 1, np.linalg.norm((np.stack([np.abs(x), y, z], 1) - (.125, 1.243, 1.29)) / (.045, .032, .045), axis=1))
    inner = np.clip(ear, 0, 1) * smooth(.15, .5, n[:, 2])
    nose = np.array([.52, .33, .31]) * (1 + .22 * noise(Q, 45, 12) + .12 * noise(Q, 130, 13))[:, None] * (s @ [.299, .587, .114] / .5)[:, None].clip(.25, 1.35)
    c = c * (1 - muzzle[:, None]) + (s * .35 + nose * .65) * muzzle[:, None]
    c = c * (1 - inner[:, None] * .65) + np.array([.40, .28, .24]) * grain[:, None] * inner[:, None] * .65
    c = c * (1 - rim[:, None] * .55) + s * np.array([.8, .6, .55]) * rim[:, None] * .55
    for m, k in ((horn, s * [1.04, 1.0, .92]), (hoof, s * [1.1, 1.02, .92] + .02), (pink, s * [.98, .9, .9])):
        c = c * (1 - m[:, None]) + k * m[:, None]
    bare = np.clip(muzzle + horn + hoof + pink + rim * .6 + inner * .6, 0, 1)
    hair = 1 - bare
    stripe = smooth(-.05, .3, noise(Q * (1.6, .45, 4.2) + noise(Q, 5, 11)[:, None] * .35, 4, 10))
    mask = np.stack([hair * (1 - white), hair * white, np.where(bare > .5, muzzle, stripe * hair)], 1)

    pics = []
    for values, k in ((c, 0), (mask, 1)):
        img = np.zeros((SIZE, SIZE, 3), np.float32)
        img[on] = values
        near = distance_transform_edt(~on, return_distances=False, return_indices=True)
        img = img[near[0], near[1]]  # bleed past the edges so seams do not show from far off
        pics.append((np.clip(img, 0, 1) * 255 + .5).astype(np.uint8))
    # the eyes, shrunk into a free corner: dark and glossy, only a little brown round the pupil
    x0, y0, w = eye_uv_box
    e = np.asarray(Image.open(eye_pic).convert('RGB').resize((w, w), Image.LANCZOS), np.float32) * [1.45, 1.12, .9] + 12
    pics[0][y0:y0 + w, x0:x0 + w] = e.clip(0, 255).astype(np.uint8)
    pics[1][y0:y0 + w, x0:x0 + w] = (0, 0, 255)
    return pics[0], pics[1], on
