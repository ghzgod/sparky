"""The cow's mesh, skeleton, skin weights and the three builds (cow, calf, bull). Meters, +y up, +z the way she faces,
+x her left, hooves on y 0. Imported by tools/build_cattle.py."""
import json
import numpy as np
from scipy.sparse import coo_matrix, diags

LEGS = ['lh', 'lf', 'rh', 'rf']  # the walk's own order of footfalls
SIDE = {'lh': 1, 'lf': 1, 'rh': -1, 'rf': -1}
# left side joints; the right one mirrors them
FORE = [(.20, 1.22, .55), (.23, .86, .72), (.21, .66, .56), (.18, .38, .665), (.175, .145, .69), (.17, .07, .73)]  # blade top, shoulder, elbow, knee, fetlock, coronet
HIND = [(.19, 1.14, -.56), (.23, .80, -.42), (.17, .54, -.74), (.17, .14, -.79), (.17, .07, -.745)]  # hip, stifle, hock, fetlock, coronet
FORE_BONES = ['blade', 'arm', 'forearm', 'cannonF', 'pasternF', 'hoofF']
HIND_BONES = ['thigh', 'gaskin', 'cannonH', 'pasternH', 'hoofH']

# name, joint, parent
BONES = [('pelvis', (0, 1.22, -.55), None), ('spine1', (0, 1.20, -.22), 'pelvis'), ('spine2', (0, 1.18, .12), 'spine1'),
         ('chest', (0, 1.15, .45), 'spine2'), ('neck1', (0, 1.12, .62), 'chest'), ('neck2', (0, 1.18, .90), 'neck1'),
         ('head', (0, 1.26, 1.13), 'neck2'), ('jaw', (0, 1.14, 1.20), 'head'),
         ('earL', (.135, 1.30, 1.13), 'head'), ('earR', (-.135, 1.30, 1.13), 'head'),
         ('tail1', (0, 1.36, -.79), 'pelvis'), ('tail2', (0, 1.31, -.90), 'tail1'), ('tail3', (0, 1.13, -.94), 'tail2'),
         ('tail4', (0, .94, -.952), 'tail3'), ('tail5', (0, .74, -.955), 'tail4'),
         ('ribL', (.2, .85, .05), 'spine1'), ('ribR', (-.2, .85, .05), 'spine1'), ('udder', (0, .72, -.40), 'pelvis')]
for leg in LEGS:
    s, fore = SIDE[leg], leg[1] == 'f'
    pts, names = (FORE, FORE_BONES) if fore else (HIND, HIND_BONES)
    parent = 'chest' if fore else 'pelvis'
    for i, n in enumerate(names):
        p = pts[min(i, len(pts) - 1)]
        BONES.append((f'{n}_{leg}', (p[0] * s, p[1], p[2]), parent))
        parent = f'{n}_{leg}'
NAMES = [b[0] for b in BONES]
IX = {n: i for i, n in enumerate(NAMES)}
PARENT = [IX[b[2]] if b[2] else -1 for b in BONES]
JOINT = np.array([b[1] for b in BONES], float)
MOVES = ['pelvis', 'neck2', 'head', 'ribL', 'ribR', 'udder'] + [f'blade_{l}' for l in ('lf', 'rf')]  # bones that also slide


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def load(d):
    info = json.load(open(d + '/info.json'))
    parts = []
    for k, p in enumerate(info['parts']):
        P = np.fromfile(f'{d}/p{k}.pos', np.float32).reshape(-1, 3).astype(float)
        uv = np.fromfile(f'{d}/p{k}.uv', np.float32).reshape(-1, 2).astype(float)
        I = np.fromfile(f'{d}/p{k}.idx', np.uint32).reshape(-1, 3).astype(int)
        parts.append((P, uv, I, p['tex']))
    return parts


def place(parts):
    """Scales her to 1.35 m at the withers, hooves on the ground, the middle between fore and hind feet at z 0."""
    P = parts[0][0]
    u = 1.35 / np.percentile(P[(P[:, 2] > 40) & (P[:, 2] < 70) & (np.abs(P[:, 0]) < 8), 1], 99.9)
    lo = P[:, 1].min()
    feet = P[P[:, 1] < lo + 8]
    zc = (feet[:, 2].max() + feet[:, 2].min()) / 2
    return [((p[0] - [0, lo, zc]) * u, p[1], p[2], p[3]) for p in parts]


def weld(P):
    u, inv = np.unique(np.round(P, 6), axis=0, return_inverse=True)
    return u, inv.reshape(-1)


def normals(P, I):
    u, inv = weld(P)
    F = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
    N = np.zeros((len(u), 3))
    for k in range(3):
        np.add.at(N, inv[I[:, k]], F)
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-20
    return N[inv]


def neighbours(n, I):
    A = coo_matrix((np.ones(I.size), (I.ravel(), np.roll(I, 1, 1).ravel())), shape=(n, n)).tocsr()
    A = ((A + A.T) > 0).astype(float)
    return diags(1 / np.maximum(1, np.asarray(A.sum(1)).ravel())) @ A


def chain(P, joints, widths):
    """Shares points along a chain of bones: across each joint they pass to the next one, over that joint's width.
    joints: the chain's points, first bone from joints[0] to joints[1]."""
    J = np.array(joints, float)
    W = np.zeros((len(P), len(J) - 1))
    left = np.ones(len(P))
    for k in range(1, len(J) - 1):
        a, b = J[k] - J[k - 1], J[k + 1] - J[k]
        n = a / np.linalg.norm(a) + b / np.linalg.norm(b)
        n /= np.linalg.norm(n)
        on = smooth(-widths[k - 1], widths[k - 1], (P - J[k]) @ n)
        W[:, k - 1] = left * (1 - on)
        left = left * on
    W[:, -1] = left
    return W


def blob(P, c, r):
    return 1 - smooth(.35, 1, np.linalg.norm((P - c) / r, axis=1))


def weigh(P, I):
    """Skin weights for welded points: trunk along the spine, then neck, head and the legs blended over it, then smoothed."""
    n, x, y, z = len(P), P[:, 0], P[:, 1], P[:, 2]
    W = np.zeros((n, len(BONES)))
    J = lambda name: JOINT[IX[name]]

    def take(bone, a):
        W[:] *= (1 - a)[:, None]
        W[:, IX[bone]] += a

    # trunk, neck and head
    spine = chain(P, [(0, 1.22, -.85), J('spine1'), J('spine2'), J('chest'), J('neck1')], [.17, .17, .15])
    for k, name in enumerate(['pelvis', 'spine1', 'spine2', 'chest']):
        W[:, IX[name]] = spine[:, k]
    d1 = np.array((0, .30, .95))
    d1 /= np.linalg.norm(d1)
    on1 = smooth(-.20, .20, (P - (0, 1.04, .70)) @ d1)
    on2 = smooth(-.11, .11, (P - (0, 1.09, .93)) @ d1)
    d3 = np.array((0, -.05, 1.0))
    d3 /= np.linalg.norm(d3)
    on3 = smooth(-.07, .07, (P - (0, 1.16, 1.14)) @ d3 + .35 * np.maximum(0, y - 1.2))
    take('neck1', on1)
    take('neck2', on2)
    take('head', on3)

    # legs
    udder = blob(P, (0, .56, -.42), (.27, .24, .30)) * (np.abs(x) < .2) * (y < .74)
    for leg in LEGS:
        s, fore = SIDE[leg], leg[1] == 'f'
        Q = P * (s, 1, 1)
        if fore:
            pts = FORE + [(.17, .0, .78)]
            C = chain(Q, pts, [.10, .09, .045, .03, .012])
            # below the elbow all leg; above it the shoulder mass rides the blade and upper arm, fading into the barrel
            low = smooth(.80, .57, y) * (np.abs(z - .66) < .34) * smooth(.0, .09, s * x)
            mass = .85 * blob(Q, (.30, .90, .66), (.30, .46, .34)) * smooth(.02, .16, s * x)
        else:
            pts = HIND + [(.17, .0, -.70)]
            C = chain(Q, pts, [.11, .07, .035, .012])
            low = smooth(.84, .60, y) * smooth(-.30, -.44, z) * smooth(.0, .09, s * x) * (z > -1.0)
            low = np.maximum(low, smooth(.60, .48, y) * (z < -.3) * (s * x > 0))
            mass = .85 * blob(Q, (.27, .97, -.55), (.30, .48, .38)) * smooth(.02, .15, s * x)
        names = [f'{b}_{leg}' for b in (FORE_BONES if fore else HIND_BONES)]
        a = np.maximum(low, mass) * (1 - udder)
        W *= (1 - a)[:, None]
        # the free shoulder or thigh mass follows only the upper bones
        up = C.copy()
        t = smooth(.0, .25, mass - low)
        top = np.zeros_like(C)
        if fore:
            h = smooth(.86, 1.05, y)
            top[:, 0], top[:, 1] = h, 1 - h
        else:
            top[:, 0] = 1
        up = up * (1 - t)[:, None] + top * t[:, None]
        for k, name in enumerate(names):
            W[:, IX[name]] += a * up[:, k]
    take('udder', udder * .92)
    for s, rib in ((1, 'ribL'), (-1, 'ribR')):
        take(rib, .6 * blob(P, (s * .34, .86, .02), (.24, .40, .48)))

    # jaw: under the line of the lips, in front of the hinge
    lip = np.interp(z, [1.18, 1.30, 1.52], [1.115, 1.045, .972])
    jaw = smooth(.012, -.022, y - lip) * smooth(1.17, 1.27, z) * W[:, IX['head']]
    W[:, IX['head']] -= jaw
    W[:, IX['jaw']] += jaw
    for s, ear in ((1, 'earL'), (-1, 'earR')):
        take(ear, smooth(.135, .185, s * x) * ((y > 1.2) & (y < 1.40) & (z > 1.0) & (z < 1.24)))
    take('head', ((y > 1.385) & (z > .98)).astype(float))  # poll and horns are bone
    # tail: it hangs clear of the rump
    tail = smooth(-.80, -.865, z) * (np.abs(x) < .12) * (y < 1.45) * (y > .5)
    tail = np.maximum(tail, ((z < -.86) & (y < 1.3) & (y > .5) & (np.abs(x) < .12)).astype(float))
    C = chain(P, [J('tail1'), J('tail2'), J('tail3'), J('tail4'), J('tail5'), (0, .55, -.955)], [.05, .06, .05, .05])
    W *= (1 - tail)[:, None]
    for k in range(5):
        W[:, IX[f'tail{k + 1}']] += tail * C[:, k]

    # smoothing over the skin: plenty over the big joints, hardly any low on the legs, none on hooves and horns
    A = neighbours(n, I)
    amount = np.where(y > .62, .8, np.where(y > .3, .35, .12))
    amount = np.where((z > 1.1) & (y > 1.0), .3, amount)
    amount[tail > .5] = .2
    hard = (y < .058) | ((y > 1.40) & (z > .98))
    amount[hard] = 0
    fixed = W.copy()
    for i in range(70):
        M = A @ W
        W = W + (M - W) * amount[:, None]
        W[hard] = fixed[hard]
    for leg in LEGS:  # the sole and horn of each hoof move as one solid piece, or they could not stand flat
        s = SIDE[leg]
        mine = (y < .062) & (s * x > .03) & ((z > 0) == (leg[1] == 'f')) & (z < .9) & (z > -.9)
        W[mine] = 0
        W[mine, IX[f'hoof{leg[1].upper()}_{leg}']] = 1
    # four bones a point
    order = np.argsort(-W, axis=1)[:, :4]
    w = np.take_along_axis(W, order, 1)
    w[w < .01] = 0
    w /= w.sum(1, keepdims=True)
    return order, w


# ---- the calf and the bull: the same cow, re-proportioned by what each point belongs to ----

def of(Wd, *names):
    return sum(Wd[:, IX[n]] for n in names if n in IX)


def shares(order, w):
    Wd = np.zeros((len(order), len(BONES)))
    np.put_along_axis(Wd, order, w, 1)
    return Wd


def build(kind, P, I, Wd, J):
    """(points, joints) of one build. P: rest points, Wd: dense weights, J: the cow's joints."""
    P, J = P.copy(), J.copy()
    if kind == 'cow':
        return P, J
    legs = [n for n in NAMES if n.split('_')[0] in FORE_BONES[1:] + HIND_BONES]
    head = of(Wd, 'head', 'jaw', 'earL', 'earR')
    neck = of(Wd, 'neck1', 'neck2')
    leg = of(Wd, *legs)
    udder = Wd[:, IX['udder']]

    def both(f):
        nonlocal P, J
        P = f(P, False)
        J = f(J, True)

    # udder and teats drawn up into the belly, horns gone for the calf and short and thick for the bull
    teats = smooth(.66, .50, P[:, 1]) * smooth(-.15, -.25, P[:, 2]) * smooth(-.66, -.56, P[:, 2]) * (np.abs(P[:, 0]) < .2) * (1 - np.minimum(1, leg))
    gone = np.maximum(udder, teats)
    P[:, 1] += (np.maximum(P[:, 1], .66 + .07 * smooth(-.2, -.55, P[:, 2])) - P[:, 1]) * np.minimum(1, gone * 1.3)
    horn = (P[:, 1] > 1.372) & (np.abs(P[:, 0]) > .105) & (P[:, 2] > .98) & (head > .9)
    base = np.stack([np.sign(P[:, 0]) * .155, np.full(len(P), 1.385), np.full(len(P), 1.125)], 1)
    if kind == 'calf':  # no horns yet: the poll is stretched smooth over where they grow, like a skin over a frame
        ears = Wd[:, IX['earL']] + Wd[:, IX['earR']]
        bud = (horn | (np.linalg.norm((np.abs(P[:, 0]) - .155, P[:, 1] - 1.39, P[:, 2] - 1.125), axis=0) < .1)) & (ears < .05)
        u, inv = weld(P)
        A, on = neighbours(len(u), inv[I]), np.zeros(len(u), bool)
        on[inv[bud]] = True
        Q = P.copy()
        Q[horn] = base[horn] * (.6, .99, 1.0)
        v = np.zeros((len(u), 3))
        v[inv] = Q
        for _ in range(400):
            v[on] = (A @ v)[on]
        P[bud] = v[inv[bud]]
    else:
        P[horn] = base[horn] + (P[horn] - base[horn]) * .78

    if kind == 'bull':
        # a crest over the neck and shoulders, a deeper dewlap, a broad short face and heavy bone
        hump = np.exp(-(((P[:, 2] - .62) / .30) ** 2)) * smooth(1.12, 1.38, P[:, 1])
        P[:, 1] += .12 * hump
        thick = np.minimum(1, neck + .5 * Wd[:, IX['chest']])
        P[:, 0] *= 1 + .26 * thick * smooth(.6, 1.0, P[:, 1])
        P[:, 1] += (P[:, 1] - 1.17) * .14 * np.minimum(1, neck)
        P[:, 0] *= 1 + .14 * head + .10 * leg
        both(lambda Q, j: Q * (1.04, 1.075, 1.05))
        return P, J

    # calf: a slim short trunk on long legs, a small head with a short muzzle, thin neck
    H = J[IX['head']]
    trunk = np.clip(1 - head - leg, 0, 1)

    def young(Q, joints):
        Q = Q.copy()
        if joints:
            h = np.array([1.0 if NAMES[i] in ('head', 'jaw', 'earL', 'earR') else 0 for i in range(len(Q))])
        else:
            h = head
        # muzzle
        past = np.maximum(0, Q[:, 2] - H[2] - .14) * h
        Q[:, 2] -= past * .34
        Q -= (Q - H) * (.10 * h)[:, None]
        # longer legs: everything under the belly stretches, the rest rides up
        y = Q[:, 1]
        Q[:, 1] = np.where(y < .72, y * 1.17, .72 * 1.17 + (y - .72) * .90)
        # short back
        Q[:, 2] = np.where(Q[:, 2] < .75, Q[:, 2] * .82, .75 * .82 + (Q[:, 2] - .75) * .92)
        return Q

    P[:, 0] *= 1 - .24 * trunk - .10 * leg + .04 * head
    J[:, 0] *= np.array([.80 if n.split('_')[0] in FORE_BONES + HIND_BONES else 1 for n in NAMES])
    both(young)
    s = .62
    return P * s, J * s
