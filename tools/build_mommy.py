"""Mommy, the very fat tuxedo cat, as a config for tools/pet.py. +x is her left, -y forward, +z up, in her own units (see mommy_shape.py).
Run: blender -b --factory-startup --python tools/build_mommy.py [-- fast]
then: node tools/pack_pet.mjs mommy && python3 tools/pack_pet_textures.py mommy"""
import sys
from pathlib import Path
from types import SimpleNamespace

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mommy_coat as C
import mommy_shape as S
import pet

ss = pet.ss


def joints(co):
    """Trunk and head placed by her anatomy; paws, wrists, hocks and tail measured in slices of her own mesh."""
    x, y, z = co.T

    def middle(mask):
        q = co[mask]
        return (q.min(0) + q.max(0)) / 2

    J = {
        "pelvis": ((0, 0.290, 0.430), (0, 0.190, 0.440), None),
        "spine1": ((0, 0.190, 0.440), (0, 0.070, 0.440), "pelvis"),
        "spine2": ((0, 0.070, 0.440), (0, -0.050, 0.440), "spine1"),
        "chest": ((0, -0.050, 0.440), (0, -0.170, 0.470), "spine2"),
        "neck1": ((0, -0.170, 0.470), (0, -0.220, 0.520), "chest"),
        "neck2": ((0, -0.220, 0.520), (0, -0.260, 0.562), "neck1"),
        "neck3": ((0, -0.260, 0.562), (0, -0.292, 0.598), "neck2"),
        "head": ((0, -0.292, 0.598), (0, -0.425, 0.600), "neck3"),
        "jaw": ((0, -0.366, 0.550), (0, -0.440, 0.520), "head"),
        "tongue1": ((0, -0.388, 0.5362), (0, -0.406, 0.5368), "jaw"),
        "tongue2": ((0, -0.406, 0.5368), (0, -0.421, 0.5374), "tongue1"),
        "tongue3": ((0, -0.421, 0.5374), (0, -0.437, 0.5380), "tongue2"),
    }
    # eight bones down the middle of her tail
    along = np.linspace(0.370, 0.840, 9)
    at = []
    for i, v in enumerate(along):
        h = 0.432 - 0.002 * i if v < 0.44 else middle((np.abs(y - v) < 0.012) & (np.abs(x) < 0.05) & (z > 0.3))[2]
        at.append((0.0, float(v), float(h)))
    for i in range(8):
        J[f"tail{i + 1}"] = (at[i], at[i + 1], "pelvis" if i == 0 else f"tail{i}")
    for s, k in ((1, "L"), (-1, "R")):
        side = x * s > 0.03
        wrist = middle(side & (np.abs(z - 0.068) < 0.008) & (np.abs(y + 0.19) < 0.09))
        hock = middle(side & (np.abs(z - 0.115) < 0.008) & (np.abs(y - 0.31) < 0.10))
        fore = side & (z < 0.03) & (np.abs(y + 0.21) < 0.10)
        hind = side & (z < 0.03) & (np.abs(y - 0.29) < 0.10)
        ftip, fx, htip, hx = y[fore].min(), middle(fore)[0], y[hind].min(), middle(hind)[0]
        wrist, hock = (float(wrist[0]), float(wrist[1]), 0.068), (float(hock[0]), float(hock[1]), 0.115)
        shoulder, elbow = (0.108 * s, -0.252, 0.345), (wrist[0], wrist[1] + 0.045, 0.232)
        hip, knee = (0.095 * s, 0.270, 0.395), (0.140 * s, 0.200, 0.235)
        knuckle, ball = (float(fx), float(ftip + 0.040), 0.028), (float(hx), float(htip + 0.042), 0.030)
        J |= {
            f"scapula{k}": ((0.082 * s, -0.165, 0.475), shoulder, "chest"),
            f"humerus{k}": (shoulder, elbow, f"scapula{k}"),
            f"radius{k}": (elbow, wrist, f"humerus{k}"),
            f"carpus{k}": (wrist, knuckle, f"radius{k}"),
            f"toesF{k}": (knuckle, (float(fx), float(ftip + 0.006), 0.014), f"carpus{k}"),
            f"thigh{k}": (hip, knee, "pelvis"),
            f"shin{k}": (knee, hock, f"thigh{k}"),
            f"meta{k}": (hock, ball, f"shin{k}"),
            f"toesH{k}": (ball, (float(hx), float(htip + 0.006), 0.014), f"meta{k}"),
            f"flew{k}": ((0.022 * s, -0.442, 0.558), None, "head"),  # her whisker pads
            f"eye{k}": (None, None, "head"), f"lidU{k}": (None, None, "head"), f"lidD{k}": (None, None, "head"),
            f"ear{k}1": ((0.074 * s, -0.306, 0.690), None, "head"),
            f"ear{k}2": ((0.092 * s, -0.314, 0.724), None, f"ear{k}1"),
        }
    for n, (head, tail, parent) in J.items():
        if n.startswith(("radius", "shin", "toesF")):
            print("JOINT", n, np.round(head, 3).tolist(), np.round(tail, 3).tolist())
    return J


def keep(co):
    face = ss(-0.31, -0.37, co[:, 1]) * ss(0.47, 0.50, co[:, 2])
    paws = ss(0.07, 0.04, co[:, 2])
    ears = ss(0.680, 0.700, co[:, 2])
    return 0.30 + 0.40 * face + 0.2 * paws + 0.3 * ears


half_lip = [(-0.044, -0.412, 0.529), (-0.036, -0.433, 0.535), (-0.025, -0.445, 0.542), (-0.012, -0.450, 0.547)]
MOUTH = dict(
    stops=half_lip + [(0, -0.452, 0.549)] + [(-x, y, z) for x, y, z in half_lip[::-1]],
    depth=0.085, half=0.048, inset=0.0018, bow=(0.003, -0.009),
    inner=lambda L: np.c_[L[:, 0] * 0.6, np.full(len(L), -0.388), 0.539 + (L[:, 2] - 0.540) * 0.25],
    jaw=lambda co: ss(-0.368, -0.405, co[:, 1]) * ss(0.455, 0.482, co[:, 2]),
)

TEETH = []
for s in (1, -1):
    for i, x in enumerate((0.0017, 0.0048, 0.0079)):  # tiny incisors
        TEETH.append(((x * s, -0.4425 + 20 * x * x, 0.5465), (0.0012, 0.0010, 0.0026), 0, "head"))
        TEETH.append(((x * s * 0.92, -0.4400 + 20 * x * x, 0.5375), (0.0011, 0.0010, 0.0022), 0, "jaw"))
    TEETH.append(((0.0135 * s, -0.4375, 0.5415), (0.0021, 0.0022, 0.0092), -1, "head"))  # the four fangs
    TEETH.append(((0.0108 * s, -0.4385, 0.5395), (0.0018, 0.0019, 0.0078), 1, "jaw"))
    for i in range(2):
        TEETH.append(((0.0200 * s + 0.004 * i * s, -0.429 + 0.010 * i, 0.5425), (0.0016, 0.0031, 0.0034), -1, "head"))
        TEETH.append(((0.0185 * s + 0.004 * i * s, -0.425 + 0.010 * i, 0.5340), (0.0015, 0.0030, 0.0030), 1, "jaw"))


def weights(m):
    co, x, y, z, W, IX = m.co, m.x, m.y, m.z, m.W, m.IX
    # the belly and flanks between her legs ride on the spine, however near the legs hang
    legs = [i for n, i in IX.items() if n.startswith(("scapula", "humerus", "radius", "carpus", "toes", "thigh", "shin", "meta"))]
    low = [i for n, i in IX.items() if n.startswith(("radius", "carpus", "toes", "shin", "meta"))]
    trunk = ss(-0.150, -0.070, y) * ss(0.265, 0.165, y) * ss(0.135, 0.200, z)
    trunk = np.maximum(trunk, ss(0.085, 0.030, np.abs(x)) * ss(0.13, 0.19, z) * ss(-0.22, -0.16, y) * ss(0.33, 0.27, y))
    moved = np.zeros(len(co))
    for cols, amount in ((legs, trunk), (low, ss(0.235, 0.300, z))):
        for c in cols:
            off = W[:, c] * amount
            W[:, c] -= off
            moved += off
    spine = (("chest", -0.11), ("spine2", 0.01), ("spine1", 0.13), ("pelvis", 0.245))
    at = [v for _, v in spine]
    for i, (name, _) in enumerate(spine):
        W[:, IX[name]] += moved * np.interp(y, at, np.eye(len(spine))[i])
    soft = ss(0.12, 0.19, z) * ss(-0.24, -0.16, y) * ss(0.36, 0.28, y)
    was = W.copy()
    for c in np.nonzero(was.max(0) > 0.002)[0]:
        W[:, c] += soft * (m.blur(was[:, c], 24) - was[:, c])
    W /= W.sum(1, keepdims=True)
    # the skull is one bone from the back of the jaw forward
    solid = ss(-0.288, -0.338, y) * ss(0.480, 0.530, z)
    solid = np.maximum(solid, ss(-0.372, -0.400, y) * ss(0.450, 0.490, z))
    solid = np.maximum(solid, ss(0.660, 0.695, z) * ss(-0.215, -0.262, y))
    W *= (1 - solid)[:, None]
    W[:, IX["head"]] += solid
    m.take("jaw", m.JAWW)
    for s, k in ((1, "L"), (-1, "R")):
        pad = np.exp(-(((x - 0.027 * s) / 0.019) ** 2 + ((y + 0.445) / 0.030) ** 2 + ((z - 0.558) / 0.016) ** 2)) * (1 - np.clip(m.below, 0, 1))
        m.take(f"flew{k}", 0.8 * pad)
        root = np.array(m.joints[f"ear{k}1"][0])
        ear = m.blur((x * s > 0.035) * ss(0.678, 0.712, z) * ss(-0.225, -0.262, y), 5)
        tip = ss(0.018, 0.052, np.linalg.norm(co - root, axis=1))
        m.take(f"ear{k}1", ear)
        move = W[:, IX[f"ear{k}1"]] * tip
        W[:, IX[f"ear{k}1"]] -= move
        W[:, IX[f"ear{k}2"]] += move
        v = m.eyes[k]
        q = co - v["c"]
        a, b, f = q @ v["out"], q @ v["up"], q @ v["g"]
        rad = np.linalg.norm(q, axis=1)
        side = np.sqrt(np.clip(1 - (a / 0.031) ** 2, 0, 1))
        m.take(f"lidU{k}", (b > 0) * (f > 0) * ss(0.046, 0.031, rad) * ss(0.031, 0.018, b) * side)
        m.take(f"lidD{k}", (b <= 0) * (f > 0) * ss(0.046, 0.031, rad) * ss(0.033, 0.021, -b) * side)


def flow(co):
    x, y, z = co.T
    ax = np.abs(x)
    face = (y < -0.310) & (z > 0.485)
    out = np.where(face[:, None], co - np.array([0, -0.480, 0.580]), 0)
    out[(y < -0.20) & (z > 0.40) & ~face] = [0, 0.70, -0.70]
    rest = (out == 0).all(1)
    out[rest] = np.stack([0 * z, np.interp(z, [0.07, 0.20, 0.32, 0.45], [0.05, 0.35, 0.8, 1.0]), np.interp(z, [0.07, 0.20, 0.32, 0.45], [-1, -0.8, -0.5, -0.12])], 1)[rest]
    out[y > 0.40] = [0, 1.0, -0.08]
    out[(z > 0.69) & (ax > 0.04) & (y < -0.2)] = [0, 0.25, 1.0]
    return out


def fur(P, mask):
    x, y, z = P.T
    face = ss(-0.34, -0.40, y) * ss(0.48, 0.51, z)
    return 0.42 - 0.18 * face - 0.14 * mask["ear"] - 0.17 * ss(0.12, 0.05, z) + 0.14 * ss(0.38, 0.46, y)


HOW = SimpleNamespace(
    shape=S.make, eyes=lambda: S.EYES, eye_r=S.EYE_R, eye_hide=0.0002, keep=keep, thin=0.55, joints=joints, mouth=MOUTH, teeth=TEETH,
    tongue=dict(root=-0.385, length=0.052, z=0.5370, rise=0.0018, half=0.0105, thick=0.0026, groove=0.0008, groove_w=0.0028),
    weights=weights, voxel=0.07, flow=flow, paint=C.paint, fur=fur, grain=(1500, 760),
    size=2048, face=lambda mid: (mid[:, 1] < -0.290) & (mid[:, 2] > 0.475), face_share=0.45, near=17000, skin=4200,
)

pet.build("mommy", HOW)
