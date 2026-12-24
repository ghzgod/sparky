/**
 * How Mommy moves: a fat, sweet cat on the dogs' skeleton. Body walks her (paws stay where they land, the trunk goes
 * only as far as they allow); here is what a cat does otherwise: her gait, her tail, how she settles, her little acts,
 * and a real jump, pushed off planted hind paws and then left to gravity.
 * Inside, as in Body, everything is her own units and clock (meters / size, seconds / sqrt(size)), so 9.81 is 9.81.
 * Outside, scene meters and real seconds.
 *
 * floor(x, z, y): the height of the highest surface at (x, z) that is no more than a paw's step above y (a few cm).
 */
import * as THREE from 'three/webgpu';
import { Body, Tail, POSES } from '../dog/body.js';

const { clamp, lerp } = THREE.MathUtils, PI = Math.PI, G = 9.81, R = Math.random;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const soft = (x, a = 0, b = 1) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);
const near = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const X = V(1), Y = V(0, 1), Z = V(0, 0, 1);
const a1 = V(), a2 = V(), a3 = V(), a4 = V(), a5 = V(), q1 = Q(), q2 = Q(), q3 = Q(), q4 = Q(), e1 = new THREE.Euler();
const SPINE = ['pelvis', 'spine1', 'spine2', 'chest'], EYES = ['L', 'R'], EARS = [['earL1', 1], ['earR1', -1]], NONE = [0, 0], GO = [0, 0];
const go = (speed, spin) => { GO[0] = speed; GO[1] = spin; return GO; };
/** Where her paws are held in a jump, [out, up, ahead] of the shoulder or hip. */
const TUCK = [0, -0.20, 0.07], TUCKED = [0, -0.20, 0.08], REACH = [0, -0.24, 0.19], DOWN0 = [0, -0.36, 0.17], DOWN1 = [0, -0.36, 0.18];
const TRAIL = [0, -0.40, -0.14], TRAILING = [0, -0.36, -0.17], DROPPING = [0, -0.36, -0.06], DRAWN = [0, -0.23, 0.06];
const RESTS = new Set(['sit', 'loaf', 'lie', 'drape', 'side', 'belly']), SLEEPS = new Set(['loaf', 'lie', 'side', 'drape']), UP = new Set(['stand', 'tuck']);
/** Drape: how far from her middle (m, at size 0.55) the side edge of the ledge belongs, for her paw and tail to hang past it. */
export const DRAPE = 0.11;

const pose = (o) => ({ ...POSES.stand, ...o });
const STAND = pose({ fore: [-0.035, 0], hind: [-0.045, 0.01], neck: -0.04, head: 0.02, time: 0.35 });
export const CAT_POSES = {
  stand: STAND,
  sit: pose({ drop: 0.152, back: -0.098, pitch: -0.75, flex: 0.30, squat: 1, splay: 0.34, neck: 0.22, head: 0.08, fore: [-0.075, -0.142], hind: [0.012, 0.150], rear: 1, time: 0.6 }),
  loaf: pose({ drop: 0.245, back: -0.01, flex: 0.09, squat: 1, splay: 0.0, neck: -0.02, head: 0.04, fore: [-0.050, -0.02], hind: [-0.02, 0.14], front: 1, rear: 1, time: 0.8 }),
  lie: pose({ drop: 0.245, back: -0.01, flex: 0.05, squat: 1, splay: 0.0, neck: -0.06, head: 0.02, fore: [-0.030, 0.17], hind: [-0.02, 0.14], front: 1, rear: 1, time: 0.8 }),
  drape: pose({ drop: 0.245, back: -0.01, flex: 0.04, squat: 1, splay: 0.0, neck: -0.20, head: 0.10, fore: [-0.030, 0.17], hind: [-0.02, 0.14], front: 1, rear: 1, time: 0.9 }),
  side: pose({ drop: 0.30, back: -0.01, roll: 1.50, flex: -0.01, bend: 0.06, splay: 0.3, air: 1, front: 1, rear: 1, neck: -0.05, time: 1.0 }),
  belly: POSES.belly,
  rump: pose({ drop: 0.030, back: -0.02, pitch: 0.22, flex: -0.08, neck: -0.20, head: 0.18, fore: [-0.03, 0.04], hind: [-0.035, 0.04], time: 0.45 }), // under a hand: up goes her rump
  knead: pose({ drop: 0.040, back: -0.02, pitch: 0.06, flex: 0.06, neck: -0.05, head: 0.20, fore: [-0.03, 0.03], hind: [-0.03, 0.06], time: 0.5 }),
  stretch: pose({ drop: 0.115, back: -0.11, pitch: 0.44, flex: -0.20, neck: -0.55, head: -0.30, fore: [-0.03, 0.27], hind: [-0.04, -0.04], time: 0.8 }),
  arch: pose({ drop: -0.065, pitch: 0.02, flex: 0.36, neck: -0.45, head: 0.10, fore: [-0.03, -0.05], hind: [-0.04, 0.09], time: 0.22 }),
  peer: pose({ drop: 0.030, back: 0.03, pitch: 0.16, neck: 0.22, head: 0.12, fore: [-0.035, 0.0], hind: [-0.045, 0.02], time: 0.3 }), // looking over an edge
  size: pose({ drop: 0.050, back: -0.02, pitch: -0.08, neck: 0.0, fore: [-0.035, 0], hind: [-0.045, 0.03], time: 0.3 }), // taking the measure of a landing
  crouch: pose({ drop: 0.180, back: -0.05, pitch: -0.20, flex: 0.20, neck: -0.10, head: 0.02, fore: [-0.04, -0.03], hind: [-0.07, 0.085], time: 0.28 }), // hind paws set together under her
  crouchDown: pose({ drop: 0.140, back: -0.02, pitch: 0.18, flex: 0.10, neck: 0.10, head: 0.05, fore: [-0.04, 0], hind: [-0.07, 0.08], time: 0.3 }),
};
// stride time and share of it on the ground, by speed: a cat's steps are long, slow and soft
const TEMPO = [[0.1, 1.05, 0.76], [0.6, 0.98, 0.68], [1.0, 0.92, 0.62], [1.45, 0.72, 0.54], [2.0, 0.60, 0.46], [3.4, 0.54, 0.40], [5, 0.46, 0.33], [7, 0.40, 0.27]];

/** Legs folded or laid somewhere: the way each bone points, out from her, up, ahead. [upper, lower, foot, toes], and how far it is taken from where the paw would stand. */
const FOLD = {
  loaf: { fore: [[0.10, -0.42, -1], [-0.34, -0.22, 1], [-0.75, -0.15, -0.25], [-0.6, -0.1, -0.6]], hind: [[0.30, -0.45, 0.85], [0.10, -0.14, -1], [-0.05, 0.02, 1], [-0.1, -0.05, 1]] },
  lie: { fore: [[0.10, -0.72, -0.70], [-0.20, -0.20, 1], [-0.05, -0.22, 1], [0, -0.05, 1]], hind: [[0.30, -0.45, 0.85], [0.10, -0.14, -1], [-0.05, 0.02, 1], [-0.1, -0.05, 1]] },
};

/** Her tail, link by link: how far each is raised from lying straight back, and turned to the side (rad). hold: how firmly she holds it so. */
const TAILS = {
  up: { lift: [1.05, 1.30, 1.45, 1.52, 1.62, 1.95, 2.45, 2.95], turn: [0, 0, 0, 0, 0, 0, 0, 0], hold: 34 }, // content: straight up with a hook at the tip
  low: { lift: [-0.45, -0.55, -0.42, -0.28, -0.14, 0.02, 0.18, 0.34], turn: [0, 0, 0, 0, 0, 0, 0, 0], hold: 16 },
  wrap: { lift: [-0.9, -0.8, -0.45, -0.2, -0.1, -0.05, 0, 0], turn: [1.5, 1.6, 1.9, 2.4, 2.85, 3.15, 3.4, 3.75], hold: 24 }, // round her side to her feet
  along: { lift: [-0.8, -0.7, -0.4, -0.2, -0.1, -0.05, 0, 0], turn: [0.1, 0.15, 0.15, 0.2, 0.25, 0.3, 0.4, 0.55], hold: 14 }, // lying out behind
  hang: { lift: [-0.3, -0.1, -0.1, -0.3, -1.15, -1.55, -1.57, -1.57], turn: [1.45, 1.57, 1.57, 1.57, 1.57, 1.57, 1.57, 1.57], hold: 26 },
  poof: { lift: [1.2, 1.45, 1.5, 1.35, 1.0, 0.55, 0.15, -0.2], turn: [0, 0, 0, 0, 0, 0, 0, 0], hold: 40 },
  air: { lift: [0.10, 0.12, 0.10, 0.08, 0.10, 0.14, 0.20, 0.30], turn: [0, 0, 0, 0, 0, 0, 0, 0], hold: 14 },
};

const SWING = 14; // rad/s
class CatTail extends Tail {
  constructor(cat, coat) {
    super(cat, coat);
    this.lift = TAILS.up.lift.slice(); this.side = TAILS.up.turn.slice(); this.hold = 30; this.lies = this.names.map(() => V()); this.roll = this.names.map(() => Q());
  }
  update(cat, dt) {
    const { names, long, now, old, thick } = this, n = names.length, { q, p, off, root } = cat, T = TAILS[cat.tailIs], walk = cat.going ? 1 : 0;
    const base = a1.copy(off.tail1).applyQuaternion(q.pelvis).add(p.pelvis).applyQuaternion(root.quaternion).add(root.position);
    const fresh = cat.fresh || this.fresh, steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps, k = fresh ? 1 : ease(dt, 4.5); this.fresh = false;
    for (let i = 0; i < n; i++) { const t = Math.min(i, T.lift.length - 1); this.lift[i] += (T.lift[t] - this.lift[i]) * k; this.side[i] += (T.turn[t] - this.side[i]) * k; }
    this.hold += (T.hold - this.hold) * k;
    const gone = a5.copy(base).sub(this.base ??= base.clone()).multiplyScalar(fresh ? 0 : 0.92); this.base.copy(base);
    for (const P of now) P.add(gone); for (const P of old) P.add(gone);
    const hips = q1.copy(root.quaternion).multiply(q.pelvis), flat = q3.setFromAxisAngle(Y, cat.yaw);
    for (let s = 0; s < steps; s++) {
      let from = base;
      for (let i = 0; i < n; i++) {
        const P = now[i], O = old[i], u = (i + 0.5) / n;
        const low = cat.tailIs === 'low', sway = (low ? 0.55 * walk + 0.12 : cat.tailIs === 'up' ? 0.10 : cat.tailIs === 'wrap' || cat.tailIs === 'along' ? 0.16 * soft(u, 0.6, 1) : 0) * Math.sin(low ? cat.phase * 2 * PI - i * 0.5 : cat.clock * 2.1 - i * 0.6) * u;
        const lift = this.lift[i] + cat.flick * soft(u, 0.55, 1), turn = this.side[i] * cat.tailSide + sway;
        // a raised or trailing tail goes with her hips; one laid on the ground lies in the world, not on the slope of her back
        const want = a2.set(Math.sin(turn) * Math.cos(lift), Math.sin(lift), -Math.cos(turn) * Math.cos(lift)).applyQuaternion(cat.tailIs === 'wrap' || cat.tailIs === 'along' || cat.tailIs === 'hang' ? flat : hips);
        const goal = a3.copy(from).addScaledVector(want, long[i]);
        if (fresh) { P.copy(goal); O.copy(goal); }
        else {
          a4.copy(P).sub(O).multiplyScalar(Math.exp(-h * 11)); O.copy(P); P.add(a4); P.y -= G * h * h;
          P.lerp(goal, ease(h, this.hold * lerp(1, 0.55, u)));
        }
        const d = a4.copy(P).sub(from).normalize(), ground = cat.under(from.x + d.x * long[i], from.z + d.z * long[i], Math.max(P.y, from.y - long[i])) + Math.max(thick[i], 0.008);
        const least = (ground - from.y) / long[i];
        if (d.y < least) { // it lies along the surface, or climbs back out of it as steeply as it has to
          const y = Math.min(least, 0.97), f = Math.hypot(d.x, d.z), c = Math.sqrt(1 - y * y);
          if (f > 1e-5) { d.x *= c / f; d.z *= c / f; } else { d.x = -Math.sin(cat.yaw) * c; d.z = -Math.cos(cat.yaw) * c; }
          d.y = y;
        }
        P.copy(from).addScaledVector(d, long[i]);
        if (cat.tailIs === 'wrap') { // round her, not through her
          const sin = Math.sin(cat.yaw), cos = Math.cos(cat.yaw), dx = P.x - root.position.x, dz = P.z - root.position.z, ax = dx * cos - dz * sin, az = dx * sin + dz * cos;
          if (az > -0.45 && az < 0.21) { const out = (0.215 - ax * cat.tailSide) * soft(az, -0.45, -0.33) * Math.min(1, h * 30); if (out > 0) { P.x += cos * out * cat.tailSide; P.z -= sin * out * cat.tailSide; d.copy(P).sub(from).normalize(); P.copy(from).addScaledVector(d, long[i]); } }
        }
        const J = cat.jump; // dropping off a ledge, it slides off the top after her and never back under it
        if (J?.down && cat.jumping) {
          const sin = Math.sin(J.yaw), cos = Math.cos(J.yaw), at = (P.x - J.ox) * sin + (P.z - J.oz) * cos, r = Math.max(thick[i], 0.008);
          if (at < J.e0 + r && P.y < J.y0 + r) { if (J.y0 + r - P.y < J.e0 + r - at) P.y = J.y0 + r; else { P.x += sin * (J.e0 + r - at); P.z += cos * (J.e0 + r - at); } }
        }
        // the floor, an edge or her side may want it somewhere else all at once: it gets there as fast as a tail swings, no faster
        const lies = this.lies[i], d1 = a4.copy(P).sub(from).normalize(), turned1 = fresh ? 0 : lies.angleTo(d1);
        if (turned1 > h * SWING) { d1.lerpVectors(lies, d1, (h * SWING) / turned1).normalize(); P.copy(from).addScaledVector(d1, long[i]); }
        lies.copy(d1);
        from = P;
      }
    }
    const inv = q2.copy(root.quaternion).invert(), parent = this.turn.copy(q.pelvis);
    let from = base;
    for (let i = 0; i < n; i++) {
      const dir = a2.copy(now[i]).sub(from).applyQuaternion(inv).normalize(), was = a3.copy(this.way[i]).applyQuaternion(parent);
      const turned = q3.setFromUnitVectors(was, dir).multiply(parent);
      // wrapped round her it points right back against her hips, where that way of turning it rolls it over in one frame:
      // so each link turns on from how it lay the frame before, and only eases toward the other
      const held = this.roll[i];
      if (!fresh) { a3.copy(this.way[i]).applyQuaternion(held); const on = q4.setFromUnitVectors(a3, dir).multiply(held); turned.copy(on.angleTo(turned) < 2 ? on.slerp(turned, ease(dt, 3)) : on); }
      held.copy(turned);
      cat.bones[names[i]].quaternion.copy(q1.copy(parent).invert().multiply(turned));
      parent.copy(turned); from = now[i];
    }
  }
}

export class CatBody extends Body {
  /** pet: what loadPet('mommy', { scale }) gave. floor: see above. */
  constructor(pet, floor, size = pet.scale ?? 1) {
    const h = { top: 0, cat: null };
    // beside her a drop does not pull her down: she is on the ledge or she is not. In a jump the floor is the floor.
    super(pet, (x, z) => { const y = floor(x, z, h.top); return y < h.top - 0.06 && !h.cat?.jumping ? h.top : y; }, size);
    h.cat = this; this.stood = h; this.floor = floor;
    this.poses = CAT_POSES; this.haunch = 0; // she turns about her middle, as she must on a ledge
    this.plump = 1.7; this.firm = 0.003; this.knuckle = 0; this.limber = true; // limber: see Body.two // the dogs' way round thick wrists picks a new fold from one frame to the next
    this.limbs = this.legs.map((l) => l.names.filter(Boolean).map((n) => ({ bone: pet.bones[n], was: null }))); // her legs are thick: what a hanging one rests on is that much farther out
    this.b1 = Q().setFromEuler(e1.set(-0.30, 0.10, 0)); this.b2 = Q().setFromEuler(e1.set(-0.42, 0.16, -0.10)); this.tempo = TEMPO; this.nodding = 0.12;
    this.tailIs = 'up'; this.tailSide = 1; this.flick = 0; this.lead = 1;
    if (this.tail) this.tail = new CatTail(this, pet.coat);
    this.jump = null; this.doing = null; this.wasStill = 0; this.shutting = 0; this.slow = 0; this.ears = [0, 0]; this.belly = { v: 0, d: 0 }; this.content = 1; // content: her tail is up (over 0.5) when she walks
    this.folds = { loaf: 0, lie: 0, hang: 0 }; this.lids = this.heard = this.flat = this.air3 = 0; this.thickTail = 1; this.dtNow = 0.016; this.hf = {}; this.hb = {}; this.purring = false; this.gazeAt = V(); this.doubt = 0.05; this.balk = false;
    this.onLand = null; this.onMisjudge = null; this.pinch = 0; this.cross = 0; // pinch: paws drawn in for a thin ledge (her units); cross: ears back
    const L = this.legs; this.reachOf = L.map((l) => (l.k ? l.long : l.long + l.ankle.distanceTo(l.toe)));
  }

  home(l, out, ahead = 0) {
    const x = l.home.x; l.home.x -= this.pinch * l.s; super.home(l, out, ahead); l.home.x = x;
    this.footing?.(out, this.size); // turning on something thin, a paw still comes down on it and not beside it
    return out;
  }

  /** The height of what she stands on (scene meters). */
  get top() { return this.stood.top; }
  set top(y) { this.stood.top = y; }
  /** The floor in her own units, as seen from height y. */
  under(x, z, y) { const s = this.size; return this.floor(x * s, z * s, y * s + 0.02) / s; }

  put(x, z, yaw, y = 0) {
    this.top = this.floor(x, z, y); this.jump = null; this.doing = null;
    for (const l of this.legs) l.act = 0;
    super.put(x, z, yaw);
  }
  shift(dx, dz) {
    super.shift(dx, dz);
    const J = this.jump; if (J) { const s = this.size; J.ox += dx / s; J.oz += dz / s; J.to.x += dx; J.to.z += dz; }
    this.gazeAt.x += dx; this.gazeAt.z += dz;
  }

  // ---------------------------------------------------------------- what the mind asks for and reads
  get aloft() { const P = this.jump?.phase; return P === 'push' || P === 'fly'; }
  /** From the first reach to the last paw down: the jump has her, not the floor. */
  get jumping() { const P = this.jump?.phase; return P === 'over' || P === 'push' || P === 'fly' || P === 'land'; }
  get busy() { return !!this.jump || !!this.doing; }
  /** Settled: sitting or lying, and still. */
  get resting() { return !this.busy && !this.going && RESTS.has(this.pose) && this.wasStill > 1.2; }

  /** stand, sit, loaf, lie, drape, side, belly, stretch, arch, knead. side: 1 her left, -1 her right (which way she lies, hangs over, or wraps her tail). */
  set(name, side) {
    if (!CAT_POSES[name] || this.jump) return false;
    if (side) this.side = this.tailSide = side;
    this.pose = name;
    return true;
  }

  /**
   * Jumps from where she stands. target: { x, y, z, yaw }: where her middle is to be, the height of that surface, and
   * the way to face after. She turns to it, judges it, crouches and goes. false: she will not (too far, too high, or
   * something is in the way): this.refused says why: far (over 1.6 m), high (1.2), deep (1.6), near, blocked (stand
   * farther from the lip: 0.3 m for a high one), back (to go down, stand within 0.4 m of the lip).
   */
  leap(target) {
    if (this.jump) return false;
    const dx = target.x - this.place.x, dz = target.z - this.place.z, far = Math.hypot(dx, dz), up = target.y - this.top;
    this.refused = far > 1.6 ? 'far' : up > 1.2 ? 'high' : up < -1.6 ? 'deep' : far < 0.12 ? 'near' : null;
    if (this.refused) return false;
    const s = this.size, J = { to: { x: target.x, y: target.y, z: target.z, yaw: target.yaw ?? Math.atan2(dx, dz) }, yaw: Math.atan2(dx, dz), D: far / s, y0: this.top / s, y1: target.y / s, up: up > 0.15, down: up < -0.15, ox: this.place.x / s, oz: this.place.z / s, phase: 'turn', t: 0, look: clamp(0.4 + Math.abs(up) * 0.45 + far * 0.2 + R() * 0.2, 0.4, 1.2) };
    this.edges(J);
    if (J.down && J.e0 * s > 0.42) { this.refused = 'back'; return false; } // she has to be at the lip to look over it
    if (!this.plan(J, { y: J.y0 + 0.30, z: this.mid.z, pitch: -0.16 })) { this.refused = 'blocked'; return false; }
    this.jump = J; this.doing = null; this.pose = 'stand';
    return true;
  }
  /** The next jump she thinks better of, at the last moment (or this one, if she is still getting ready). */
  misjudge() { this.balk = true; }

  /** wash, flank, knead, stretch, swat, arch, look, blink, ear, sleep, for so many real seconds. at: a scene point, for look, ear and swat. */
  act(name, seconds, at) {
    if (this.jump) return false;
    if (at) this.gazeAt.copy(at);
    if (name === 'blink') { this.slow = 1e-6; return true; }
    if (name === 'ear') { const a = near(Math.atan2(this.gazeAt.x - this.place.x, this.gazeAt.z - this.place.z) - this.yaw); this.ears = [seconds ?? 1.2, clamp(a, -1.3, 1.3)]; return true; }
    if (name === 'wash' || name === 'flank' || name === 'swat') { this.pose = 'sit'; this.lead = this.side; }
    else if (name === 'knead') this.pose = 'knead';
    else if (name === 'stretch') this.pose = 'stretch';
    else if (name === 'arch') this.pose = 'arch';
    else if (name === 'sleep') { if (!SLEEPS.has(this.pose)) this.pose = 'loaf'; }
    this.doing = { name, t: 0, long: seconds ?? { wash: 8, flank: 5, knead: 10, stretch: 4.5, swat: 0.8, arch: 3, look: 3, sleep: 30 }[name] ?? 3 };
    return true;
  }

  // ---------------------------------------------------------------- each frame
  update(dt, speed = 0, spin = 0) {
    const real = dt;
    if (this.jump) [speed, spin] = this.ready(real);
    else if (this.doing) speed = spin = 0;
    else if (speed > 0 || spin) { if (!UP.has(this.pose)) { this.pose = 'stand'; speed = spin = 0; } else speed = Math.min(speed, 2.2); }
    if (speed > 0 && !this.jump) { // she does not walk off a ledge: that is a jump
      const d = 0.20 + speed * 0.15, x = this.place.x + Math.sin(this.yaw) * d, z = this.place.z + Math.cos(this.yaw) * d;
      if (this.floor(x, z, this.top) < this.top - 0.08) speed = 0;
    }
    this.acting(real); this.dtNow = real;
    // on her side her head lies on in line with her; on her back she looks up at whoever it is
    const on = this.pose === 'side';
    let ny = 0, np = 0; // lying on her side she still turns her head to see
    if (on && this.look && this.shutting < 0.8) {
      const d = a1.copy(this.look).sub(this.headAt).applyQuaternion(q1.copy(this.root.quaternion).multiply(this.q.chest).invert());
      if (d.z > -0.2 * d.length()) { ny = clamp(Math.atan2(d.x, Math.max(d.z, 0.05)), -0.75, 0.75); np = clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.45, 0.45); } // what is behind her she lets be
    }
    if (on) { this.b1.slerp(q1.setFromEuler(e1.set(0.05 + np * 0.45, ny * 0.45, 0, 'YXZ')), ease(real, 5)); this.b2.slerp(q1.setFromEuler(e1.set(0.10 + np * 0.9, ny * 0.95, 0, 'YXZ')), ease(real, 5)); e1.order = 'XYZ'; }
    else { this.b1.slerp(q1.setFromEuler(e1.set(-0.30, 0.10, 0)), ease(real, 3)); this.b2.slerp(q1.setFromEuler(e1.set(-0.42, 0.16, -0.10)), ease(real, 3)); }
    const F = this.folds, P = this.jump ? 'stand' : this.pose, settled = this.s.drop.v > 0.12 * this.k.h ? 1 : 0;
    F.loaf += ((P === 'loaf' ? settled : 0) - F.loaf) * ease(real, 3.2); F.lie += ((P === 'lie' || P === 'drape' ? settled : 0) - F.lie) * ease(real, 3.2); F.hang += ((P === 'drape' ? settled : 0) - F.hang) * ease(real, 1.8);
    this.tail && (this.tailIs = this.wantTail(speed));
    super.update(dt, speed, spin);
    if (!this.jump) { const y = this.floor(this.place.x, this.place.z, this.top); if (y > this.top - 0.06) this.top = y; }
    this.wasStill = this.going || this.jump ? 0 : this.wasStill + real;
  }

  wantTail(speed) {
    const P = this.pose, J = this.jump;
    if (P === 'arch') return 'poof';
    if (J) return this.aloft ? 'air' : 'low';
    if (P === 'sit' || P === 'loaf' || P === 'knead') return P === 'knead' ? 'up' : 'wrap';
    if (P === 'drape') return 'hang';
    if (P === 'lie' || P === 'side' || P === 'belly') return 'along';
    if (P === 'stretch') return 'up';
    return this.content > 0.5 && speed < 1.0 ? 'up' : 'low';
  }

  // ---------------------------------------------------------------- the jump
  /** Where the floor she leaves ends, and where the box she goes onto begins, along the way (her own units). */
  edges(J) {
    const sin = Math.sin(J.yaw), cos = Math.cos(J.yaw), at = (s, y) => this.under(J.ox + sin * s, J.oz + cos * s, y);
    J.e0 = null; J.e1 = null;
    for (let s = 0; s <= J.D + 0.01; s += 0.015) {
      if (J.e0 === null && !J.up && at(s, J.y0) < J.y0 - 0.1) J.e0 = s;
      if (J.e1 === null && J.up && at(s, J.y1) > J.y1 - 0.05) J.e1 = s;
    }
    if (J.down && J.e0 === null) J.e0 = J.D * 0.3;
    if (J.up && J.e1 === null) J.e1 = J.D * 0.7;
  }

  /** The arc: from her crouch (c: middle height and pitch) through the push to the flight that ends at the landing. */
  plan(J, c) {
    const s = this.size, pace = this.pace, stand = this.mid.y;
    J.c0 = { y: c.y, s: c.z, pitch: c.pitch };
    const tau = J.tau = 0.07 / pace, y2 = J.y2 = J.y1 + stand - (J.down ? 0.0 : 0.035), end = J.D + this.mid.z;
    let tp = 0.14 / pace, vy = 3, vx = 1, T = 0.5, y1 = c.y, s1 = c.z, apex = 0;
    for (let i = 0; i < 12; i++) {
      apex = J.up ? Math.max(y2 + 0.09 + (J.tall ?? 0), y1 + 0.05) : J.down ? y1 + 0.035 : Math.max(y1, y2) + 0.14 + 0.05 * J.D;
      vy = Math.sqrt(2 * G * Math.max(0.005, apex - y1)); T = vy / G + Math.sqrt(2 * Math.max(0.005, apex - y2) / G);
      vx = Math.max(0, (end - c.z) / (T + tau + tp / 2));
      tp = 0.18 / pace; // the whole push: longer and her hocks would have to snap open
      y1 = c.y + vy * tp / 2; s1 = c.z + vx * tp / 2;
    }
    Object.assign(J, { tp, vy, vx, T, py: y1, ps: s1, s2: s1 + vx * T, apex });
    if (vy * pace > 5.2 || vx * pace > 3.6) return false;
    // the front of her and her belly must clear the lip of what she jumps onto
    if (J.up) for (let t = 0; t <= T; t += T / 40) {
      const front = s1 + vx * t + 0.30, y = y1 + vy * t - G * t * t / 2;
      if (front > J.e1 && s1 + vx * t - 0.12 < J.e1 && y - 0.20 < J.y1 && front - J.e1 > 0.04 + 0.5 * clamp((y - J.y1) / 0.2, 0, 1)) {
        if ((J.tall ?? 0) < 0.34) { J.tall = (J.tall ?? 0) + 0.04; return this.plan(J, c); }
        return false;
      }
    }
    return true;
  }

  /** Before she leaves the ground: turning, judging, crouching. Returns [speed, spin] for her legs. */
  ready(dt) {
    const J = this.jump, s = this.size;
    if (this.aloft || J.phase === 'land') return NONE;
    J.t += dt;
    const x = J.to.x, z = J.to.z;
    if (J.phase === 'turn') {
      const off = near(J.yaw - this.yaw);
      this.gazeAt.set(x, J.to.y, z); this.look = this.gazeAt;
      if (Math.abs(off) < 0.07 && !this.going) { J.phase = 'judge'; J.t = 0; this.pose = J.down ? 'peer' : 'size'; }
      return go(0, clamp(off * 5, -3, 3));
    }
    if (J.phase === 'judge') { // the head dips and rises while she measures it
      const u = J.t / J.look, bob = Math.sin(u * PI * 2 * Math.max(1, Math.round(J.look * 1.8))) * Math.sin(PI * clamp(u, 0, 1));
      this.gazeAt.set(x, J.to.y + bob * 0.11, z); this.look = this.gazeAt;
      if (u >= 1) { J.phase = 'crouch'; J.t = 0; this.pose = J.down ? 'crouchDown' : 'crouch'; J.wait = 0.55 + R() * 0.25; J.not = this.balk || R() < this.doubt; this.balk = false; }
      return NONE;
    }
    if (J.phase === 'crouch') {
      this.gazeAt.set(x, J.to.y + 0.03, z); this.look = this.gazeAt;
      const wiggle = J.down ? 0 : soft(J.t, 0.25, 0.4) * (1 - soft(J.t, J.wait - 0.12, J.wait));
      this.wiggle += (wiggle * 0.55 - this.wiggle) * ease(dt, 20);
      const set = this.legs.every((l) => l.down && !l.step);
      if (J.t >= J.wait && set && (J.not || this.balk)) { this.jump = null; this.balk = false; this.wiggle = 0; this.pose = 'stand'; this.onMisjudge?.(); return NONE; }
      if (J.t >= J.wait && set && !this.going) { if (J.down) this.over(J); else this.push0(J); this.wiggle = 0; }
      return NONE;
    }
    if (J.phase === 'turnEnd') {
      const off = near(J.to.yaw - this.yaw);
      if (Math.abs(off) < 0.08 || J.t > 4) { this.jump = null; return NONE; }
      return go(0, clamp(off * 4, -2.5, 2.5));
    }
    return NONE;
  }

  /** Where her middle is now, and how she is pitched: what the legs' trunk has made of her. */
  whereNow() {
    const q = this.q, pitch = (2 * Math.asin(clamp(q.spine1.x, -1, 1)) + 2 * Math.asin(clamp(q.spine2.x, -1, 1))) / 2;
    const c = a1.copy(this.rest.spine2).sub(this.mid).applyAxisAngle(X, pitch).negate().add(this.p.spine2);
    const root = this.root.position;
    return { y: root.y + c.y, z: c.z + this.rootBack(), pitch, flex: this.s.flex.v };
  }
  /** How far along the jump's way her root already is. */
  rootBack() { const J = this.jump, x = this.root.position.x - J.ox, z = this.root.position.z - J.oz; return x * Math.sin(J.yaw) + z * Math.cos(J.yaw); }

  /** Takes over the paws and the trunk from here. */
  take(J) {
    // from where she has turned to: getting there may have moved her a little
    const s = this.size, dx = J.to.x - this.place.x, dz = J.to.z - this.place.z;
    J.ox = this.place.x / s; J.oz = this.place.z / s; J.yaw = Math.atan2(dx, dz); J.D = Math.hypot(dx, dz) / s; this.edges(J);
    this.yaw = J.yaw; J.now = this.whereNow(); J.flex = J.now.flex;
    this.going = false; this.velocity.set(0, 0, 0); this.speed = this.spin = this.across = 0;
    const sin = Math.sin(J.yaw), cos = Math.cos(J.yaw);
    J.paws = this.legs.map((l) => {
      const dx = l.at.x - J.ox, dz = l.at.z - J.oz;
      const P = { x: dx * cos - dz * sin, s: dx * sin + dz * cos, y: l.at.y, on: true, rel: V(), from: V(), land: V() };
      l.down = true; l.step = null; l.free = 0; l.lift = 0; l.air = 0; l.act = 0;
      return P;
    });
    J.t = 0;
  }
  push0(J) {
    this.take(J);
    if (!this.plan(J, { y: J.now.y, z: J.now.z, pitch: J.now.pitch })) this.plan(J, { y: J.y0 + 0.28, z: J.now.z, pitch: J.now.pitch });
    J.phase = 'push';
    J.pitch1 = -clamp(Math.atan2(J.vy, J.vx + 0.6) * 0.95, 0.12, 1.02);
  }
  /** Going down: first she lets her forepaws reach down the side. */
  over(J) {
    this.take(J);
    J.phase = 'over'; J.long = 0.75 / this.pace;
    J.from = { ...J.now };
    const e = J.e0, drop = Math.min(0.16, (J.y0 - J.y1) * 0.5);
    J.hang = { y: J.y0 - drop, s: e + 0.19 };
    // her middle goes out to the edge and down, her chest over it, the hind paws where they are
    J.lean = { y: J.y0 + 0.35, s: clamp(e - 0.11, J.from.z, J.from.z + 0.16), pitch: clamp(0.30 + drop * 1.2, 0.3, 0.6) };
  }

  carry(dt, speed, spin) {
    const J = this.jump;
    if (J && (J.phase === 'over' || J.phase === 'push' || J.phase === 'fly' || J.phase === 'land')) return;
    super.carry(dt, speed, spin);
  }
  walk(dt) {
    const J = this.jump;
    if (J && (J.phase === 'over' || J.phase === 'push' || J.phase === 'fly' || J.phase === 'land')) return; // trunk() moves the paws: they depend on where she is
    if (this.holding) return; // an act has a paw
    super.walk(dt);
  }

  // long soft steps: she does not snap her wrists up as a dog does
  swing(l, w, long, half, high) { super.swing(l, w, long, half, high * 0.8); l.air *= 0.45; }
  fly(l, w, high) { super.fly(l, w, high); l.air *= 0.45; }

  trunk(dt) {
    const J = this.jump;
    if (!J || !(J.phase === 'over' || J.phase === 'push' || J.phase === 'fly' || J.phase === 'land')) return super.trunk(dt);
    const N = J.now, stand = this.mid.y;
    J.t += dt;
    if (J.phase === 'over') {
      const u = clamp(J.t / J.long, 0, 1), a = soft(u, 0, 0.8), b = soft(u, 0.1, 0.9);
      N.y = lerp(J.from.y, J.lean.y, b); N.z = lerp(J.from.z, J.lean.s, a); N.pitch = lerp(J.from.pitch, J.lean.pitch, soft(u, 0.15, 1)); J.flex = lerp(J.from.flex, 0.02, a);
      // one forepaw and then the other: up, out past the lip, and down the face of it
      for (let i = 2; i < 4; i++) {
        const P = J.paws[i], k = soft(u, i === 2 ? 0.05 : 0.2, i === 2 ? 0.8 : 0.95);
        if (k <= 0) continue;
        if (P.on) { P.from.set(P.x, P.y, P.s); this.release(J, i); }
        const out = soft(k, 0, 0.6), down = soft(k, 0.45, 1);
        P.s = lerp(P.from.z, J.hang.s + (i === 2 ? 0.02 : -0.0), out); P.y = lerp(P.from.y, J.hang.y, down) + 0.07 * Math.sin(PI * clamp(k / 0.75, 0, 1));
        this.clear(J, P, dt);
      }
      this.place3(J, dt);
      if (J.t >= J.long + 0.08) {
        const c = { y: N.y, z: N.z, pitch: N.pitch };
        this.plan(J, c); J.tp = 0.16 / this.pace; J.py = c.y + J.vy * J.tp / 2; J.T = J.vy / G + Math.sqrt(2 * Math.max(0.005, J.apex - J.y2) / G); J.vx = (J.D + this.mid.z - c.z) / (J.T + J.tau + J.tp / 2); J.ps = c.z + J.vx * J.tp / 2; J.s2 = J.ps + J.vx * J.T;
        J.phase = 'push'; J.t = 0; J.pitch1 = c.pitch + 0.06;
        for (let i = 2; i < 4; i++) this.release(J, i); // held to her from where they hang
      }
    } else if (J.phase === 'push') { // even acceleration from rest to the take-off speed, the hind paws planted
      const t = Math.min(J.t, J.tp), k = (t * t) / (2 * J.tp), u = t / J.tp;
      N.y = J.c0.y + J.vy * k; N.z = J.c0.s + J.vx * k; N.pitch = lerp(J.c0.pitch, J.pitch1, u * u * (3 - 2 * u)); J.flex = lerp(J.flex, J.down ? 0.02 : -0.04, ease(dt, 14));
      for (let i = 2; i < 4; i++) { // the fore paws come off first and are drawn up to her chest
        const P = J.paws[i];
        if (u > (i === 2 ? 0.12 : 0.22) && P.on) this.release(J, i);
        if (!P.on) { this.fold(J, i, J.down ? DOWN0 : TUCK, dt, 20); this.clear(J, P, dt); }
      }
      for (let i = 0; i < 2; i++) { const P = J.paws[i]; if (P.on && this.stretchedTo(J, i) > 0.93) this.release(J, i); if (!P.on) { this.fold(J, i, TRAIL, dt, 14); this.clear(J, P, dt); } }
      this.place3(J, dt);
      if (J.t >= J.tp) { J.phase = 'fly'; J.t -= J.tp; for (let i = 0; i < 4; i++) if (J.paws[i].on) this.release(J, i); this.fly3(J, dt, J.t); }
    } else if (J.phase === 'fly') {
      this.fly3(J, dt, J.t);
    } else this.land3(J, dt);
  }

  /** The flight: her middle on its arc, and the paws made ready for where they come down. */
  fly3(J, dt, t) {
    const N = J.now, T = J.T, u = clamp(t / T, 0, 1), over = t >= T;
    if (over) t = T;
    N.y = J.py + J.vy * t - G * t * t / 2; N.z = J.ps + J.vx * t;
    const pitch2 = J.down ? 0.34 : J.up ? -0.14 : 0.08, level = J.up ? soft(u, 0.1, 0.9) : soft(u, 0, 1);
    N.pitch = lerp(J.pitch1, pitch2, level) + (J.down ? 0.12 * Math.sin(PI * u) : 0);
    J.flex = lerp(J.flex, u < 0.45 ? -0.08 : J.down ? 0.08 : 0.17, ease(dt, 9));
    for (let i = 0; i < 4; i++) {
      const P = J.paws[i], fore = i > 1;
      if (P.on) this.release(J, i);
      // held to her: forepaws tucked, then reaching; hind paws trailing, then drawn up under her
      const tuck = fore ? (J.down ? DOWN1 : u < 0.3 ? TUCKED : REACH) : u < 0.4 ? (J.down ? DROPPING : TRAILING) : DRAWN;
      this.fold(J, i, tuck, dt, 16);
      this.spot(J, i, P.land);
      const w = fore ? soft(u, 0.55, 1) : soft(u, 0.78, 1.18);
      // jumping up, a paw goes up first and then over, clear of the lip
      const rise = J.up ? soft(u, fore ? 0.3 : 0.55, fore ? 0.65 : 0.9) : w, over = J.up && fore ? 0.085 * Math.sin(PI * soft(u, 0.45, 1)) : 0;
      if (w > 0 || rise > 0) { P.x = lerp(P.x, P.land.x, w); P.y = lerp(P.y, P.land.y + (fore ? over : 0.06), rise); P.s = lerp(P.s, P.land.z, w); }
      this.clear(J, P, dt);
    }
    this.place3(J, dt);
    if (over) {
      for (let i = 2; i < 4; i++) this.plant(J, i);
      J.phase = 'land'; J.t = J.t - J.T; J.vland = G * J.T - J.vy;
      J.y = N.y; J.pitch2 = N.pitch;
      J.w = Math.max(12, Math.max(0, J.vland) / (2.72 * (J.down ? 0.17 : 0.05)));
      this.onLand?.(Math.hypot(J.vx, J.vland) * this.pace);
    }
  }

  /** She gives in shoulders and back, and is up again. */
  land3(J, dt) {
    const N = J.now, t = J.t, w = J.w, rest = J.y1 + this.mid.y, a = J.y2 - rest, b = -J.vland + w * a, e = Math.exp(-w * t);
    N.y = rest + (a + b * t) * e;
    N.z = J.s2 + J.vx * J.tau * (1 - Math.exp(-t / J.tau));
    const settle = soft(t, 0.03, 0.4);
    N.pitch = J.pitch2 * (1 - settle) + (J.down ? 0.05 : 0.0) * Math.sin(PI * clamp(t / 0.3, 0, 1));
    J.flex = lerp(J.flex, t < 0.14 ? 0.18 : 0, ease(dt, 11));
    const late = 0.085 / this.pace;
    for (let i = 0; i < 2; i++) {
      const P = J.paws[i];
      if (P.on) continue;
      const u = clamp(t / (late * (i ? 1.25 : 1)), 0, 1);
      this.spot(J, i, P.land);
      this.fold(J, i, DRAWN, dt, 16);
      const k = soft(0.78 + 0.40 * u, 0.78, 1.18); // goes on from where the flight left off
      P.x = lerp(P.x, P.land.x, k); P.y = lerp(P.y, P.land.y + 0.06 * (1 - u), k); P.s = lerp(P.s, P.land.z, k);
      this.clear(J, P, dt);
      if (u >= 1) this.plant(J, i);
    }
    this.place3(J, dt);
    if (t > 0.55 && J.paws.every((P) => P.on)) this.stand3(J);
  }

  /** Where this paw comes down: under where she will stop, a little gathered, and on the surface. */
  spot(J, i, out) {
    const l = this.legs[i], s = this.s[l.k ? 'fore' : 'hind'];
    let at = J.D + l.home.z + (l.k ? -0.05 : 0.06);
    if (J.up) at = Math.max(at, J.e1 + (l.k ? 0.09 : 0.035));
    return out.set((l.home.x + (s[0].v - this.pinch) * l.s), J.y1, at);
  }

  /** A paw lets go of the ground: from now on it goes with her. */
  release(J, i) {
    const P = J.paws[i]; P.on = false;
    const j = this.joint(J, i, a2), c = Math.cos(J.now.pitch), s = Math.sin(J.now.pitch), y = P.y - j.y, z = P.s - j.z;
    P.rel.set(P.x - j.x, y * c + z * s, z * c - y * s);
    const l = this.legs[i]; l.down = false; this.local(l.at, l.rel);
  }
  /** A paw held to her: eased toward [out, up, ahead] of its shoulder or hip, in the frame of her trunk. */
  fold(J, i, to, dt, rate) {
    const P = J.paws[i], l = this.legs[i], k = ease(dt, rate);
    P.rel.x += (-0.03 * l.s + to[0] - P.rel.x) * k; P.rel.y += (to[1] - P.rel.y) * k; P.rel.z += (to[2] - P.rel.z) * k;
    const j = this.joint(J, i, a2), c = Math.cos(J.now.pitch), s = Math.sin(J.now.pitch);
    P.x = j.x + P.rel.x; P.y = j.y + P.rel.y * c - P.rel.z * s; P.s = j.z + P.rel.z * c + P.rel.y * s;
  }
  /** The shoulder or hip of leg i: x out, y up, z along the jump (her own units). */
  joint(J, i, out) {
    const l = this.legs[i], N = J.now, r = this.rest, t = l.top;
    return out.set(t.x, 0, 0).add(a3.set(0, t.y - this.mid.y, t.z - this.mid.z).applyAxisAngle(X, N.pitch)).add(a3.set(0, N.y, N.z));
  }
  /** How nearly straight leg i would have to be to keep its paw where it is. */
  stretchedTo(J, i) {
    const P = J.paws[i], l = this.legs[i], j = this.joint(J, i, a2);
    return Math.hypot(P.x - j.x, P.y + l.toe.y - j.y, P.s - j.z) / this.reachOf[i];
  }
  /** Nothing goes into the box she leaves or the one she lands on: a paw that would is taken round its edge. */
  clear(J, P, dt = 0) {
    // under the top of a box a paw stays on its own side of the lip; once over, it is let go of no faster than a paw moves
    if (J.up || J.down) {
      const under = 1 - soft(P.y, (J.up ? J.y1 : J.y0) - 0.035, (J.up ? J.y1 : J.y0) - 0.002), need = under * Math.max(0, J.up ? P.s - (J.e1 - 0.075) : J.e0 + 0.05 - P.s);
      P.held = Math.max(need, (P.held ?? 0) - 2.6 * dt); P.s += J.up ? -P.held : P.held;
    }
    P.y = Math.max(P.y, Math.min(J.y0, J.y1));
  }
  plant(J, i) {
    const P = J.paws[i], l = this.legs[i];
    this.spot(J, i, P.land);
    P.x = P.land.x; P.y = P.land.y; P.s = P.land.z; P.on = true;
    l.down = true; l.p = 0;
    this.scene(J, P, l.at);
    this.onPaw?.({ k: l.k, s: l.s, at: l.at.clone().multiplyScalar(this.size) }, 1);
  }
  scene(J, P, out) { const sin = Math.sin(J.yaw), cos = Math.cos(J.yaw); return out.set(J.ox + sin * P.s + cos * P.x, P.y, J.oz + cos * P.s - sin * P.x); }

  /** The trunk laid where the jump has her, and the legs to their paws. */
  place3(J, dt) {
    const N = J.now, { mid } = this, sin = Math.sin(J.yaw), cos = Math.cos(J.yaw);
    const rootS = N.z - mid.z, rootY = N.y - mid.y;
    this.place.set(J.ox + sin * rootS, rootY, J.oz + cos * rootS); this.yaw = J.yaw;
    this.top = (J.phase === 'fly' || J.phase === 'land' ? J.y1 : J.y0) * this.size;
    this.lay(J, 0);
    for (let i = 0; i < 4; i++) {
      const P = J.paws[i], l = this.legs[i];
      // no farther from her than the leg is long
      if (!P.on) { const j = this.joint(J, i, a2), dx = P.x - j.x, dy = P.y + l.toe.y - j.y, dz = P.s - j.z, d = Math.hypot(dx, dy, dz), m = this.reachOf[i] * 0.97; if (d > m) { const k = m / d; P.x = j.x + dx * k; P.y = j.y + dy * k - l.toe.y; P.s = j.z + dz * k; this.clear(J, P); } }
      this.scene(J, P, l.at); l.down = P.on; l.air = P.on ? 0 : i > 1 ? (J.phase === 'fly' ? 1 - soft(J.t / J.T, 0.4, 0.95) : 0.8) : 0.5;
    }
    this.root.position.copy(this.place); this.root.rotation.set(0, this.yaw, 0);
    for (const l of this.legs) this.bend(l, dt);
    // never into what she lands on or leaves
    let up = 0;
    if (J.phase !== 'fly') {
      const F = this.lowest(this.touch.front, this.hf), B = this.lowest(this.touch.rear, this.hb);
      up = Math.max(0, -Math.min(F.gap, B.gap));
      if (up > 0.001) { this.lay(J, up); for (const l of this.legs) this.bend(l, 0); }
    }
  }

  lay(J, dy) {
    const N = J.now, { q, p, rest, mid, off } = this;
    const T = q1.setFromAxisAngle(X, N.pitch), a = a1.set(0, mid.y + dy, mid.z);
    for (let i = 0; i < 4; i++) q[SPINE[i]].copy(T).multiply(q2.setFromAxisAngle(X, J.flex * (i - 1.5)));
    a2.copy(rest.spine2).sub(mid).applyQuaternion(T).add(a); p.spine2.copy(a2);
    p.spine1.copy(a2).sub(a3.copy(off.spine2).applyQuaternion(q.spine1));
    p.pelvis.copy(p.spine1).sub(a3.copy(off.spine1).applyQuaternion(q.pelvis));
    p.chest.copy(a2).add(a3.copy(off.chest).applyQuaternion(q.spine2));
  }

  /** Down and done: her legs have her again, exactly as she is. */
  stand3(J) {
    this.top = J.to.y; this.place.y = J.y1; this.level.h.v = J.y1; this.level.h.d = 0;
    this.level.pitch.v = this.level.pitch.d = this.level.roll.v = this.level.roll.d = this.lean.v = this.lean.d = this.arc.v = this.arc.d = 0;
    const N = J.now, K = this.contact; this.bounce = { y: clamp(N.y - J.y1 - this.mid.y, -0.06, 0.06), v: 0, a: 0, w: 0 };
    K.dy = K.dp = 0; K.up.v = K.up.d = K.tip.v = K.tip.d = 0;
    const S = this.s, P = CAT_POSES.stand;
    for (const k in S) { if (Array.isArray(S[k])) { S[k][0].v = P[k][0] * this.k.wide; S[k][1].v = P[k][1] * this.k.len; S[k][0].d = S[k][1].d = 0; } else { S[k].v = 0; S[k].d = 0; } }
    S.neck.v = P.neck; S.head.v = P.head;
    this.last.copy(this.place); this.phase = 0;
    for (const l of this.legs) { l.down = true; l.step = null; l.free = 0; l.p = 0; l.from.copy(l.at); l.to.copy(l.at); l.air = 0; }
    J.phase = 'turnEnd'; J.t = 0; this.pose = 'stand'; this.look = null;
    this.walk(0);
  }

  // ---------------------------------------------------------------- acts
  acting(dt) {
    const D = this.doing;
    this.holding = false;
    if (this.slow) { this.slow += dt / 1.4; if (this.slow >= 1) this.slow = 0; }
    if (this.ears[0] > 0) this.ears[0] -= dt;
    this.flick = 0; this.purring = false; this.lick = 0; this.shutting = 0;
    for (let i = 2; i < 4; i++) if (this.legs[i].act) this.holding = true; // no step until that paw is down
    if (!D) return;
    D.t += dt;
    const ramp = soft(D.t, 0.0, 0.7) * (1 - soft(D.t, D.long - 0.7, D.long));
    if (D.name === 'look') this.look = this.gazeAt;
    if (D.name === 'knead') { this.purring = true; this.shutting = 0.6 * ramp; this.holding = D.t > 0.8 && D.t < D.long; }
    if (D.name === 'sleep') { this.shutting = soft(D.t, 0.5, 2.5); this.nod(0, 0.35, 0.02); } // her chin sinks
    if (D.name === 'flank') this.nod(0.22 * this.side, -0.02, 0.06 + 0.012 * Math.sin(D.t * 8.5));
    if (D.name === 'wash') this.nod(0.03 * this.lead, 0.32, D.t % 2.6 < 2 ? 0.07 : 0.14); // down to meet the paw
    if (D.name === 'wash' || D.name === 'flank' || D.name === 'swat') this.holding = D.t > 0.9;
    if (D.name === 'wash') { const u = (D.t - 0.9) % 2.6; this.lick = u < 1.2 ? (0.4 + 0.35 * Math.sin(D.t * 19)) * ramp : 0; this.shutting = u > 1.3 ? 0.8 * ramp : 0.35 * ramp; }
    if (D.name === 'flank') { this.lick = (0.45 + 0.35 * Math.sin(D.t * 17)) * ramp; this.shutting = 0.55 * ramp; }
    if (D.name === 'arch') this.flick = 0.1 * Math.sin(D.t * 9);
    if (D.t >= D.long) { this.doing = null; this.look = null; if (D.name === 'knead' || D.name === 'stretch' || D.name === 'arch') this.pose = 'stand'; }
  }

  /** Her head toward a spot given from where she sits: left, ahead, up (scene meters). */
  nod(x, z, y) {
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw); // called between updates of her units, so place is in scene meters
    this.look = this.gazeAt.set(this.place.x + sin * z + cos * x, this.top + y, this.place.z + cos * z - sin * x);
  }

  bend(l, dt) {
    if (!this.jump && dt) this.actPaw(l, dt);
    super.bend(l, dt);
    if (!this.jump) { this.tuckLeg(l); this.onTop(l); }
  }

  /** Her legs are thick: a joint that would go into the surface is held on it, the shoulder or hip riding up into her. */
  onTop(l) {
    const { p } = this, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let up = 0;
    const tip = a5.set(0, -0.012, 0.045).applyQuaternion(this.q[l.names[4]]).add(p[l.names[4]]);
    for (let i = 0; i < 4; i++) {
      const at = i < 3 ? p[l.names[i + 2]] : tip, g = this.under(this.place.x + sin * at.z + cos * at.x, this.place.z + cos * at.z - sin * at.x, this.top / this.size); // what is really there: past a ledge, nothing
      up = Math.max(up, g + THICK[l.k][i] - at.y - this.place.y);
    }
    if (up > 0) { up = Math.min(up, 0.15); for (let i = l.k ? 0 : 1; i < 5; i++) p[l.names[i]].y += up; }
  }

  /** A paw an act is using: where it should be now, approached smoothly. */
  actPaw(l, dt) {
    const D = this.doing;
    if (!D || !l.k) {
      if (l.k && l.act) this.paw(l, dt); // cut short: the paw still comes down the way it went up, not all at once
      if (D?.name === 'stretch' && !l.k) this.hindStretch(l, D);
      return;
    }
    let want = null, air = 0;
    const mine = l.s === this.lead, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const u = D.t - 0.9, out = D.long - D.t < 0.55;
    if (D.name === 'knead' && u > -0.1 && !out) {
      const w = Math.max(0, Math.sin(2 * PI * 1.2 * D.t + (l.s > 0 ? 0 : PI))), y = this.ground(l.to.x, l.to.z);
      want = a5.set(l.to.x, y + 0.055 * w, l.to.z); air = 0.45 * w;
    } else if (mine && u > 0 && !out) {
      if (D.name === 'wash') {
        const c = u % 2.6, h = this.p.head, qh = this.q.head;
        // to the tongue, licked; then up past the ear and down over the face
        const lickIt = c < 1.3, w = lickIt ? 0 : (c - 1.3) / 1.3, over = Math.sin(PI * w);
        a4.set(l.s * (0.035 + 0.085 * over), lickIt ? -0.065 + 0.012 * Math.sin(D.t * 9.5) : -0.06 + 0.17 * over, lickIt ? 0.175 : 0.16 - 0.17 * over).applyQuaternion(qh).add(h);
        want = this.own(l, a4.x, a4.y, a4.z); air = lickIt ? 0.9 : 0.6;
      } else if (D.name === 'swat') {
        const k = D.t - 0.9, hit = soft(k, 0, 0.2) * (1 - soft(k, 0.35, 0.75)) , back = 0;
        a4.copy(this.gazeAt).divideScalar(this.size); this.local(a4, a3);
        const r = clamp(a3.z, 0.25, 0.48), x = clamp(a3.x, -0.18, 0.18);
        want = this.own(l, lerp(l.toe.x * 0.7, x, hit), 0.06 + lerp(0, 0.20, soft(k, 0, 0.12)) * (1 - soft(k, 0.2, 0.45)), lerp(0.22, r, hit)); air = 0.5;
      }
    }
    if (want) {
      if (!l.act) { l.act = 1; l.to.copy(l.at); l.down = false; l.step = null; l.from.copy(l.at); }
      l.down = false;
      l.at.lerp(want, ease(dt, D.name === 'swat' ? 22 : D.name === 'knead' ? 25 : 11)); l.air = air;
    } else if (l.act) this.paw(l, dt);
  }
  /** Back where it stood. */
  paw(l, dt) {
    l.down = false; l.at.lerp(l.to, ease(dt, 12)); l.air *= Math.exp(-dt * 8);
    if (l.at.distanceTo(l.to) < 0.004) { l.act = 0; l.down = true; l.at.copy(l.to); l.air = 0; }
    else this.holding = true;
  }
  /** A spot given from her root (her own units): left, up to the sole, ahead. */
  own(l, x, y, z) { const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw); return a5.set(this.place.x + sin * z + cos * x, this.place.y + y - l.toe.y, this.place.z - sin * x + cos * z); }
  /** After the long bow: one hind leg out behind, then the other. */
  hindStretch(l, D) {
    const at = (D.t - 2.1 - (l.s > 0 ? 0 : 0.95)) / 0.9;
    if (at <= 0 || at >= 1) { if (l.act) { l.act = 0; l.down = true; l.at.copy(l.to); l.air = 0; } return; }
    if (!l.act) { if (!l.down || l.step) return; l.act = 1; l.to.copy(l.at); }
    const k = Math.sin(PI * at) ** 0.8, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    l.down = false; l.at.set(l.to.x - sin * 0.22 * k, l.to.y + 0.10 * k, l.to.z - cos * 0.22 * k); l.air = 0.5 * k; this.holding = true;
  }

  /**
   * Lying on her side: all four legs go the way her belly faces, the two of a pair side by side, bent at rest. Each then
   * sinks about her hip or shoulder by its own weight until it lies on something: the lower one on the ground, the upper
   * one on the lower. On her back they fall open as anyone's do.
   */
  hangs(l, base, dt, k) {
    const roll = this.s.roll.v, on = 1 - soft(Math.abs(roll), 1.75, 2.3);
    if (this.pose === 'belly' || on < 0.99) return super.hangs(l, base, dt, k);
    const { q, p, off } = this, [blade, upper, lower, foot, toes] = l.names, top = l.s * roll > 0, S = SIDE[l.k ? 'fore' : 'hind'][top ? 0 : 1], parts = [upper, lower, foot, toes];
    const ahead = a4.set(0, 0, 1).applyQuaternion(base), sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), breath = Math.sin(this.clock * 1.1 + l.k * 2 + l.s) * 0.012;
    if (l.k) { q[blade].slerp(base, k); p[blade].copy(off[blade]).applyQuaternion(base).add(p.chest); p[upper].copy(off[upper]).applyQuaternion(q[blade]).add(p[blade]); }
    const lie = (l._lie ??= [Q(), Q(), Q(), Q()]), was = (l._was ??= [Q(), Q(), Q(), Q()]);
    parts.forEach((n, i) => {
      a1.set(S[i][0] * l.s, S[i][1], S[i][2] + breath).normalize(); a2.copy(i < 3 ? off[l.names[i + 2]] : TOE).normalize();
      lie[i].copy(base).multiply(q1.setFromUnitVectors(a2, a1)); was[i].copy(q[n]);
    });
    /** Turns the leg by f toward her other side; says how far its lowest part is from what it lies on. */
    const over = (f) => {
      q2.setFromAxisAngle(ahead, -l.s * f);
      parts.forEach((n, i) => { q3.copy(q2).multiply(lie[i]); q[n].copy(was[i]); q[n].slerp(q3, k); });
      p[lower].copy(off[lower]).applyQuaternion(q[upper]).add(p[upper]); p[foot].copy(off[foot]).applyQuaternion(q[lower]).add(p[lower]); p[toes].copy(off[toes]).applyQuaternion(q[foot]).add(p[foot]);
      const tip = a5.set(0, -0.012, 0.045).applyQuaternion(q[toes]).add(p[toes]); let gap = 9;
      for (let i = 0; i < 4; i++) { const at = i < 3 ? p[l.names[i + 2]] : tip; gap = Math.min(gap, at.y + this.place.y - this.ground(this.place.x + sin * at.z + cos * at.x, this.place.z + cos * at.z - sin * at.x) - THICK[l.k][i] - (top ? ATOP[i] : 0)); }
      return gap;
    };
    // the upper leg comes down as it turns, the lower one goes up: the turn at which it just lies there
    let lo = -0.35, hi = 0.75;
    for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; if ((over(m) > 0) === top) lo = m; else hi = m; }
    l.over += ((lo + hi) / 2 - l.over) * (dt ? ease(dt, 14) : 1);
    over(l.over);
    const T = p[toes]; l.at.set(this.place.x + T.x * cos + T.z * sin, this.place.y + T.y - l.toe.y, this.place.z - T.x * sin + T.z * cos); // where the paw is now, for when she gets up
  }

  /** Legs folded under her, or hung over a side: turned from the standing shape toward the folded one, joint by joint. */
  tuckLeg(l) {
    const F = this.folds, lf = clamp(F.loaf, 0, 1), li = clamp(F.lie, 0, 1), hang = l.k && l.s === this.side ? clamp(F.hang, 0, 1) : 0, sum = Math.min(1, lf + li);
    l.folded = sum + hang > 0.02; // then the trunk bears on the ground, not on this leg
    if (sum < 0.002 && hang < 0.002) return;
    const { q, p, off } = this, [, upper, lower, foot, toes] = l.names;
    for (let i = 0; i < 4; i++) {
      const n = l.names[i + 1];
      if (i === 3 && !l.k) { if (sum > 0) q[n].slerp(q2.setFromAxisAngle(Y, -l.s * 0.1), sum); continue; }
      const A = FOLD.loaf[l.k ? 'fore' : 'hind'][i], B = FOLD.lie[l.k ? 'fore' : 'hind'][i], t = sum > 0 ? li / (lf + li) : 0;
      a1.set(lerp(A[0], B[0], t) * l.s, lerp(A[1], B[1], t), lerp(A[2], B[2], t));
      let w = sum;
      if (hang > 0.002) { const H = HANG[i]; a2.set(H[0] * l.s, H[1], H[2]); if (w > 0.002) a1.normalize().lerp(a2.normalize(), hang); else a1.copy(a2); w = Math.max(w, hang); }
      a1.normalize();
      // the way the bone lies unturned
      a2.copy(i < 3 ? off[l.names[i + 2]] : TOE).normalize();
      q1.setFromUnitVectors(a2, a1);
      if (l.k) q[n].slerp(q1, w); else turnTo(q[n], q1, w);
    }
    p[lower].copy(off[lower]).applyQuaternion(q[upper]).add(p[upper]);
    p[foot].copy(off[foot]).applyQuaternion(q[lower]).add(p[lower]);
    p[toes].copy(off[toes]).applyQuaternion(q[foot]).add(p[foot]);
  }

  face(dt) {
    super.face(dt);
    const { bones } = this;
    // the lids: a slow blink, half shut with pleasure, shut in sleep
    const slow = this.slow ? soft(this.slow, 0, 0.35) * (1 - soft(this.slow, 0.6, 1)) : 0, lid = Math.max(slow, this.shutting, 0.18); // heavy lids: her eyes are never round
    this.lids += (lid - this.lids) * ease(dt, 14);
    if (this.lids > 0.12) for (const s of EYES) { bones[`lidU${s}`].quaternion.setFromAxisAngle(X, this.lids * 0.70); bones[`lidD${s}`].quaternion.setFromAxisAngle(X, -this.lids * 0.26); }
    // one ear, then the other, turned to what it hears
    const [t, a] = this.ears, w = t > 0 ? Math.min(1, t * 4) : 0;
    this.heard += ((w * a) - this.heard) * ease(dt, 14);
    const flat = this.pose === 'arch' || this.cross ? 1 : 0; this.flat += (flat - this.flat) * ease(dt, 10);
    for (const [n, s] of EARS) {
      if (Math.abs(this.heard) > 1e-3) bones[n].quaternion.premultiply(q1.setFromAxisAngle(Y, this.heard * (this.heard * s > 0 ? 0.9 : 0.45)));
      if (this.flat > 1e-3) bones[n].quaternion.premultiply(q1.setFromEuler(e1.set(-0.7 * this.flat, 0, -s * 0.8 * this.flat)));
    }
  }

  send() {
    const dt = this.dtNow, F = this.folds, P = this.pose;
    super.send();
    const { bones } = this;
    // no joint of a leg that bears nothing turns faster than a cat can throw it
    const most = 23 * dt;
    for (let i = 0; i < 4; i++) {
      const l = this.legs[i], free = !l.down && !this.jumping; // in a jump every paw is placed where it has to be, box edge and all
      for (const J of this.limbs[i]) {
        const q = J.bone.quaternion;
        if (!J.was || this.fresh) J.was = (J.was ?? Q()).copy(q);
        else if (free) q.copy(J.was.rotateTowards(q, most));
        else J.was.copy(q); // a planted leg goes where its paw has it
      }
    }
    // her belly swings behind her hips, late
    const B = this.belly, push = this.going ? Math.sin(2 * PI * this.phase) * Math.min(1, this.stepping) : 0;
    B.d += ((push * 0.11 - B.v) * 110 - B.d * 6) * Math.min(dt, 0.03); B.v += B.d * Math.min(dt, 0.03);
    q2.copy(bones.pelvis.quaternion).multiply(bones.spine1.quaternion).multiply(bones.spine2.quaternion).multiply(bones.chest.quaternion); // how her shoulders lie now
    bones.spine1.quaternion.multiply(q1.setFromAxisAngle(Z, B.v)); bones.spine2.quaternion.multiply(q1.setFromAxisAngle(Z, -B.v * 0.45));
    bones.chest.quaternion.copy(q3.copy(bones.pelvis.quaternion).multiply(bones.spine1.quaternion).multiply(bones.spine2.quaternion).invert().multiply(q2)); // none of it reaches them: the fore paws stay put
    bones.tail1.quaternion.premultiply(q1.setFromAxisAngle(Z, -B.v));
    // breathing, and the hair of her tail on end
    const sleeping = this.doing?.name === 'sleep', rate = sleeping ? 0.34 : 0.55;
    this.air3 += dt * this.pace * rate * 2 * PI;
    const puff = 1 + (this.going || this.jump ? 0 : (sleeping ? 0.028 : 0.014) * Math.sin(this.air3));
    bones.spine1.scale.set(puff, puff, 1); bones.chest.scale.set(1 / puff, 1 / puff, 1);
    this.thickTail += ((P === 'arch' ? 1.75 : 1) - this.thickTail) * ease(dt, 9);
    bones.tail1.scale.set(this.thickTail, this.thickTail, 1);
    this.root.updateMatrixWorld(true);
  }
}
const TOE = V(0, -0.02, 0.05);
/**
 * w of the way from q to goal, for a hind leg: its two shapes lie nearly half a turn apart, where the shortest way
 * changes sides from one frame to the next and the knee snaps across. So it goes one way round her sideways axis.
 */
function turnTo(q, goal, w) {
  const d = q2.copy(q).invert().premultiply(goal);
  if (d.w + d.x < 0) d.set(-d.x, -d.y, -d.z, -d.w);
  const half = Math.acos(clamp(d.w, -1, 1)), sin = Math.sin(half);
  if (sin < 1e-5) return q;
  const k = Math.sin(half * w) / sin;
  return q.premultiply(d.set(d.x * k, d.y * k, d.z * k, Math.cos(half * w)));
}
/** On her side, bone by bone: [out from her, up her back, ahead], for the upper leg and the one she lies on. */
const SIDE = {
  fore: [[[-0.10, -0.70, -0.55], [-0.30, -0.55, 0.75], [-0.30, -0.85, 0.20], [-0.2, -0.8, 0.45]], [[0, -0.75, -0.45], [0, -0.35, 1], [0, -0.60, 0.80], [0, -0.5, 0.85]]],
  hind: [[[-0.10, -0.75, 0.62], [-0.20, -0.78, -0.55], [-0.20, -0.80, 0.45], [-0.1, -0.5, 0.85]], [[0, -0.80, 0.42], [0, -0.82, -0.52], [0, -0.85, 0.42], [0, -0.5, 0.85]]],
};
/** How much higher the upper leg lies, on the lower one: elbow or knee, wrist or hock, paw, toes. */
const ATOP = [0.030, 0.030, 0.024, 0.018];
/** How far above the surface a hind and a fore leg's elbow or knee, wrist or hock, and paw have to stay. */
const THICK = [[0.040, 0.034, 0.020, 0.008], [0.042, 0.036, 0.020, 0.008]];
/** A foreleg let hang over a side: out past the edge, and straight down under its own weight. */
const HANG = [[0.85, -0.42, 0.45], [0.30, -1, 0.10], [0.05, -1, 0.05], [0, -0.85, 0.5]];
