/**
 * Play and affection between the dogs and their horse: a lick on his muzzle (he answers with his lip curled back), a dare
 * (a play bow, a sudden wide hop, dead still, and whoever moves first is off, the other running beside), and Cuervo up on
 * his hind legs with both paws on the horse's side. The dare and the paws are doings of the Dog class like nature.js's;
 * Pals keeps their clocks, the marks the paws leave in the coat, and what the horse does about it.
 */
import * as THREE from 'three/webgpu';
import { Dog } from './dog.js';

const { clamp, lerp } = THREE.MathUtils, R = Math.random, rand = (a, b) => a + R() * (b - a), PI = Math.PI;
const near = (a) => Math.atan2(Math.sin(a), Math.cos(a)), soft = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), e = V(), g = V(), h = V(), k0 = V(), spun = new THREE.Quaternion(), turned = new THREE.Quaternion();
const UP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -1.3); // a paw with its toes to the sky
const HIGH = 0.95, APART = 0.17, STAND = 0.36; // the paws: height on his side, how far apart, and where the dog's middle stands out from them
const PAD = 0.038, SINK = 0.009; // the pad's own thickness, and how far the coat gives under it

export class Pals {
  /** skin: the horse's posed skin. marks: the two paw marks of his coat. taken(): somebody has the reins or a hand on him. free(): nobody is in the saddle, so he may go where he likes. clear(x, z, heading, far): open meters. */
  constructor({ nature, stride, habits, will, skin, marks, taken, free, clear }) {
    Object.assign(this, { nature, stride, habits, will, skin, marks, taken, free, clear });
    nature.pals = this;
    this.due = { dare: rand(60, 180), paws: rand(90, 240), lick: rand(0, 120) };
    this.doer = null; this.run = null; this.step = 0; this.holds = false; this.on = [false, false];
  }

  /** The horse stands there with nothing else on. */
  get quiet() { const h = this.habits, s = this.stride; return s.speed < 0.15 && !s.leap.on && !this.taken() && !h.nuzzle && !h.grin && !h.dung && !h.loved; }

  odds(d, odds) {
    if (this.doer || this.run || this.nature.meet || !this.quiet) return;
    const s = this.stride, far = Math.hypot(d.place.x - s.place.x, d.place.z - s.place.z);
    if (this.due.dare < (d.boss ? -40 : 0) && far < 14 && this.habits.act !== 'drink') odds.dare = d.boss ? 30 : 45;
    if (!d.boss && this.due.paws < 0 && far < 9 && this.habits.act === 'none') odds.paws = 45;
  }

  began(d, doing) {
    if (this.doer === d) this.release(d);
    d.licks = undefined;
    if (doing !== 'dare' && doing !== 'paws') return;
    this.doer = d; this.due[doing] = doing === 'dare' ? rand(200, 420) : rand(240, 480);
    if (this.will.on) this.will.begin('rest', 14); // on his own, he stands for it
  }

  /** Whatever a doing left on the dog or the horse is taken off again. */
  release(d) {
    this.doer = null; d.romping = false; d.leaning = false; d.body.hop = 0; d.body.pawUp = 0; this.holds = false;
    if (this.habits.point !== null) { this.habits.point = null; this.habits.keen = false; this.stride.glance = 0; }
  }

  /** She wants him: the game is over. */
  stop() { this.run = null; this.step = 0; }

  lasts() { return { dare: 40, paws: 30 }; }

  // ---------------------------------------------------------------- the lick
  /** Nose to nose (nature.js): now and then two or three licks up his muzzle. 0: not this time; 1: licking; 2: done. */
  lick(d, dt, front) {
    if (d.licks === undefined) d.licks = !d.boss && this.due.lick < 0 ? { n: R() < 0.5 ? 2 : 3, t: -0.15, done: 0 } : null;
    const L = d.licks, body = d.body;
    if (!L) return 0;
    L.t += dt;
    const k = L.t > 0 && L.t < 0.6 ? Math.sin(PI * L.t / 0.6) : 0;
    body.lick = k; body.pant = 0; body.gape = 0.65 * k; // his mouth opens for it, or his flews hide the tongue
    d.sniffPoint.y = front.y + 0.035 + 0.035 * k; body.whiff = 0; // his nose above the lip and his chin under it, his head going up with each one
    if (L.t < 0 && (L.wait = (L.wait ?? 0) + dt) < 1.5 && Math.hypot(front.x - body.noseAt.x, front.z - body.noseAt.z) > 0.012) L.t = -0.02; // he is close against him first (nature.js): the tongue is short
    if (L.t > 0.85) { L.t = 0; if (++L.done >= L.n) { body.lick = 0; body.gape = 0; d.licks = null; this.due.lick = rand(200, 420); this.habits.flehmen(0.35); return 2; } }
    return 1;
  }

  // ---------------------------------------------------------------- the horse's part
  /** Off together. */
  romp(d) {
    const s = this.stride, side = (d.place.x - s.place.x) * Math.cos(s.yaw) - (d.place.z - s.place.z) * Math.sin(s.yaw) >= 0 ? 1 : -1;
    d.romping = true;
    this.habits.set('none'); s.graze = 0; // head up out of the grass for it
    this.run = { d, t: 0, long: rand(8, 15), side, rear: R() < 0.35, pace: R() < 0.5 ? 3.7 : 5.4, course: s.yaw - side * 1.3 };
  }

  /** Where the horse goes while the game is on: [speed, course], or null when it is not his to say. */
  drive(dt) {
    const r = this.run, s = this.stride;
    if (!r) return null;
    if (this.taken() || !r.d.romping) { this.run = null; return null; }
    r.t += dt; this.habits.idle = 0;
    if (r.rear) { // up first
      if (s.leap.on) { r.up = true; r.t = 0; return [0, null]; }
      if (!r.up && r.t < 1.6) { if (r.t > 0.25 && s.bow.a < 0.25) s.leap.rear(R() < 0.6 ? 1 : 3); return [0, null]; }
      r.rear = false; r.t = 0;
    }
    if (r.t > r.long + 2.5) { this.run = null; return null; }
    const x = s.place.x, z = s.place.z;
    if (this.clear(x, z, r.course, 14) < 9) { // open ground ahead, bearing round the same way
      for (let i = 1; i <= 10; i++) { const h = r.course - r.side * i * 0.3; if (this.clear(x, z, h, 14) >= 9 || i === 10) { r.course = h; break; } }
    }
    const speed = r.t < r.long ? r.pace : r.pace * Math.max(0, 1 - (r.t - r.long) / 1.8);
    s.glance = clamp(near(Math.atan2(r.d.place.x - x, r.d.place.z - z) - s.yaw) * 0.35, -0.45, 0.45);
    return [speed, speed > 0.1 ? r.course : null];
  }

  update(dt) {
    for (const k in this.due) this.due[k] -= dt;
    const d = this.doer;
    if (d && d.doing !== 'dare' && d.doing !== 'paws') this.release(d);
    if (this.step > 0) { this.step -= dt; const h = this.habits; h.pace = this.step > 0 && this.step < 0.8 && !this.taken() ? 0.35 : 0; } // he shifts a step
    const m = this.marks;
    for (let i = 0; i < 2; i++) { const u = (i ? m.b : m.a).value; u.w = clamp(u.w + (this.on[i] ? dt * 0.04 : -dt * 0.012), 0, SINK); this.on[i] = false; }
  }

  /** Ears, and a look round, at whoever is there. */
  notice(d, turn = 0.6) {
    const s = this.stride, at = near(Math.atan2(d.place.x - s.place.x, d.place.z - s.place.z) - s.yaw), h = this.habits;
    if (h.point === null) h.ear[at > 0 ? 0 : 1].next = 0;
    h.point = at; s.glance = clamp(at * turn, -0.7, 0.7);
  }
}

// ------------------------------------------------------------------ the dare
/** A foreleg taken over: its sole goes to (x, y, z), scene meters, wherever he is. */
export function lay(l, x, y, z) { (l.spot ??= V()).set(x, y, z); l.on = l.spot; l.pull = 1; }
/** And given back, standing just where the paw now is. */
export function plant(d, l) {
  const body = d.body;
  body.pawUp = 0; l.pull = 0; l.on = null; l.free = 0; l.down = true; l.step = null; l.lift = 0; l.air = 0; l.at.y = body.ground(l.at.x, l.at.z);
  d.paw(l.k ? { at: a.copy(l.at).multiplyScalar(d.body.size) } : l, 1.2);
}
/** A forepaw on its way up or down goes by his own shoulder, tucked in halfway, so the leg folds and is never drawn out ahead of him. */
function swung(d, l, end, u) {
  const sh = e.setFromMatrixPosition(d.body.bones[l.names[1]].matrixWorld);
  g.copy(end).sub(sh); h.copy(l.was0).sub(l.from0);
  const A = h.length(), B = g.length();
  spun.identity().slerp(turned.setFromUnitVectors(h.normalize(), g.normalize()), u);
  h.applyQuaternion(spun).multiplyScalar(lerp(A, B, u) * (1 - 0.12 * Math.sin(PI * u))).add(sh); // swung round the joint, a little folded on the way
  lay(l, h.x, Math.max(h.y, d.ground(h.x, h.z) + 0.014 * u), h.z); // his toes hang a little below it in the air
}
/** On the way up or down the paw stays off his side; toes not yet turned up need more room than the flat pad does. */
function held_off(l, q, up, floor) {
  const past = (l.spot.x - q.now.x) * q.out.x + (l.spot.z - q.now.z) * q.out.z, need = PAD + 0.045 * (1 - up);
  if (past >= need) return;
  const k = (need - past) * soft(l.spot.y - floor, 0.5, 0.65);
  l.spot.x += q.out.x * k; l.spot.z += q.out.z * k;
}
/** Where the paw and his shoulder are as it sets off. */
export function sets(d, l, at) { (l.was0 ??= V()).copy(at); (l.from0 ??= V()).setFromMatrixPosition(d.body.bones[l.names[1]].matrixWorld); }
/** Where a paw would stand under him now, scene meters. */
function under(d, l, out) { const body = d.body; body.units(1 / body.size); body.home(l, out); body.units(body.size); return out.multiplyScalar(body.size); }

function dare(dt) {
  const P = this.pals ?? this.nature?.pals, body = this.body, s = this.stride, p = this.place;
  if (!P) { this.t = 99; return; }
  this.stuck = 0;
  if (this.part < 6 && (P.taken() || s.speed > 0.5 && this.part < 4)) { this.begin('follow', 6); return; }
  const to = Math.atan2(s.place.x - p.x, s.place.z - p.z);
  if (!this.part) {
    let found = false;
    const first = R() < 0.5 ? 1 : -1;
    for (const off of [0.2, -0.2, 0.55, -0.55, 0.9, -0.9]) {
      const h = s.yaw + off * first, far = this.boss ? rand(3.2, 3.8) : rand(3.9, 4.7), x = s.place.x + Math.sin(h) * far, z = s.place.z + Math.cos(h) * far;
      this.path.around(x, z, 6);
      if (!this.path.open(x, z, this.half + 0.4) || this.path.clear(s.place.x, s.place.z, h, far) < far - 0.2) continue;
      this.goal.set(x, 0, z); found = true; break;
    }
    if (!found) { this.t = 99; return; }
    this.said0 = 0; this.part = 1; this.t = 0;
  }
  if (this.part === 1) { // out in front of him
    const far = this.go(this.goal.x, this.goal.z, 3.8 * this.pace, 0.3);
    if (far < 0.45) { this.part = 2; this.t = 0; this.bowed = 0; } else if (this.t > 9) this.t = 99;
  } else if (this.part === 2) { // down in front, rump up and going
    this.face(s.place.x, s.place.z); this.meet('horse'); body.wag = 1;
    if (Math.abs(this.turn) < 0.35 || this.t > 1.5) { this.want = 'bow'; }
    if (body.pose === 'bow') {
      if (!this.bowed) { this.bowed = this.t; this.bark('woo'); P.notice(this, 0.4); P.habits.keen = true; }
      body.wiggle = 0.9; body.bean = Math.sin(this.t * 10) * 0.55; P.notice(this, 0.4);
      if (this.t - this.bowed > 1.6) { // the hop
        this.part = 3; this.t = 0; body.bean = 0; body.pose = 'square'; this.want = 'square'; body.bounce.v += 0.5;
        for (const l of body.legs) if (l.k) (l.was0 ??= V()).copy(l.at).multiplyScalar(body.size);
      }
    } else if (this.t > 6) this.t = 99;
  } else if (this.part === 3) { // forefeet off the ground and down wide
    const u = Math.min(1, this.t / 0.27), high = Math.sin(PI * u);
    this.want = 'square'; body.look = this.regard?.eyes('horse', this.eyed) ?? this.eyed.set(s.place.x, s.place.y + 1.5, s.place.z);
    body.hop = 0.055 * high * body.k.h; body.wag = 0; P.notice(this, 0.4);
    for (const l of body.legs) {
      if (!l.k) continue;
      under(this, l, b);
      const x = lerp(l.was0.x, b.x, soft(u, 0, 1)), z = lerp(l.was0.z, b.z, soft(u, 0, 1));
      lay(l, x, this.ground(x, z) + 0.13 * this.tall * high, z);
    }
    if (this.t > 0.34) {
      for (const l of body.legs) if (l.k) plant(this, l);
      body.hop = 0; this.part = 4; this.t = 0; this.enough = rand(1, 2.5); this.theirs = P.quiet && P.free() && R() < 0.75 ? rand(0.9, 2.2) : 99;
    }
  } else if (this.part === 4) { // dead still, eyes on him
    this.want = 'square'; this.meet('horse'); body.wag = 0; body.pant = 0; body.tilt = 0; P.notice(this, 0.4);
    if (this.t > this.enough || this.t > this.theirs || s.speed > 0.5) {
      const horse = this.t > this.theirs || s.speed > 0.5;
      this.part = 5; this.t = 0; body.pose = 'stand'; P.habits.keen = false;
      if (P.quiet && P.free() && (horse || R() < 0.85)) { P.romp(this); if (horse) P.habits.say('snort'); this.lead = horse ? 0.45 : 0; }
      else { this.bark(); this.begin('zoom', 5); }
    }
  } else { // and away, he spins off and then runs beside
    const r = P.run;
    if (!r || r.d !== this) { this.romping = false; this.begin('follow', 8); return; }
    body.wag = 1; this.want = 'stand';
    if (this.part === 5) {
      const h = s.yaw - r.side * 0.45, x = s.place.x + Math.sin(h) * 4 + Math.cos(s.yaw) * r.side * 2.6, z = s.place.z + Math.cos(h) * 4 - Math.sin(s.yaw) * r.side * 2.6;
      if (this.t > (this.lead ?? 0)) { this.goal.set(x, 0, z); this.go(x, z, 6 * this.pace, 0.2); if (!this.said0) { this.said0 = 1; this.bark(); } }
      if (s.speed > 1.2 || this.t > 4) { this.part = 6; this.said0 = 0; this.side = r.side; }
    } else if (s.speed > 0.4) this.follow(dt, 0);
    else if (Math.hypot(p.x - s.place.x, p.z - s.place.z) > 3) this.go(s.place.x, s.place.z, 2, 2.6);
    else this.face(s.place.x, s.place.z);
  }
}

// ------------------------------------------------------------------ paws up on his side
/** The spot on the horse as he is now, scene meters, kept on the bone that carries the most of it. */
function spot(P, at, side) {
  const s = P.stride, S = P.skin, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
  b.set(-cos * side, 0, sin * side); // in toward him
  a.set(s.place.x + sin * at - b.x * 1.6, s.place.y + HIGH, s.place.z + cos * at - b.z * 1.6);
  const hit = S.ray(a, b);
  if (!hit) return null;
  const v = S.index[hit.tri * 3];
  let k = 0;
  for (let i = 1; i < 4; i++) if (S.bw[v * 4 + i] > S.bw[v * 4 + k]) k = i;
  const bone = S.coat.skeleton.bones[S.bi[v * 4 + k]], out = hit.normal.clone().setY(0).normalize();
  return { bone, at: bone.worldToLocal(hit.point.clone()), rest: hit.rest.clone(), out, now: V() };
}

function paws(dt) {
  const P = this.nature?.pals, body = this.body, s = this.stride, p = this.place;
  if (!P) { this.t = 99; return; }
  this.stuck = 0;
  if (!this.part) {
    if (!P.quiet) { this.t = 99; return; }
    const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), side = (p.x - s.place.x) * cos - (p.z - s.place.z) * sin >= 0 ? 1 : -1;
    const bone = s.legs.find((l) => l.name === (side > 0 ? 'LF' : 'RF')).chain[1]; // the elbow end of the forearm
    a.setFromMatrixPosition(bone.matrixWorld);
    const elbow = (a.x - s.place.x) * sin + (a.z - s.place.z) * cos;
    P.skin.pose();
    const one = spot(P, elbow - 0.13, side), two = spot(P, elbow - 0.13 - APART, side);
    if (!one || !two) { this.t = 99; return; }
    this.spots = [one, two]; this.flank = side; this.yaw0 = null; this.part = 1; this.t = 0;
  }
  if (!body.pawed) { // laid on him the paws turn up, pads flat to his side
    body.pawed = true; const after = body.after;
    body.after = (o, dt) => { after?.(o, dt); if (o.pawUp > 0) for (const l of o.legs) if (l.k) o.q[l.names[4]].slerp(UP, o.pawUp); };
  }
  const [one, two] = this.spots, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
  for (const q of this.spots) { q.now.copy(q.at); q.bone.localToWorld(q.now); }
  const mx = (one.now.x + two.now.x) / 2, mz = (one.now.z + two.now.z) / 2, ox = cos * this.flank, oz = -sin * this.flank, yaw = Math.atan2(-ox, -oz);
  const off = P.taken() || s.speed > 0.08 || s.leap.on || Math.abs(near(yaw - (this.yaw0 ?? yaw))) > 0.12;
  if (this.part < 3 && off) { this.t = 99; return; }
  body.wag = 0.8;
  if (this.part < 3) P.holds = true; // the horse waits for him, without stepping on after grass
  if (this.part === 1) { // to a place out from his side
    const x = mx + ox * 1.15, z = mz + oz * 1.15;
    this.goal.set(x, 0, z); this.meet('horse');
    if (this.go(x, z, 2.2, 0.15) < 0.3) { this.part = 2; this.t = 0; } else if (this.t > 10) this.t = 99;
  } else if (this.part === 2) { // and in, by small steps, square to him
    this.leaning = true;
    const x = mx + ox * STAND, z = mz + oz * STAND, dx = x - p.x, dz = z - p.z, far = Math.hypot(dx, dz);
    this.turn = near(yaw - body.yaw) * 1.8;
    if (far > 0.02) { const k = Math.min(0.5, far * 2.2) / far; body.shove.x += dx * k; body.shove.z += dz * k; }
    this.meet('horse'); P.notice(this); // his head turned up along the horse, clear of the belly
    if (far < 0.07 && Math.abs(near(yaw - body.yaw)) < 0.16 && this.still && body.legs.every((l) => l.down)) {
      this.part = 3; this.t = 0; this.yaw0 = yaw; this.want = 'rearup';
      for (const l of body.legs) if (l.k) { sets(this, l, a.copy(l.at).multiplyScalar(body.size)); l.q = (l.s > 0) === (((one.now.x - two.now.x) * Math.cos(body.yaw) - (one.now.z - two.now.z) * Math.sin(body.yaw)) > 0) ? 0 : 1; }
    } else if (this.t > 7) this.t = 99;
  } else if (this.part === 3 || this.part === 4) { // up, and there
    this.want = 'rearup'; P.holds = true; P.notice(this);
    const u = this.part === 3 ? soft(this.t, 0.06, 0.8) : 1;
    let i = 0;
    body.pawUp = soft(u, 0.3, 0.8);
    for (const l of body.legs) {
      if (!l.k) continue;
      const q = this.spots[l.q];
      swung(this, l, k0.set(q.now.x + q.out.x * PAD, q.now.y - l.toe.y * body.size, q.now.z + q.out.z * PAD), u);
      if (u < 1) held_off(l, q, body.pawUp, s.place.y);
      if (u > 0.93) { P.on[i] = true; const m = i ? P.marks.b : P.marks.a; m.value.x = q.rest.x; m.value.y = q.rest.y; m.value.z = q.rest.z; }
      i++;
    }
    // up into his eyes, or round at her
    if (Math.sin(this.t * 1.1 + 4) > 0.55) this.meet('person'); else this.meet('horse');
    if (this.part === 3) { if (off) this.drop(); else if (this.t > 0.85) { this.part = 4; this.t = 0; this.enough = rand(2, 4); this.shift = R() < 0.3 ? rand(1, this.enough) : 99; if (R() < 0.6) this.utter('whine', { level: 0.5 }); P.habits.ear[this.flank > 0 ? 0 : 1].next = 0; } }
    else if (off || this.t > this.enough) this.drop();
    else if (this.t > this.shift) { P.step = 1.25; this.drop(); }
  } else if (this.part === 5) { // down
    const going = s.speed > 0.08;
    if (going) { this.t += dt; body.shove.x += ox * 0.9; body.shove.z += oz * 0.9; this.leaning = false; } // he has set off: down twice as fast and clear of him
    const u = soft(this.t, 0, 0.68);
    body.pawUp = 1 - soft(this.t, 0.15, 0.45);
    P.notice(this); if (!going) this.meet('horse');
    for (const l of body.legs) {
      if (!l.k) continue;
      swung(this, l, under(this, l, c), u);
      if (u < 0.8) held_off(l, this.spots[l.q], body.pawUp, s.place.y);
    }
    if (this.t > 0.8) { for (const l of body.legs) if (l.k) plant(this, l); this.part = 6; this.t = 0; }
  } else { // a step back from him, and done
    const x = mx + ox * 1.05, z = mz + oz * 1.05, dx = x - p.x, dz = z - p.z, far = Math.hypot(dx, dz) || 1;
    if (far > 0.06) { const k = Math.min(0.7, far * 2) / far; body.shove.x += dx * k; body.shove.z += dz * k; }
    this.meet('horse');
    if (s.speed > 0.08) this.leaning = false; // he has set off: make room
    if (this.t > 1.2 || s.speed > 0.5) { P.release(this); this.begin('watch', 4 + R() * 3); }
  }
}
function drop() {
  this.part = 5; this.t = 0; this.body.pose = 'stand'; this.want = 'stand';
  for (const l of this.body.legs) if (l.k) sets(this, l, l.spot);
}

Object.assign(Dog.prototype, { dare, paws, drop });
