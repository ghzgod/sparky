"""The cattle's movement: every clip the game plays, solved on the skeleton of one build and written out as frames of
bone turns (and slides, for the few bones that slide). A hoof that is down is put exactly where the ground is at that
moment, so it moves back at the body's own speed and stands flat; the legs are solved to reach it.
Gaits and limits follow how cattle are described to move: a four-beat lateral walk with about two thirds of the stride
on the ground, a diagonal trot, a lope with the hind pair nearly together; they lie down knees first and get up rump
first. Imported by tools/build_cattle.py."""
import os
import numpy as np
from cattle_rig import BONES, NAMES, IX, PARENT, MOVES, LEGS, SIDE, smooth

TAU = 2 * np.pi
RAD = np.pi / 180


# ---- turns as [x, y, z, w] ----
def quat(axis, a):
    v = np.array(axis, float) * np.sin(a / 2)
    return np.array([v[0], v[1], v[2], np.cos(a / 2)])


def mul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return np.array([aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
                     aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz])


def inv(q):
    return q * [-1, -1, -1, 1]


def rot(q, v):
    u = q[:3]
    t = 2 * np.cross(u, v)
    return v + q[3] * t + np.cross(u, t)


RX = lambda a: quat((1, 0, 0), a)  # pitch: + puts the nose down, and swings a leg back
RY = lambda a: quat((0, 1, 0), a)  # yaw: + toward her left
RZ = lambda a: quat((0, 0, 1), a)  # roll: + lifts her left side
ONE = np.array([0, 0, 0, 1.0])


def slerp(a, b, t):
    d = float(a @ b)
    if d < 0:
        b, d = -b, -d
    if d > .9995:
        q = a + (b - a) * t
    else:
        th = np.arccos(d)
        q = (np.sin((1 - t) * th) * a + np.sin(t * th) * b) / np.sin(th)
    return q / np.linalg.norm(q)


def aim(a, b):
    """The least turn that points a along b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    q = np.array([*np.cross(a, b), 1 + a @ b])
    return q / np.linalg.norm(q)


class Cow:
    def __init__(self, J, V, order, w):
        self.J, self.V = J, V
        self.size = J[IX['pelvis']][1] / 1.22
        # the sole points of each hoof, to keep a lifted one clear of the ground
        self.sole = {}
        for leg in LEGS:
            b = IX[f'hoof{leg[1].upper()}_{leg}']
            mine = V[((order == b) * w).sum(1) > .98]
            key = lambda d: mine[np.argmax(mine @ d)]
            self.sole[leg] = np.array([key(np.array((np.sin(a), -2.5, np.cos(a)))) for a in np.arange(0, TAU, TAU / 10)]) - J[b]
        self.miss = 0

    def j(self, name):
        return self.J[IX[name]]

    def neutral(self, leg):
        return self.j(f'hoof{leg[1].upper()}_{leg}').copy()

    def fk(self, q, slide):
        """World turn and place of every joint, from each bone's turn against its parent and the slides."""
        Q, P = np.zeros((len(BONES), 4)), np.zeros((len(BONES), 3))
        for i in range(len(BONES)):
            p = PARENT[i]
            s = slide.get(NAMES[i], 0)
            if p < 0:
                Q[i], P[i] = q[i], self.J[i] + s
            else:
                Q[i] = mul(Q[p], q[i])
                P[i] = P[p] + rot(Q[p], self.J[i] - self.J[p] + s)
        return Q, P

    # ---- a leg: the world turns of its five (or four) bones below the blade ----
    def reach(self, leg, S, C, yaw, hoof=0.0, pastern=0.0, knee=0.0, flex=0.0):
        """Turns that put the coronet at C with the hoof pitched `hoof`, from the shoulder or hip joint at S."""
        fore = leg[1] == 'f'
        names = [f'{n}_{leg}' for n in (['arm', 'forearm', 'cannonF', 'pasternF', 'hoofF'] if fore else ['thigh', 'gaskin', 'cannonH', 'pasternH', 'hoofH'])]
        J = [self.j(n) for n in names]
        Y = RY(yaw)
        H, Pa = mul(Y, RX(hoof)), mul(Y, RX(pastern))
        F = C - rot(Pa, J[4] - J[3])
        d = rot(inv(Y), F - S)
        a, b, c = J[1] - J[0], J[2] - J[1], J[3] - J[2]

        def chain(f):
            if fore:  # elbow folds forward and up, the knee folds the cannon back
                return a + rot(RX(-f), b + rot(RX(knee), c))
            return a + rot(RX(f), b) + c  # stifle and hock fold together, as their tendons make them
        lo, hi = (-56 * RAD, 92 * RAD) if fore else (-48 * RAD, 92 * RAD)
        want = np.linalg.norm(d)
        for _ in range(34):
            m = (lo + hi) / 2
            if np.linalg.norm(chain(m)) > want:
                lo = m
            else:
                hi = m
        f = (lo + hi) / 2
        v = chain(f)
        self.miss = max(self.miss, abs(np.linalg.norm(v) - want))
        # turn the whole chain onto the target: a pitch, then a little out or in
        r = np.hypot(v[1], v[2])
        al = np.arctan2(v[2], v[1])
        s = np.arcsin(np.clip(d[2] / r, -1, 1))
        th = min((s - al, np.pi - s - al), key=lambda t: v[1] * np.cos(t) - v[2] * np.sin(t))
        th = np.arctan2(np.sin(th), np.cos(th))
        yy = v[1] * np.cos(th) - v[2] * np.sin(th)
        phi = np.arctan2(d[1], d[0]) - np.arctan2(yy, v[0])
        top = mul(Y, mul(RZ(np.arctan2(np.sin(phi), np.cos(phi))), RX(th)))
        if fore:
            mid = mul(top, RX(-f))
            low = mul(mid, RX(knee))
        else:
            mid = mul(top, RX(f))
            low = mul(top, ONE)
        return [top, mid, low, Pa, H]

    def kneel(self, leg, S, K, cannon, yaw=0.0, elbow=(0, 0, -1.0)):
        """A foreleg resting on its knee at K: arm and forearm solved to it, the cannon folded along `cannon`."""
        arm, fore, can, pas, hoof = [f'{n}_{leg}' for n in ('arm', 'forearm', 'cannonF', 'pasternF', 'hoofF')]
        a, b = self.j(fore) - self.j(arm), self.j(can) - self.j(fore)
        la, lb = np.linalg.norm(a), np.linalg.norm(b)
        d = K - S
        L = np.clip(np.linalg.norm(d), abs(la - lb) + .01, la + lb - .002)
        self.miss = max(self.miss, abs(np.linalg.norm(d) - L))
        n = d / np.linalg.norm(d)
        cos = (la * la + L * L - lb * lb) / (2 * la * L)
        back = np.array(elbow, float)
        back -= n * (back @ n)  # the elbow stays behind
        back /= np.linalg.norm(back)
        E = S + n * la * cos + back * la * np.sqrt(max(0, 1 - cos * cos))
        top, mid = aim(a, E - S), aim(b, S + n * L - E)
        low = aim(self.j(pas) - self.j(can), cannon)
        pa = aim(self.j(hoof) - self.j(pas), cannon + np.array((0, .06, 0)))
        return [top, mid, low, pa, pa]

    def point(self, leg, dirs):
        """A leg laid by the direction each of its parts points in (lying down)."""
        fore = leg[1] == 'f'
        names = [f'{n}_{leg}' for n in (['arm', 'forearm', 'cannonF', 'pasternF', 'hoofF'] if fore else ['thigh', 'gaskin', 'cannonH', 'pasternH', 'hoofH'])]
        out = [aim(self.j(names[i + 1]) - self.j(names[i]), np.array(dirs[i], float)) for i in range(4)]
        return out + [out[3]]

    # ---- one frame ----
    def frame(self, p):
        """p: body turns and slides, and a leg function per leg. Returns (local turns, slides)."""
        s = self.size
        q = np.tile(ONE, (len(BONES), 1))
        slide = {}
        off = np.array(p.get('at', (0, 0, 0)), float) * s
        slide['pelvis'] = off
        body = mul(RY(p.get('yaw', 0)), mul(RZ(p.get('roll', 0)), RX(p.get('pitch', 0))))
        q[IX['pelvis']] = body
        for name in ('spine1', 'spine2', 'chest', 'neck1', 'neck2', 'head'):
            pitch, yaw, roll = p.get(name, (0, 0, 0))
            q[IX[name]] = mul(RY(yaw), mul(RZ(roll), RX(pitch)))
        jp, jy = p.get('jaw', (0, 0))
        q[IX['jaw']] = mul(RY(jy), RX(jp))
        for side, name in ((1, 'earL'), (-1, 'earR')):
            back, up = p.get(name, (0, 0))
            q[IX[name]] = mul(RY(side * back), RZ(side * up))
        tail = p.get('tail', [(0, 0)] * 5)
        for k, (lift, side) in enumerate(tail):
            q[IX[f'tail{k + 1}']] = mul(RZ(side), RX(lift))
        breath = p.get('breath', 0)
        flat = p.get('flat', 0)  # lying, the belly spreads and the udder is pushed up
        for side, name in ((1, 'ribL'), (-1, 'ribR')):
            slide[name] = np.array((side * (.009 * breath + .055 * flat), .10 * flat, 0)) * s
        slide['udder'] = np.array((0, .21 * flat, .05 * flat)) * s
        # blades: they slide and swing with their leg
        for leg in ('lf', 'rf'):
            swing = p.get('blade', {}).get(leg, (0, 0))
            q[IX[f'blade_{leg}']] = RX(swing[0])
            slide[f'blade_{leg}'] = np.array((0, swing[1], -swing[0] * .12)) * s
        out = p.get('crane', 0)  # the S bend of the neck coming out, on the way down to the grass
        slide['neck2'] = (self.j('neck2') - self.j('neck1')) * .24 * out
        slide['head'] = (self.j('head') - self.j('neck2')) * .24 * out
        Q, P = self.fk(q, slide)
        for leg in LEGS:
            fore = leg[1] == 'f'
            names = [f'{n}_{leg}' for n in (['arm', 'forearm', 'cannonF', 'pasternF', 'hoofF'] if fore else ['thigh', 'gaskin', 'cannonH', 'pasternH', 'hoofH'])]
            S = P[IX[names[0]]]
            turns = p[leg](self, leg, S)
            parent = PARENT[IX[names[0]]]
            above = Q[parent]
            for name, world in zip(names, turns):
                q[IX[name]] = mul(inv(above), world)
                above = world
        return q, slide


# ---- legs ----
def planted(at=None, yaw=0.0, hoof=0.0, pastern=0.0, knee=0.0):
    def leg(cow, name, S):
        C = cow.neutral(name) if at is None else at
        return cow.reach(name, S, C, yaw, hoof, pastern, knee)
    return leg


def mixed(a, b, t):
    """Between two ways of holding a leg."""
    if t <= 0:
        return a
    if t >= 1:
        return b

    def leg(cow, name, S):
        miss = cow.miss
        A = a(cow, name, S)
        ma = cow.miss
        cow.miss = miss
        B = b(cow, name, S)
        mb = cow.miss
        cow.miss = max(miss, ma if t < .02 else miss, mb if t > .98 else miss)  # only a held end can slide
        return above_ground(cow, name, S, [slerp(x, y, t) for x, y in zip(A, B)])
    return leg


def above_ground(cow, leg, S, turns):
    """A leg half way between two ways of holding it may swing its hoof through the ground: it is lifted over."""
    fore = leg[1] == 'f'
    names = [f'{n}_{leg}' for n in (['arm', 'forearm', 'cannonF', 'pasternF', 'hoofF'] if fore else ['thigh', 'gaskin', 'cannonH', 'pasternH', 'hoofH'])]
    C = S + sum(rot(turns[i], cow.j(names[i + 1]) - cow.j(names[i])) for i in range(4))
    low = C[1] + min(rot(turns[4], v)[1] for v in cow.sole[leg])
    if low > .008:
        return turns
    pitch = lambda q: 2 * np.arctan2(q[0], q[3])
    knee = max(0, pitch(mul(inv(turns[1]), turns[2]))) if fore else 0
    miss = cow.miss
    out = cow.reach(leg, S, C - (0, low - .008, 0), 0, pitch(turns[4]), pitch(turns[3]), knee)
    cow.miss = miss
    return out


# ---- gaits ----
def step(cow, leg, u, g):
    """Where one leg's hoof is at cycle point u of gait g: down and going back at the body's own speed, or swinging."""
    s = cow.size
    fore = leg[1] == 'f'
    p = (u - g['at'][leg]) % 1
    duty, T = g['duty'], g['T']
    travel = g['v'] * T * duty
    mid = cow.neutral(leg)
    mid[2] += g.get('lead', (0, 0))[fore] * s
    turn = g.get('turn', 0)  # radians she turns in one cycle
    if p <= duty + 1e-6 or p > 1 - 1e-6:
        p = 0 if p > 1 - 1e-6 else p
        a = p / duty
        dz, dy, ang, swing = travel * (.5 - a), 0, turn * duty * (.5 - a), None
        load = np.sin(np.pi * a)
    else:
        a = (p - duty) / (1 - duty)
        h00, h10, h01, h11 = 2 * a**3 - 3 * a**2 + 1, a**3 - 2 * a**2 + a, -2 * a**3 + 3 * a**2, a**3 - a**2
        herm = lambda x0, x1, m: h00 * x0 + h10 * m + h01 * x1 + h11 * m
        # leaves and lands going with the ground, as far as a leg can
        tan = -min(g['v'] * T * (1 - duty), g.get('snap', 1.6) * travel)
        dz = herm(-travel / 2, travel / 2, tan)
        dy = g['lift'][fore] * s * np.sin(np.pi * a) ** 1.3
        ang = herm(-turn * duty / 2, turn * duty / 2, -turn * (1 - duty))
        swing, load = a, 0
    C = RY(ang)
    C = rot(C, mid)
    C = C + [0, dy, dz]
    hoof = pastern = knee = 0
    if swing is not None:
        bend = np.sin(np.pi * min(1, swing ** .75)) ** 1.2
        hoof = g['hoof'][fore] * RAD * bend
        pastern = hoof * .8
        knee = g['knee'] * RAD * np.sin(np.pi * swing ** .85) ** 1.3 if fore else 0
        low = min((rot(mul(RY(ang), RX(hoof)), v)[1] for v in cow.sole[leg])) + C[1]
        C[1] += max(0, .004 + .02 * s * np.sin(np.pi * swing) - low) * smooth(0, .12, swing) * smooth(1, .88, swing)
    else:
        pastern = -g.get('sink', 9) * RAD * load  # the fetlock gives under her weight
    held = planted(C, ang, hoof, pastern, knee)
    if swing is not None:  # a hoof in the air may fall short of its mark without anything sliding
        def held(cow, name, S, down=held):
            miss = cow.miss
            out = down(cow, name, S)
            cow.miss = miss
            return out
    return held, dz, load


def gait(cow, g, u, extra):
    p = {'blade': {}}
    for leg in LEGS:
        p[leg], dz, load = step(cow, leg, u, g)
        if leg[1] == 'f':
            p['blade'][leg] = (-np.arctan2(dz / cow.size, 1.05) * g.get('blade', .5), g.get('give', .02) * (load - .5))
    extra(p, u)
    return p


def pulse(u, at, width):
    """A bump that comes once a loop, for flicks and swishes."""
    d = ((u - at + .5) % 1) - .5
    return np.cos(np.pi * d / width) ** 2 if abs(d) < width / 2 else 0


def ears(p, u, flicks, hold=(0, 0)):
    for side, name in (('earL', 'earL'), ('earR', 'earR')):
        back, up = hold
        for who, at, amount in flicks:
            if who == side:
                k = pulse(u, at, .055)
                back += amount * k * np.sin((u - at) * TAU * 30)
                up += amount * .5 * k
        p[name] = (back, up)


def tail(hang, side, lift=0):
    """hang: the sway's phase 0..1 and size, travelling down the tail; lift: raise at the root (running)."""
    phase, size = hang
    out = []
    for k, part in enumerate((.25, .55, .8, 1, 1)):
        sway = side + size * part * np.sin(TAU * (phase - k * .09))
        out.append((lift * (1.0, .45, -.1, -.25, -.2)[k], sway))
    return out


def walk_body(p, u):
    c2, s1 = np.cos(TAU * 2 * u), np.sin(TAU * u)
    p['at'] = (.022 * np.sin(TAU * (u + .1)), -.038 - .012 * np.cos(TAU * 2 * (u - .08)), 0)
    p['roll'] = .045 * np.sin(TAU * (u + .08))  # the hips rock over each hind leg in turn
    p['yaw'] = .03 * s1
    p['spine1'] = (0, -.012 * s1, -.015 * np.sin(TAU * (u + .08)))
    p['spine2'] = (0, -.02 * s1, -.02 * np.sin(TAU * (u + .08)))
    p['chest'] = (.008 * c2, -.012 * s1, -.015 * np.sin(TAU * (u + .25)))
    nod = np.cos(TAU * 2 * (u - .2))
    p['neck1'] = (.19 + .055 * nod, .025 * np.sin(TAU * (u - .1)), 0)
    p['neck2'] = (.04 + .02 * nod, .02 * s1, 0)
    p['head'] = (-.08 - .04 * nod, 0, 0)
    p['tail'] = tail((u, .09), 0, .04)
    p['breath'] = np.sin(TAU * u)
    ears(p, u, [], (.12, -.05))


def trot_body(p, u):
    bounce = -np.cos(TAU * 2 * (u - .20))  # lowest in the middle of each stance
    p['at'] = (.01 * np.sin(TAU * u), -.05 + .034 * bounce, 0)
    p['roll'] = .025 * np.sin(TAU * u)
    p['pitch'] = .012 * np.sin(TAU * 2 * u)
    p['spine2'] = (.01 * bounce, 0, 0)
    p['neck1'] = (.10 - .05 * bounce, 0, 0)
    p['neck2'] = (.0, 0, 0)
    p['head'] = (-.06 + .035 * bounce, 0, 0)
    p['tail'] = tail((u, .14), 0, .35 + .05 * bounce)
    p['breath'] = np.sin(TAU * 2 * u)
    ears(p, u, [], (.2 + .05 * bounce, -.08 * bounce))


def lope_body(p, u):
    # 0..0.35 the hind legs drive her up and on, then the fore legs take her weight and vault her into the air
    rock = np.cos(TAU * (u - .08))  # + nose up
    p['at'] = (0, -.11 + .07 * np.cos(TAU * (u - .90)), 0)
    p['pitch'] = -.085 * np.sin(TAU * (u - .02))
    fold = np.cos(TAU * (u - .92))  # the back rounds as the hind legs come under
    p['spine1'] = (.075 * fold, 0, 0)
    p['spine2'] = (.06 * fold, 0, 0)
    p['chest'] = (.02 * fold, 0, 0)
    p['neck1'] = (.06 - .04 * rock - .13 * fold, 0, 0)
    p['neck2'] = (-.02 - .02 * fold, 0, 0)
    p['head'] = (-.02 + .05 * np.sin(TAU * u), 0, 0)
    p['tail'] = tail((u, .12), 0, .95 + .1 * rock)  # up like a flag
    p['breath'] = np.sin(TAU * u)
    ears(p, u, [], (.35, -.1))


GAITS = {
    'walk': dict(v=1.2, T=1.16, duty=20 / 32, at={'lh': 0, 'lf': .25, 'rh': .5, 'rf': .75}, lift=(.07, .085), hoof=(48, 62), knee=62, lead=(.02, -.005), frames=32, body=walk_body),
    'trot': dict(v=2.8, T=.68, duty=10 / 24, at={'lh': 0, 'rf': .0, 'rh': .5, 'lf': .5}, lift=(.11, .13), hoof=(52, 68), knee=78, snap=1.0, lead=(.02, -.005), sink=14, give=.035, frames=24, body=trot_body),
    'lope': dict(v=6.0, T=.56, duty=6 / 24, at={'lh': 0, 'rh': 2 / 24, 'lf': 10 / 24, 'rf': 13 / 24}, lift=(.17, .20), hoof=(55, 75), knee=95, snap=.7, lead=(.05, -.02), sink=18, blade=.7, give=.045, frames=24, body=lope_body),
}
TURN = dict(v=0, T=2.0, duty=29 / 40, at={'lh': 0, 'lf': .25, 'rh': .5, 'rf': .75}, lift=(.07, .08), hoof=(30, 40), knee=40, sink=5, frames=40)
STEPPING = dict(v=.28, T=1.8, duty=.80, at={'lh': 0, 'lf': .25, 'rh': .5, 'rf': .75}, lift=(.06, .065), hoof=(30, 42), knee=40, sink=4, frames=40)


# ---- standing, grazing, looking ----
HEAD_DOWN = -.62  # the face hangs steeply, not tucked under

def stand_base(p):
    p.update({leg: planted() for leg in LEGS})


def stand(cow, u, T):
    p = {}
    stand_base(p)
    shift = np.sin(TAU * u)  # weight from one side to the other and back, once a loop
    p['at'] = (.028 * shift, -.012 - .006 * shift * shift, .008 * np.sin(TAU * 2 * u))
    p['roll'] = .022 * np.sin(TAU * (u - .06))
    p['breath'] = np.sin(TAU * 3 * u)
    look = smooth(.08, .2, u) - smooth(.34, .46, u) - .6 * (smooth(.6, .7, u) - smooth(.86, .97, u))
    p['neck1'] = (.10 + .03 * np.sin(TAU * 2 * u), .16 * look, 0)
    p['neck2'] = (.02, .14 * look, 0)
    p['head'] = (-.03 + .03 * np.sin(TAU * u + 1), .12 * look, -.03 * look)
    ears(p, u, [('earL', .17, .55), ('earR', .44, .4), ('earL', .49, .3), ('earR', .81, .6)])
    swat = pulse(u, .30, .16) * np.sin((u - .30) * TAU * 7) * .55 - pulse(u, .72, .11) * .4
    p['tail'] = tail((u * 3, .05), swat, .03)
    p['jaw'] = (.0, 0)
    return p


def swish(cow, u, T):
    """Flies on her flank: the head comes round to it, the tail lashes, the skin of her ears works."""
    p = {}
    stand_base(p)
    turn = smooth(.1, .32, u) - smooth(.56, .85, u)
    p['at'] = (-.02 * turn, -.012, 0)
    p['breath'] = np.sin(TAU * u * 2)
    p['chest'] = (0, .09 * turn, 0)
    p['neck1'] = (.10 + .12 * turn, .62 * turn, .08 * turn)
    p['neck2'] = (.02, .62 * turn, .1 * turn)
    p['head'] = (-.03 + .1 * turn + .12 * pulse(u, .44, .2) * np.sin(u * TAU * 8), .5 * turn, .15 * turn)
    ears(p, u, [('earL', .2, .7), ('earR', .36, .7), ('earL', .5, .5), ('earR', .66, .5)], (.1 * turn, 0))
    lash = (pulse(u, .34, .26) - pulse(u, .60, .22) + .7 * pulse(u, .8, .2)) * .9
    p['tail'] = tail((u * 2, .06), lash * .7, .12 * abs(lash))
    return p


def alert(cow, u, T):
    p = {}
    stand_base(p)
    p['at'] = (0, -.006, .012)
    p['breath'] = np.sin(TAU * u * 1.0)
    p['neck1'] = (-.36, .03 * np.sin(TAU * u), 0)
    p['neck2'] = (-.10, .02 * np.sin(TAU * u), 0)
    p['head'] = (.30 + .012 * np.sin(TAU * u * 2), .02 * np.sin(TAU * u), 0)
    ears(p, u, [('earL', .62, .3)], (-.35, .16))
    p['tail'] = tail((u, .02), 0, .12)
    return p


def lowered(p, down, side=0.0):
    """Muzzle to the grass: the withers sink between the shoulders and the neck goes down from them."""
    p['pitch'] = p.get('pitch', 0) + .065 * down
    p['spine2'] = (.09 * down, side * .03, 0)
    p['chest'] = (.22 * down, side * .08, 0)
    p['neck1'] = (.10 + .92 * down, side * .2, 0)
    p['neck2'] = (.02 + .22 * down, side * .22, 0)
    p['crane'] = down


def muzzle(cow, q, slide):
    Q, P = cow.fk(q, slide)
    h = IX['head']
    tip = np.array((0, .91, 1.625)) * cow.size
    return (P[h] + rot(Q[h], tip - cow.J[h]))[1]


def graze(cow, u, T):
    """Head down: she tears a mouthful, swings on to the next, chews it."""
    p = {}
    stand_base(p)
    sweep = np.sin(TAU * u)
    tear = pulse(u, .12, .09) + pulse(u, .36, .09) + pulse(u, .55, .09) + pulse(u, .88, .09)
    p['at'] = (.015 * sweep, -.055, .03)
    p['breath'] = np.sin(TAU * u * 2)
    lowered(p, cow.facing, .55 * sweep)
    p['neck1'] = (p['neck1'][0] - .06 * tear, p['neck1'][1], 0)
    chew = np.sin(TAU * u * 9) * (1 - min(1, tear))
    p['jaw'] = (.03 + .045 * abs(chew) + .05 * tear, .05 * chew)
    ears(p, u, [('earL', .3, .5), ('earR', .74, .5)], (.1, -.1))
    p['tail'] = tail((u * 2, .06), .3 * pulse(u, .66, .14), .02)
    p['head'] = (HEAD_DOWN - .14 * tear, .1 * sweep, 0)
    return p


def grazestep_body(p, u):
    p['at'] = (.014 * np.sin(TAU * (u + .1)), -.06 - .006 * np.cos(TAU * 2 * u), 0)
    p['roll'] = .025 * np.sin(TAU * (u + .08))
    p['breath'] = np.sin(TAU * u)
    lowered(p, p.pop('down'), .35 * np.sin(TAU * u))
    chew = np.sin(TAU * u * 4)
    p['jaw'] = (.03 + .04 * abs(chew), .045 * chew)
    ears(p, u, [('earR', .4, .4)], (.1, -.1))
    p['tail'] = tail((u, .07), 0, .02)


def turn_body(p, u, way):
    p['at'] = (.02 * np.sin(TAU * (u + .1)), -.02 - .008 * np.cos(TAU * 2 * u), 0)
    p['roll'] = .03 * np.sin(TAU * (u + .08))
    p['spine2'] = (0, .05 * way, 0)
    p['chest'] = (0, .06 * way, 0)
    p['neck1'] = (.14, .18 * way, 0)
    p['neck2'] = (.03, .14 * way, 0)
    p['head'] = (-.05, .08 * way, 0)
    p['breath'] = np.sin(TAU * u)
    p['tail'] = tail((u, .06), -.06 * way, .02)
    ears(p, u, [], (.1, 0))


# ---- lying ----
def lie_legs(cow):
    """Sternal rest, weight on the right hip: forelegs folded under her, both hind legs lying out to the left."""
    s = cow.size
    fore = {}
    for leg in ('lf', 'rf'):
        side = SIDE[leg]
        fore[leg] = lambda c, n, S, side=side: c.kneel(n, S, np.array((side * .235, .065, .85)) * c.size if side > 0 else np.array((side * .226, .067, .862)) * c.size,
                                                       np.array((-side * .22, -.02, -1.0)))
    hind = {
        'lh': lambda c, n, S: c.point(n, [(.46, -.86, .22), (.28, -.55, -.79), (.127, .08, .989), (.092, -.12, .989)]),
        'rh': lambda c, n, S: c.point(n, [(.214, -.844, .49), (.568, -.387, -.726), (.499, .085, .863), (.503, -.043, .863)]),
    }
    return {**fore, **hind}


def lying(cow, u, T):
    """At rest, chewing the cud: a long slow grind to one side, a pause to swallow, and again."""
    p = dict(lie_legs(cow))
    pause = smooth(.62, .66, u) - smooth(.76, .80, u)
    g = np.sin(TAU * u * 8)
    p.update(at=(-.03, -.56, 0), pitch=-.025, roll=.20, flat=1.0, breath=np.sin(TAU * u * 3))
    p['spine1'] = (0, .02, -.06)
    p['spine2'] = (0, .03, -.07)
    p['chest'] = (0, .03, -.06)
    look = smooth(.1, .3, u) - smooth(.5, .7, u)
    p['neck1'] = (-.14 + .03 * np.sin(TAU * u), .14 * look, 0)
    p['neck2'] = (-.04, .12 * look, 0)
    p['head'] = (.14 + .025 * g * (1 - pause) * .4 + .10 * pause * np.sin((u - .62) * TAU * 6), .10 * look, 0)
    p['jaw'] = ((.02 + .035 * abs(g)) * (1 - pause), .085 * g * (1 - pause))
    ears(p, u, [('earL', .22, .5), ('earR', .57, .55), ('earR', .9, .3)], (.05, -.05))
    p['tail'] = [(-.55, -.18), (.33, -.02), (.28, .04), (.55, .28), (.74, .46)]  # down off the rump, the switch lying in the grass
    return p


def keys(u, *kv):
    """Smoothly through (time, value) pairs."""
    if u <= kv[0][0]:
        return np.array(kv[0][1], float)
    for (a, va), (b, vb) in zip(kv, kv[1:]):
        if u <= b:
            t = smooth(a, b, u)
            return np.array(va, float) * (1 - t) + np.array(vb, float) * t
    return np.array(kv[-1][1], float)


def knees(cow, leg, S):
    side = SIDE[leg]
    K = np.array((side * .20, .082, .74)) * cow.size
    return cow.kneel(leg, S, K, np.array((0, .02, -1.0)))


def tucked(cow, leg, S):
    """A forehoof picked up behind her, the knee folded: the way between standing and kneeling that clears the ground."""
    at = cow.neutral(leg) + np.array((0, .27, -.10)) * cow.size
    miss = cow.miss
    out = cow.reach(leg, S, at, 0, 1.1, .9, 1.55)
    cow.miss = miss  # it is in the air
    return out


def folding(a, b, t):
    """Lifting a forehoof off the ground and folding it back onto the knee (or the same the other way round)."""
    if t < .5:
        return mixed(a, tucked, smooth(0, .5, t))
    return mixed(tucked, b, smooth(.5, 1, t))


def change(cow, p, rest, t):
    """Blends a moving pose's trunk into the resting one at its end, so the two clips meet exactly."""
    for k, n in (('at', 3), ('spine1', 3), ('spine2', 3), ('chest', 3), ('neck1', 3), ('neck2', 3), ('head', 3), ('jaw', 2), ('earL', 2), ('earR', 2)):
        a, b = np.array(p.get(k, (0,) * n), float), np.array(rest.get(k, (0,) * n), float)
        p[k] = tuple(a * (1 - t) + b * t)
    for k in ('pitch', 'roll', 'flat', 'breath', 'crane'):
        p[k] = p.get(k, 0) * (1 - t) + rest.get(k, 0) * t
    p['tail'] = [tuple(np.array(x) * (1 - t) + np.array(y) * t) for x, y in zip(p.get('tail', rest['tail']), rest['tail'])]


def lie_down(cow, u, T):
    """Looks at the spot, sinks onto one knee and the other, then lets the hind end down and settles."""
    rest = lying(cow, 0, 1)
    p = {}
    nod = keys(u, (0, [.10]), (.12, [.55]), (.30, [.50]), (.50, [.30]), (.70, [-.05]), (.85, [.05]))[0]
    p['at'] = tuple(keys(u, (0, (0, -.012, 0)), (.14, (0, -.03, .03)), (.30, (0, -.10, .01)), (.46, (0, -.17, -.02)), (.56, (0, -.19, -.02)), (.80, (-.02, -.51, 0)), (.90, (-.03, -.56, 0))))
    p['pitch'] = keys(u, (.12, [0]), (.30, [.15]), (.44, [.27]), (.56, [.28]), (.82, [-.01]), (.92, [-.025]))[0]
    p['roll'] = keys(u, (.55, [0]), (.85, [.22]), (1, [.20]))[0]
    p['neck1'] = (nod, 0, 0)
    p['neck2'] = (nod * .25, 0, 0)
    p['head'] = (-.03, 0, 0)
    p['breath'] = 0
    ears(p, u, [('earL', .08, .4)])
    p['tail'] = tail((u * 2, .06), 0, keys(u, (.4, [.03]), (.65, [.5]))[0])
    fl = lie_legs(cow)
    # one knee first
    for leg, a, b in (('lf', .14, .38), ('rf', .24, .48)):
        p[leg] = folding(planted(), knees, (u - a) / (b - a))
        if u > .62:
            p[leg] = mixed(knees, fl[leg], smooth(.62, .92, u))
    for leg, a, b in (('lh', .58, .86), ('rh', .60, .88)):
        p[leg] = mixed(planted(), fl[leg], smooth(a, b, u))
    p['flat'] = smooth(.66, .9, u)
    change(cow, p, rest, smooth(.86, 1.0, u))
    return p


def get_up(cow, u, T):
    """Rocks forward onto her knees, heaves the hind end up first, then puts out one forefoot and the other."""
    rest = lying(cow, 0, 1)
    p = {}
    # the head is thrown forward and down as a counterweight while the rump goes up
    nod = keys(u, (0, [-.14]), (.14, [-.2]), (.30, [.55]), (.46, [.62]), (.62, [.2]), (.74, [-.08]), (.86, [.05]), (1, [.10]))[0]
    p['at'] = tuple(keys(u, (0, (-.03, -.56, 0)), (.14, (-.02, -.545, 0)), (.26, (0, -.46, .08)), (.44, (0, -.14, .06)), (.56, (0, -.12, .03)), (.72, (0, -.14, -.03)), (.84, (-.03, -.07, -.02)), (1, (0, -.012, 0))))
    p['pitch'] = keys(u, (0, [-.025]), (.14, [0]), (.28, [.16]), (.46, [.30]), (.60, [.28]), (.76, [.10]), (.90, [0]))[0]
    p['roll'] = keys(u, (0, [.20]), (.26, [0]))[0]
    p['neck1'] = (nod, 0, 0)
    p['neck2'] = (nod * .3, 0, 0)
    p['head'] = (keys(u, (0, [.14]), (.30, [-.2]), (.60, [-.1]), (1, [-.03]))[0], 0, 0)
    p['breath'] = 0
    ears(p, u, [('earR', .1, .4)])
    p['tail'] = tail((u * 2, .08), 0, keys(u, (0, [.55]), (.3, [.6]), (.7, [.2]), (1, [.03]))[0])
    fl = lie_legs(cow)
    for leg, a, b in (('lh', .08, .28), ('rh', .12, .32)):
        p[leg] = mixed(fl[leg], planted(), smooth(a, b, u))
    for leg, a, b in (('lf', .56, .76), ('rf', .72, .92)):
        p[leg] = mixed(fl[leg], knees, smooth(.08, .30, u))
        if u > a:
            p[leg] = folding(knees, planted(), (u - a) / (b - a))
    p['flat'] = 1 - smooth(.10, .34, u)
    # leaves the rest clip exactly, arrives in the standing pose exactly
    change(cow, p, rest, smooth(.14, 0, u))
    st = stand(cow, 0, 1)
    change(cow, p, st, smooth(.88, 1.0, u))
    return p


CLIPS = [('walk', None), ('trot', None), ('lope', None), ('turnL', None), ('turnR', None), ('grazestep', None),
         ('stand', (stand, 64, 9.0, True)), ('swish', (swish, 48, 4.2, False)), ('alert', (alert, 32, 4.0, True)),
         ('graze', (graze, 64, 7.0, True)), ('liedown', (lie_down, 72, 4.6, False)), ('rest', (lying, 64, 7.5, True)),
         ('getup', (get_up, 80, 5.2, False))]


def skin(Q, P, J, V, order, w):
    """Dual quaternion skinning, the same sums the game does."""
    real = Q
    t = P - np.array([rot(Q[i], J[i]) for i in range(len(J))])
    dual = np.array([.5 * mul(np.array((*t[i], 0.0)), Q[i]) for i in range(len(J))])
    r, d = real[order], dual[order]
    sign = np.where((r * r[:, :1]).sum(-1) < 0, -1.0, 1.0)[..., None]
    a = (r * sign * w[..., None]).sum(1)
    b = (d * sign * w[..., None]).sum(1)
    n = np.linalg.norm(a, axis=1, keepdims=True)
    a, b = a / n, b / n
    u, s = a[:, :3], a[:, 3:]
    moved = V + 2 * np.cross(u, np.cross(u, V) + s * V)
    return moved + 2 * (s * b[:, :3] - b[:, 3:] * u + np.cross(u, b[:, :3]))


def bake(kind, J, V, order, w):
    """All clips of one build: (clip table, frames[n, bones, 7: turn and place of each bone's skinning], report)."""
    cow = Cow(J, V, order, w)
    s = cow.size
    cow.facing = 0
    # how far down the head has to hang for the muzzle to reach the grass, on this build
    lo, hi = .3, 1.2
    for _ in range(16):
        cow.facing = m = (lo + hi) / 2
        if muzzle(cow, *cow.frame(graze(cow, 0, 1))) > .03 * s:
            lo = m
        else:
            hi = m
    cow.facing = m
    report = [f'neck down {cow.facing:.2f} of its most, muzzle {muzzle(cow, *cow.frame(graze(cow, 0, 1))):.3f} m up']
    clips, frames = {}, []
    # the tail lies where it falls; everything else must stay out of the ground
    legs_ = sum(((order == i) * w).sum(1) for n, i in IX.items() if n.split('_')[0] in ('forearm', 'cannonF', 'cannonH', 'pasternF', 'pasternH', 'hoofF', 'hoofH', 'gaskin')) > .5
    body_ = sum(((order == IX[f'tail{k}']) * w).sum(1) for k in range(1, 6)) < .3
    # little legs take shorter, quicker steps at the herd's speeds
    pace = {'cow': (1, 1), 'calf': (.66, .7), 'bull': (1.06, 1.08)}[kind]  # (cycle time, reach)
    for name, how in CLIPS:
        cow.miss = 0
        info = {'start': len(frames), 'loop': True, 'speed': 0, 'stride': 0, 'turn': 0}
        if name in GAITS or name == 'grazestep' or name.startswith('turn'):
            if name.startswith('turn'):
                way = 1 if name == 'turnL' else -1
                g = dict(TURN, turn=way * 46 * RAD)
                body = lambda p, u, way=way: turn_body(p, u, way)
                info['turn'] = round(g['turn'], 5)
            else:
                g = dict(GAITS[name] if name in GAITS else STEPPING)
                body = g.get('body', grazestep_body)
            g['T'] = g['T'] * pace[0]
            if kind == 'calf':
                g['lift'] = tuple(x * 1.05 for x in g['lift'])
                if name == 'lope':
                    g['v'] = 5.5
            n, T = g['frames'], g['T']
            info.update(speed=g['v'], stride=round(g['v'] * T, 4), duty=g['duty'], at=g['at'])
            if name == 'grazestep':
                body = lambda p, u: (p.update(down=cow.facing), grazestep_body(p, u))
            make = lambda u, g=g, body=body: gait(cow, g, u, body)
        else:
            fn, n, T, loop = how
            T = T * (pace[0] ** .5)
            info['loop'] = loop
            make = lambda u, fn=fn, T=T: fn(cow, u, T)
        info.update(frames=n, duration=round(T, 4))
        low, where = 9, 0
        sink = np.zeros(n)
        if info['speed'] or name in ('liedown', 'getup'):  # where a down hoof or knee is out of reach she carries herself a little lower, easing into it
            for f in range(n):
                p = make(f / n if info['loop'] else f / (n - 1))
                p.setdefault('head', (0, 0, 0))
                at = np.array(p['at'], float)
                for k in range(24):
                    p['at'] = tuple(at - [0, k * .006, 0])
                    cow.miss = 0
                    cow.frame(p)
                    if cow.miss < .0008:
                        break
                sink[f] = k * .006
            wide = np.max([np.roll(sink, k) for k in range(-2, 3)], 0)
            sink = sum(np.roll(wide, k) * c for k, c in zip(range(-2, 3), (.1, .2, .4, .2, .1)))
            cow.miss = 0
        worst = 0
        for f in range(n):
            cow.miss = 0
            u = f / n if info['loop'] else f / (n - 1)
            p = make(u)
            if 'head' not in p:
                p['head'] = (0, 0, 0)
            if name == 'grazestep':
                p['head'] = (HEAD_DOWN, p['head'][1], 0)
            if sink[f]:
                p['at'] = tuple(np.array(p['at'], float) - [0, sink[f], 0])
            q, slide = cow.frame(p)
            Q, P = cow.fk(q, slide)
            worst = max(worst, cow.miss)
            if os.environ.get('CATTLE_SHORT') and cow.miss > .004:
                print(kind, name, f, 'short', round(cow.miss * 1000))
            sk = skin(Q, P, J, V, order, w)
            y = sk[body_, 1].min()
            # nothing goes into the ground: the body is carried up by whatever would have
            if name == 'rest':
                y = sk[legs_, 1].min()
            if y < -.014 and name in ('liedown', 'rest', 'getup', 'lope', 'trot'):
                for _ in range(2):
                    p['at'] = tuple(np.array(p['at'], float) + [0, -(y + .004) / s, 0])
                    q, slide = cow.frame(p)
                    Q, P = cow.fk(q, slide)
                    sk = skin(Q, P, J, V, order, w)
                    y = sk[body_, 1].min()
                    if y >= -.008:
                        break
            if y < low:
                low, where = y, f
            t = P - np.array([rot(Q[i], J[i]) for i in range(len(J))])
            Qs = Q * np.where(Q[:, 3:] < 0, -1, 1)
            local = q * np.where(q[:, 3:] < 0, -1, 1)
            frames.append(np.concatenate([local, np.array([slide.get(NAMES[i], np.zeros(3)) + np.zeros(3) for i in range(len(J))])], 1))
        report.append(f'{name:9s} {n:3d} frames {T:.2f} s  lowest {low * 1000:6.1f} mm (frame {where})  farthest short of a footfall {worst * 1000:.1f} mm')
        clips[name] = info
    return clips, np.array(frames), report


def sizes(kind, Q):
    """What a herd needs to keep them apart and stand them on a slope."""
    y, x, z = Q[:, 1], Q[:, 0], Q[:, 2]
    back = (np.abs(x) < .05) & (z > .2) & (z < .7)
    return {'withers': round(float(y[back].max()), 3), 'height': round(float(y.max()), 3), 'nose': round(float(z.max()), 3),
            'tail': round(float(z.min()), 3), 'width': round(float(np.abs(x).max() * 2), 3)}
