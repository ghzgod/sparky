/**
 * What dogs do with their noses and their bellies: sniffing things out, greeting each other and their horse, marking,
 * squatting, and a sniff at her hand. Each is a "doing" of the Dog class like any other (see WAYS), and each only says
 * what the dog wants: his own paws take him there. Nature keeps what the two of them share: the clocks that say when it
 * is time, the things worth a nose, the last place marked, and the greeting in hand.
 */
import * as THREE from 'three/webgpu';
import { bare } from '../world/height.js';
import { origin, onShift } from '../world/space.js';

const { clamp, lerp } = THREE.MathUtils, R = Math.random, rand = (a, b) => a + R() * (b - a), PI = Math.PI;
const near = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (dt, rate) => 1 - Math.exp(-dt * rate);
const V = () => new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const a = V(), b = V(), c = V(), aimed = new THREE.Quaternion(), turn = new THREE.Quaternion(), Q1 = new THREE.Quaternion(), head = new THREE.Quaternion(), a2 = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ');
const NECK = ['neck1', 'neck2', 'neck3', 'head'];

/** The doings that nothing but her, or the horse going, should break into. */
export const PRIVATE = new Set(['mark', 'squat', 'greet', 'nose', 'hand', 'trough', 'visit', 'dare', 'paws']);

/** The last touch to a dog's neck and nub, after the rest of him is posed: the nose brought to a thing, puffing at it. Everything here is in his own units. */
function touch(body, dt) {
  const { p, q, root, size } = body, n = body.nature;
  const nose = () => c.set(0, -0.005, 0.195).multiplyScalar(body.k.snout).applyQuaternion(q.head).add(p.head);
  const pivot = p.neck1;
  n.w += ((body.sniffAt ? 1 : 0) - n.w) * ease(dt, 6);
  if (body.sniffAt) n.at.lerp(a.copy(body.sniffAt).divideScalar(size).sub(root.position).applyQuaternion(Q1.copy(root.quaternion).invert()), n.w < 0.05 ? 1 : ease(dt, 9));
  aimed.identity();
  if (n.w > 0.01) { // the head turns its nose down to what is low, or up to what is high, and the neck carries it there
    a.copy(n.at).sub(pivot);
    head.setFromEuler(e.set(-clamp(a.y * 3.2, -0.95, 0.45), clamp(Math.atan2(a.x, a.z), -1, 1), 0));
    a.sub(b.set(0, -0.005, 0.195).multiplyScalar(body.k.snout).applyQuaternion(head)).normalize(); // where the head has to be for the nose tip to be there
    aimed.setFromUnitVectors(b.copy(p.head).sub(pivot).normalize(), a);
    const far = 2 * Math.acos(Math.min(1, Math.abs(aimed.w))); // no farther than a neck turns
    if (far > 1.15) aimed.slerp(Q1.identity(), 1 - 1.15 / far);
    aimed.slerp(Q1.identity(), 1 - n.w);
  }
  n.swing += ((body.sway ? Math.sin(body.clock * 2.6) * body.sway : 0) - n.swing) * ease(dt, 8);
  turn.setFromAxisAngle(Y, n.swing).multiply(aimed);
  for (const name of NECK) { q[name].premultiply(turn); if (name !== 'neck1') p[name].sub(pivot).applyQuaternion(turn).add(pivot); }
  if (n.w > 0.01) { q.head.slerp(a2.copy(head).premultiply(Q1.setFromAxisAngle(Y, n.swing)), n.w); q.neck3.slerp(q.head, 0.35 * n.w); }
  n.puff += ((body.whiff ?? 0) - n.puff) * ease(dt, 9);
  if (n.puff > 0.02) { // quick small ins and outs: the nose goes a few millimeters, five times a second, in little runs
    const run = clamp(Math.sin(body.clock * 2.3) * 2 + 1.2, 0, 1);
    turn.setFromAxisAngle(X, Math.sin(body.clock * 2 * PI * 5) * 0.022 * n.puff * run);
    q.head.premultiply(turn); p.head.sub(p.neck3).applyQuaternion(turn).add(p.neck3);
  }
  body.noseAt.copy(nose()).applyQuaternion(root.quaternion).add(root.position);
  n.up += ((body.tailUp ?? 0) - n.up) * ease(dt, 6);
  if (n.up > 0.01) body.bones.tail1.quaternion.multiply(turn.setFromAxisAngle(X, 0.9 * n.up));
}

/** How far ahead of his middle his nose is just now. */
export const ahead = (d) => (d.body.noseAt.x - d.place.x) * Math.sin(d.body.yaw) + (d.body.noseAt.z - d.place.z) * Math.cos(d.body.yaw);

export class Nature {
  /** posts(): the fence posts, world meters. her: the person, when on foot. */
  constructor({ dogs, stride, her, habits, leavings, trees, posts, ground }) {
    Object.assign(this, { dogs, stride, her, habits, leavings, trees, posts, ground });
    this.clock = 0; this.meet = null; this.spot = null; this.greeted = 0; this.parted = false;
    this.due = { mark: rand(40, 100), squat: rand(110, 240), greet: rand(30, 90), nose: rand(60, 150), hand: 20 };
    this.last = R() < 0.5 ? dogs[0] : dogs[1]; this.hits = [];
    for (const d of dogs) {
      d.nature = this;
      Object.assign(d.body, { after: touch, sniffAt: null, whiff: 0, sway: 0, tailUp: 0, nature: { at: V(), w: 0, swing: 0, puff: 0, up: 0 } });
      d.sniffPoint = V(); d.thing = null; d.spotAt = V();
    }
    onShift((dx, dz) => { for (const d of dogs) { const f = d.thing?.face; if (f) { f.x += dx; f.z += dz; } if (d.hit) { d.hit.x += dx; d.hit.z += dz; } d.sniffPoint.x += dx; d.sniffPoint.z += dz; d.spotAt.x += dx; d.spotAt.z += dz; if (d.thing) { d.thing.x += dx; d.thing.z += dz; } } if (this.meet) { this.meet.x += dx; this.meet.z += dz; } if (this.spot) { this.spot.x += dx; this.spot.z += dz; } });
  }

  other(d) { return this.dogs.find((o) => o !== d); }
  free(d) { return !d.called && !d.busy && !PRIVATE.has(d.doing) && !['game', 'yield', 'drink', 'lord', 'nip'].includes(d.doing) && d.body.pose !== 'belly'; }
  /** Not in the barn: scene meters. */
  outdoors(x, z) { const wx = x + origin.x, wz = z + origin.z; return !(Math.abs(wx) < 7.2 && wz < 1 && wz > -21); }
  near(d, o, far) { return Math.hypot(d.place.x - o.x, d.place.z - o.z) < far; }

  update(dt) {
    this.clock += dt;
    for (const k in this.due) this.due[k] -= dt;
    const [x, y] = this.dogs, gap = Math.hypot(x.place.x - y.place.x, x.place.z - y.place.z);
    if (gap > 20 || x.doing === 'chase') this.parted = true;
    if (this.meet) { this.meet.t += dt; if (x.doing !== 'greet' || y.doing !== 'greet') this.done(); }
    if (this.habits.nuzzle && this.habits.nuzzle.doing !== 'nose') this.habits.nuzzle = null;
  }

  /** How much he fancies each of these now, added to what Dog.choose() weighs. */
  odds(d, odds) {
    if (d.called || !this.outdoors(d.place.x, d.place.z)) return; // none of this in the barn
    const s = this.stride, o = this.other(d), h = this.her, away = Math.hypot(d.place.x - s.place.x, d.place.z - s.place.z), still = s.speed < 0.2;
    if (this.due.squat < 0 && d !== this.last && o.doing !== 'squat' || this.due.squat < -90 && o.doing !== 'squat') { if (still && away < 18) odds.squat = 60; }
    if (this.due.mark < 0 && !d.boss && away < 18) odds.mark = 50;
    if (d.boss && this.spot && !this.spot.answered && this.clock - this.spot.when < 150 && this.near(d, this.spot, 16)) odds.mark = 40;
    if ((this.due.greet < 0 || this.parted && this.clock - this.greeted > 150 && this.near(d, o.place, 7)) && this.free(o) && this.outdoors(o.place.x, o.place.z) && this.near(d, o.place, 12)) odds.greet = 50;
    if (this.due.nose < 0 && still && away < 8 && this.headFree) odds.nose = 40;
    if (h?.on && h.speed < 0.2 && this.due.hand < 0 && this.near(d, h.place, 6)) odds.hand = 12;
    this.pals?.odds(d, odds); // the dare and the paws on his side (pals.js)
  }
  lasts() { return { mark: 30, squat: 40, greet: 20, nose: 24, hand: 14, ...this.pals?.lasts() }; }

  /** Sparky stands, idle or grazing: his head is his to lower. */
  get headFree() { const h = this.habits; return this.stride.speed < 0.2 && (h.act === 'none' || h.act === 'graze') && !h.voice && !h.loved && !h.nuzzle && !h.dung && !this.stride.leap?.on && !this.meddled?.(); }

  began(d, doing) {
    this.pals?.began(d, doing);
    if (doing === 'squat') { this.due.squat = rand(300, 520); this.last = d; }
    if (doing === 'mark') { if (d.boss) { if (this.spot) this.spot.answered = true; } else this.due.mark = rand(110, 230); }
    if (doing === 'greet') { this.due.greet = rand(130, 280); this.parted = false; this.greeted = this.clock; }
    if (doing === 'nose') this.due.nose = rand(130, 300);
    if (doing === 'hand') this.due.hand = rand(50, 120);
  }

  // ---------------------------------------------------------------- what is worth a nose
  /** Everything upright or smelly within `far` of him, in scene meters: { kind, x, z, r, hx, hz, h } (r round, or hx/hz a box). */
  things(d, far, upright = false) {
    const out = [], p = d.place;
    const cat = this.cat?.(), add = (kind, x, z, h, how) => { if (cat && Math.hypot(x - cat.x, z - cat.z) < 1.4) return; if (Math.hypot(x - p.x, z - p.z) < far + (how.hx ?? how.r ?? 0) && this.outdoors(x, z)) out.push({ kind, x, z, h, r: 0, ...how }); };
    const world = (kind, x, z, h, how) => add(kind, x - origin.x, z - origin.z, h, how);
    for (const q of this.posts()) if (q.whole) world('post', q.x, q.z, 0.34, { r: q.r });
    world('barrel', 7.45, 0.55, 0.34, { r: 0.33 });
    for (const t of this.trees.blockers(p.x, p.z, far, this.hits)) add(t.bark < t.r ? 'trunk' : 'bush', t.x, t.z, 0.3, { r: t.bark, v: t.v, turn: t.turn, size: t.size });
    if (!upright) {
      world('trough', -8.4, 4.2, 0.1, { hx: 0.57, hz: 1.17 }); world('hay', -8.75, 0.55, 0.28, { hx: 1.6, hz: 0.65 }); world('hay', -7.8, 1.55, 0.28, { hx: 0.38, hz: 0.55 });
      const dung = this.leavings.near(p.x, p.z, far); if (dung) add('dung', dung.x, dung.z, 0.05, { r: 0.02 });
      if (this.spot && this.clock - this.spot.when < 300) add('marked', this.spot.x, this.spot.z, 0.2, { r: this.spot.r });
    }
    return out;
  }

  /** One of them that he can stand at, seeing where he would stand (`room` out from it) and the way there. Sets d.thing and d.spotAt. */
  choose(d, list, room) {
    const p = d.place;
    for (let n = 0; n < 8 && list.length; n++) {
      const t = list.splice(Math.floor(R() ** 1.6 * list.length), 1)[0];
      const to = Math.atan2(p.x - t.x, p.z - t.z);
      for (const off of [0, 0.7, -0.7, 1.4, -1.4]) {
        const h = to + off;
        if (t.hx) { const x = t.x + Math.sin(h) * 3, z = t.z + Math.cos(h) * 3; a.set(clamp(x, t.x - t.hx, t.x + t.hx), 0, clamp(z, t.z - t.hz, t.z + t.hz)); b.set(x - a.x, 0, z - a.z).normalize(); }
        else { b.set(Math.sin(h), 0, Math.cos(h)); const r = t.kind === 'trunk' && this.trees.bark?.(t, b.x, b.z, 0.19 * d.tall) || t.r; a.set(t.x + b.x * r, 0, t.z + b.z * r); } // a trunk: where its wood really is
        const x = a.x + b.x * room, z = a.z + b.z * room, dist = Math.hypot(x - p.x, z - p.z);
        d.path.around(x, z, 4, Math.max(4, dist));
        if (!d.path.open(x, z, d.half * 0.7) || dist > 0.6 && d.path.clear(p.x, p.z, Math.atan2(x - p.x, z - p.z), dist) < dist - 0.5) continue;
        t.face = { x: a.x, z: a.z, nx: b.x, nz: b.z };
        d.thing = t; d.spotAt.set(x, 0, z);
        return true;
      }
    }
    d.thing = null;
    return false;
  }

  // ---------------------------------------------------------------- two dogs
  greet(first) {
    const o = this.other(first);
    if (!this.free(o) || !this.near(first, o.place, 14)) return false;
    const [big, boss] = first.boss ? [o, first] : [first, o];
    this.meet = { big, boss, t: 0, part: 'come', side: R() < 0.5 ? 1 : -1, x: 0, z: 0, at: V(), angle: 0 };
    o.begin('greet', 20);
    return true;
  }
  done() {
    const m = this.meet; this.meet = null;
    if (m) for (const d of [m.big, m.boss]) if (d.doing === 'greet') d.t = 99;
  }
}

/** By small steps to (x, z), facing yaw: for the last half meter, where running at a place would not do. Returns how far off. */
export function place(d, x, z, yaw, rate = 1.3, top = 0.45) {
  const p = d.place, dx = x - p.x, dz = z - p.z, far = Math.hypot(dx, dz);
  d.wish = 0; d.turn = yaw === null ? 0 : near(yaw - d.body.yaw) * rate;
  if (far > 0.02) { const k = Math.min(top, far * 2.2) / far; d.body.shove.x += dx * k; d.body.shove.z += dz * k; }
  return far;
}
/** Nose to a point: down to it if it is low, the neck brought to it, puffing. */
function sniffAt(d, x, y, z, puff = 1) {
  const b = d.body, high = y - d.place.y;
  d.sniffPoint.set(x, y, z); b.sniffAt = d.sniffPoint; b.whiff = puff; b.look = null;
  b.nose = high < 0.34 * d.tall ? Math.max(0.028, high) : null;
  d.want = high < 0.2 * d.tall && d.speed < 1.5 ? 'snuffle' : 'stand'; // he slows down before his nose goes to the ground
}
/** Nose down as he goes: along the ground. */
function trail(d, at = 0.03, sway = 0.15) { const b = d.body; const slow = d.speed < 1.5; d.want = slow ? 'snuffle' : 'stand'; b.sniffAt = null; b.nose = slow ? at : null; b.sway = sway; b.whiff = 1; }
function unsniff(d) { const b = d.body; if (d.want === 'snuffle') d.want = 'stand'; b.sniffAt = null; b.whiff = 0; b.nose = null; b.sway = 0; }
function puffs(d, dt, often = 1) { const T = d.next; T.sniff -= dt; if (T.sniff < 0) { T.sniff = (1 + R() * 1.6) / often; d.say('sniff', { level: 0.7 }); } }
/** Stands at what he chose with his nose on it, moving it about a little. */
function study(d, dt) {
  const t = d.thing, f = t.face, s = d.body.clock, y = d.ground(f.x, f.z) + Math.max(0.03, Math.min(t.h, 0.55 * d.tall) + Math.sin(s * 1.7) * 0.015);
  const side = Math.sin(s * 1.1) * 0.022 + Math.sin(s * 2.9) * 0.008, x = f.x + f.nx * 0.022 + f.nz * side, z = f.z + f.nz * 0.022 - f.nx * side, reach = Math.max(0.3 * d.reach, ahead(d));
  place(d, x + f.nx * reach, z + f.nz * reach, Math.atan2(-f.nx, -f.nz), 1.3, 0.3);
  sniffAt(d, x, y, z); puffs(d, dt, 1.6);
}
/** Goes to stand before it. True when he is there. */
function approach(d, dt, top) {
  const t = d.thing, f = t.face, far = Math.hypot(d.spotAt.x - d.place.x, d.spotAt.z - d.place.z), b = d.body;
  if (far > 0.45) { d.go(d.spotAt.x, d.spotAt.z, top, 0.25); b.nose = 0.1 * d.tall; b.whiff = 0.5; }
  else if (place(d, d.spotAt.x, d.spotAt.z, Math.atan2(-f.nx, -f.nz)) < 0.12 && Math.abs(near(Math.atan2(-f.nx, -f.nz) - b.yaw)) < 0.5) return true;
  return false;
}
/** Over his shoulder and back: the hind paws throw grass, two or three kicks. True when done. */
function scraping(d, dt) {
  const b = d.body, was = b.scrape;
  d.wish = 0; b.scrape = (was || 0) + dt;
  const k = Math.floor((b.scrape - 0.1) / 0.42);
  if (k > Math.floor((was - 0.1) / 0.42) && k >= 0 && k < d.kicks) {
    const sin = Math.sin(b.yaw), cos = Math.cos(b.yaw), s = k % 2 ? -1 : 1;
    a.set(d.place.x - sin * 0.34 * d.reach + cos * s * 0.11 * d.reach, 0, d.place.z - cos * 0.34 * d.reach - sin * s * 0.11 * d.reach); a.y = d.ground(a.x, a.z);
    d.dust.kick(a, 4.5, bare(a.x + origin.x, a.z + origin.z) > 0.4 ? 1 : 0, { x: sin, z: cos });
    d.sound.dogStep?.(d.far, d.pan, 4, d.place);
  }
  if (b.scrape < d.kicks * 0.42) return false;
  b.scrape = 0; return true;
}

export const WAYS = {
  /** His own affairs put away: whatever he was about, this leaves none of it behind. */
  tidy() {
    const b = this.body; if (this.last === 'squat') b.squint = 0; b.lick = 0; b.gape = 0; unsniff(this); b.hikeSide = 0; b.scrape = 0; b.tailUp = 0; this.pause = 0; this.thing = null;
  },

  /** Nose down: along a line on the ground, the head swinging, to something good, a long look at it with the nose, and a huff. */
  sniff(dt) {
    const b = this.body, n = this.nature, s = this.stride;
    b.wag = 0.5;
    if (s.speed > 0.5 || !n) { // on the move: a line followed beside him
      if (!this.part) { this.part = 9; this.around(2.6, 7); }
      this.go(this.goal.x, this.goal.z, 0.95, 0.3); trail(this, 0.03, 0.13); puffs(this, dt); return;
    }
    if (!this.part) {
      unsniff(this); this.part = 1; this.since = 0;
      if (!(this.lastThing !== 'line' && R() < 0.3) && n.choose(this, n.things(this, 9), 0.56 * this.reach)) this.part = 2;
      else this.around(2.6, 7);
      this.lastThing = this.part === 1 ? 'line' : 'thing';
    }
    this.since += dt;
    if (this.part === 1) { // the line: slow, and stopping over a place now and then
      const far = this.go(this.goal.x, this.goal.z, 0.55 + 0.35 * Math.max(0, Math.sin(this.t * 0.9)), 0.3);
      trail(this, 0.025, 0.17); puffs(this, dt);
      if (far < 0.4 || this.since > 9) this.part = 0;
    } else if (this.part === 2) { b.sway = 0.05; if (approach(this, dt, 0.9)) { this.part = 3; this.pause = 0; this.enough = rand(2.2, 4.5); this.t = Math.min(this.t, this.long - this.enough - 1); } else if (this.since > 9) this.part = 0; }
    else if (this.part === 3) {
      study(this, dt); this.pause += dt;
      if (this.pause > this.enough) { unsniff(this); this.pause = 0; this.part = 4; this.since = 0; this.say('huff', { level: 0.8 }); }
    } else { this.wish = 0; if (this.since > 0.7) this.part = 0; }
    if (this.t > this.long - 0.6 && R() < dt * 0.5 && this.part !== 3) this.sneeze();
  },

  /** An upright thing: a second or two with the nose, side on to it, the weight onto three legs, and up goes the fourth. */
  mark(dt) {
    const b = this.body, n = this.nature, L = n.leavings;
    if (!this.part) {
      const had = this.boss && n.spot && n.clock - n.spot.when < 200;
      const list = had ? [{ ...n.spot.thing, x: n.spot.thing.x - origin.x, z: n.spot.thing.z - origin.z }] : n.things(this, 14, true);
      const tufts = () => Array.from({ length: 6 }, () => { const h = b.yaw + rand(-1.6, 1.6), r = rand(1.5, 4); return { kind: 'bush', x: this.place.x + Math.sin(h) * r, z: this.place.z + Math.cos(h) * r, h: 0.2, r: 0.04 }; }).filter((q) => n.outdoors(q.x, q.z)); // out in the open a tall tuft of grass has to do
      if (!n.choose(this, list, 0.56 * this.reach) && !n.choose(this, tufts(), 0.56 * this.reach)) { n.due.mark = Math.min(n.due.mark, 40); this.t = 99; return; } // nothing he can get at: soon again
      this.part = 1; this.since = 0;
    }
    const t = this.thing; if (!t) { this.t = 99; return; }
    const f = t.face;
    this.since += dt; b.wag = 0.3;
    if (this.part === 1) { if (approach(this, dt, 1.3)) { this.part = 2; this.since = 0; this.enough = rand(1.1, 2.2) + (this.boss ? 0.8 : 0); } else if (this.since > 12) { n.due.mark = Math.min(n.due.mark, 40); this.t = 99; } }
    else if (this.part === 2) {
      study(this, dt);
      if (this.since > this.enough) { // which side he turns to it: the shorter way round
        unsniff(this); this.part = 3; this.since = 0;
        const turned = (s) => Math.abs(near(Math.atan2(f.nx, f.nz) + PI - s * PI / 2 - b.yaw));
        this.flank = Math.abs(turned(1) - turned(-1)) < 0.3 ? (R() < 0.5 ? 1 : -1) : turned(1) < turned(-1) ? 1 : -1;
      }
    } else if (this.part === 3) { // side on: his hip a hand or so off it
      const s = this.flank, yaw = Math.atan2(f.nx, f.nz) + PI - s * PI / 2, out = 0.2 * this.tall + 0.11 * this.reach + 0.05, back = 0.2 * this.reach;
      const far = place(this, f.x + f.nx * out + Math.sin(yaw) * back, f.z + f.nz * out + Math.cos(yaw) * back, yaw, 1.8, 0.5);
      if (far < 0.07 && Math.abs(near(yaw - b.yaw)) < 0.22 && this.still || this.since > 5) { this.part = 4; this.since = 0; this.enough = R() < 0.25 ? 1 : rand(2, 4); this.patch = null; this.low = null; this.drip = 0; }
    } else if (this.part === 4) {
      const s = this.flank, sin = Math.sin(b.yaw), cos = Math.cos(b.yaw), p = this.place;
      b.side = s; this.want = 'hike'; b.tailUp = 0.5;
      if (this.since > 0.35) b.hikeSide = s;
      if (this.since < 1.2 || this.since > this.enough) b.look = this.eyed.set(p.x + sin * 3 - cos * s, p.y + 0.6 * this.tall, p.z + cos * 3 + sin * s); // he looks into the distance
      const run = this.since - 0.85;
      if (run > 0 && this.since < this.enough + 0.9) {
        // from under his belly, out to the side, falling as drops do, onto the thing
        a.set(p.x - sin * 0.10 * this.reach + cos * s * 0.06 * this.reach, p.y + 0.31 * this.tall, p.z - cos * 0.10 * this.reach - sin * s * 0.06 * this.reach);
        const y = this.ground(f.x, f.z), flight = 0.2, ebb = Math.min(1, (this.enough + 0.9 - this.since) * 2.5);
        const hit = this.hit ??= { x: 0, z: 0, r: 0 }; hit.x = t.hx ? f.x - f.nx * 9 : t.x; hit.z = t.hx ? f.z - f.nz * 9 : t.z; hit.r = t.hx ? 9 : Math.hypot(f.x - t.x, f.z - t.z);
        for (this.drip += dt * 60; this.drip >= 1; this.drip--) {
          const lag = R() * dt, v = c.set((f.x - a.x) / flight + rand(-0.09, 0.09), ((y + 0.22 * this.tall - a.y) / flight + 4.9 * flight) * ebb + rand(-0.08, 0.08), (f.z - a.z) / flight + rand(-0.09, 0.09));
          L.drop(a, v, hit).at.addScaledVector(v, lag);
        }
        if (run > flight) {
          const proud = t.kind === 'trunk' || t.kind === 'post' ? 0.012 : 0.004; // bark is uneven: clear of its ridges
          if (t.kind !== 'bush') this.patch ??= L.wet(f.x + f.nx * proud, y + 0.19 * this.tall, f.z + f.nz * proud, f.nx, f.nz, t.kind === 'post' ? 0.6 * t.r : undefined); // among leaves there is nothing flat to darken
          this.low ??= L.wet(f.x + f.nx * 0.05, this.ground(f.x + f.nx * 0.05, f.z + f.nz * 0.05) + 0.003, f.z + f.nz * 0.05);
          if (this.patch) L.feed(this.patch, dt * b.size); L.feed(this.low, dt * 0.7 * b.size);
        }
      }
      if (this.since > this.enough + 1) {
        if (!this.boss) n.spot = { x: f.x, z: f.z, r: 0.03, when: n.clock, answered: false, thing: { ...t, face: null, x: t.x + origin.x, z: t.z + origin.z } };
        this.part = 5; this.since = 0; b.hikeSide = 0; b.tailUp = 0; this.kicks = R() < 0.34 ? 2 + (R() < 0.5 ? 1 : 0) : 0;
      }
    } else if (this.part === 5) { if (this.since > 0.55) { this.part = this.kicks ? 6 : 7; this.since = 0; } }
    else if (this.part === 6) { if (scraping(this, dt)) { this.part = 7; this.since = 0; } }
    else if (this.since > 0.4) this.t = 99;
  },

  /** A place on the grass, a turn or two on it, and down on bent hocks; then up, a few kicks, and off light. */
  squat(dt) {
    const b = this.body, n = this.nature, s = this.stride, p = this.place;
    if (!this.part) {
      const h = n.her, keep = h?.on ? h.place : s.place, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
      let found = false;
      for (let i = 0; i < 24 && !found; i++) {
        const way = R() * 2 * PI, far = rand(1.5, 5 + i * 0.6), x = p.x + Math.sin(way) * far, z = p.z + Math.cos(way) * far, dx = x - s.place.x, dz = z - s.place.z;
        const fore = dx * sin + dz * cos, side = dx * cos - dz * sin;
        if (!n.outdoors(x, z) || bare(x + origin.x, z + origin.z) > 0.3 || Math.hypot(x - keep.x, z - keep.z) < 3 || Math.hypot(dx, dz) < 2.4 || fore > 0 && fore < 9 && Math.abs(side) < 2) continue;
        this.path.around(x, z, 5);
        if (!this.path.open(x, z, this.half + 0.35) || this.path.clear(p.x, p.z, way, far) < far - 0.2) continue;
        this.goal.set(x, 0, z); found = true;
      }
      if (!found) { n.due.squat = 40; this.t = 99; return; } // no grass within reach: later
      this.part = 1; this.since = 0;
    }
    this.since += dt;
    if (this.part === 1) { // about, nose down
      const far = this.go(this.goal.x, this.goal.z, 0.9, 0.25); trail(this, 0.04); puffs(this, dt); b.wag = 0.3;
      if (far < 0.35 || this.since > 12) { unsniff(this); this.part = 2; this.since = 0; this.turned = 0; this.turnWay = R() < 0.5 ? 1 : -1; this.rounds = rand(1.1, 1.8) * 2 * PI; }
    } else if (this.part === 2) { // round on the spot, once or twice
      this.course = b.yaw + this.turnWay * 1.1; this.wish = 0.42 * Math.sqrt(b.size); this.turned += Math.abs(this.spin) * dt; trail(this, 0.1 * this.tall, 0); b.whiff = 0.6;
      if (this.turned > this.rounds || this.since > 8) { unsniff(this); this.part = 3; this.since = 0; this.enough = rand(4.5, 8); this.count = 1 + Math.floor(R() * 3); this.fell = 0; }
    } else if (this.part === 3) {
      const sin = Math.sin(b.yaw), cos = Math.cos(b.yaw);
      this.want = 'squat'; b.tailUp = 1; b.wag = 0; b.squint = 0.3; b.proud = -0.25;
      const at = Math.sin(this.since * 0.9 + 1), hand = this.turnWay; // a worried look about him: ahead, then round at whoever might be watching
      b.look = at > 0.4 ? this.eyed.set(p.x + sin * 2 + cos * hand * 2.2, p.y + 0.7 * this.tall, p.z + cos * 2 - sin * hand * 2.2) : this.eyed.set(p.x + sin * 3, p.y + 0.55 * this.tall, p.z + cos * 3);
      const step = (this.since - 1.6) % 2.1; // and now and then a small step forward, without getting up
      if (this.since > 1.6 && step < 0.45) { b.shove.x += sin * 0.13 * b.size; b.shove.z += cos * 0.13 * b.size; } // short steps: a longer one folds a small leg shut
      if (this.fell < this.count && this.since > 1.5 + this.fell * (this.enough - 2.5) / this.count) {
        this.fell++;
        a.set(p.x - sin * 0.34 * this.reach, p.y + 0.2 * this.tall, p.z - cos * 0.34 * this.reach);
        n.leavings.piece(a, 0.019 * b.size + 0.004, b.yaw);
      }
      if (this.since > this.enough) { this.part = 4; this.since = 0; b.squint = 0; b.proud = 0; b.tailUp = 0.3; }
    } else if (this.part === 4) { // up, and two steps on
      if (this.since > 0.6 && b.pose === 'stand') this.go(p.x + Math.sin(b.yaw) * 2, p.z + Math.cos(b.yaw) * 2, 0.7, 0.1);
      if (this.since > 1.9) { this.part = 5; this.since = 0; this.kicks = 3; }
    } else if (this.part === 5) {
      if (this.since > 0.3 && scraping(this, dt)) { this.part = 6; this.since = 0; this.around(2.6, 6); }
    } else { this.go(this.goal.x, this.goal.z, 2.4 * this.pace, 0.4); b.wag = 1; b.proud = 0.4; if (this.since > 1.8) this.t = 99; }
  },

  /** The two of them: up in a curve, noses first, then nose to tail and slowly round, tails going. */
  greet(dt) {
    const n = this.nature;
    if (!n.meet) { if (this.t > 0.5 || !n.greet(this)) this.t = 99; return; }
    const m = n.meet, b = this.body, big = this === m.big, o = big ? m.boss : m.big, p = this.place, q = o.place, ob = o.body;
    b.wag = this.boss ? 0.45 : 1; b.proud = this.boss ? 1 : -0.45; // the boss stands tall; the other comes low and polite
    if (m.part === 'come') {
      const head = Math.atan2(q.x - p.x, q.z - p.z), far = Math.hypot(q.x - p.x, q.z - p.z);
      if (this.boss) { this.face(q.x, q.z); if (Math.abs(this.turn) < 0.45) this.turn = 0; b.look = this.eyed.set(q.x, q.y + 0.6 * o.tall, q.z); return; }
      const reach = Math.max(0.45 * this.reach, ahead(this)) + Math.max(0.45 * o.reach, ahead(o)) + 0.02, at = ob.yaw + m.side * 0.55, x = q.x + Math.sin(at) * reach, z = q.z + Math.cos(at) * reach;
      b.look = this.eyed.copy(ob.noseAt);
      if (far > reach + 0.7) { const h = head + m.side * clamp((far - reach) * 0.3, 0.2, 0.8); this.goal.set(x, 0, z); this.go(p.x + Math.sin(h) * 3, p.z + Math.cos(h) * 3, clamp(far * 0.6, 0.7, 2.6), 0.1); } // in a curve, not head on
      else if (place(this, x, z, at + PI, 1.6, 0.55) < 0.14 && Math.abs(near(at + PI - b.yaw)) < 0.35 || m.t > 9) { m.part = 'noses'; m.t = 0; m.at.copy(b.noseAt).add(ob.noseAt).multiplyScalar(0.5); m.x = m.at.x; m.z = m.at.z; }
      if (m.t > 11) n.done();
    } else if (m.part === 'noses') { // two centimeters between them
      const mid = a.set(m.x, m.at.y, m.z), dx = p.x - mid.x, dz = p.z - mid.z, l = Math.hypot(dx, dz) || 1;
      mid.y = this.ground(m.x, m.z) + 0.74 * Math.min(this.tall, o.tall); // as high as the smaller one reaches: the other comes down to him
      if (big) { m.at.y = mid.y; const reach = Math.max(0.35 * this.reach, ahead(this)); place(this, m.x + dx / l * (reach + 0.02), m.z + dz / l * (reach + 0.02), Math.atan2(-dx, -dz), 1.2, 0.45); }
      else { this.wish = 0; const reach = Math.max(0.35 * this.reach, ahead(this)); place(this, m.x + dx / l * (reach + 0.02), m.z + dz / l * (reach + 0.02), Math.atan2(-dx, -dz), 0.8, 0.3); }
      sniffAt(this, mid.x + dx / l * 0.018, mid.y, mid.z + dz / l * 0.018); b.nose = null; puffs(this, dt, 1.5);
      if (big && (m.t > 1.5 && b.noseAt.distanceTo(ob.noseAt) < 0.08 || m.t > 3)) { m.part = 'round'; m.t = 0; m.x = (p.x + q.x) / 2; m.z = (p.z + q.z) / 2; m.angle = Math.atan2(p.x - m.x, p.z - m.z); m.turn = Math.cos(m.angle) * Math.sin(b.yaw) - Math.sin(m.angle) * Math.cos(b.yaw) >= 0 ? 1 : -1; m.long = rand(2.6, 3.8); }
    } else { // nose to tail, and round
      if (big) m.angle += dt * 0.7 * m.turn * clamp(m.t - 0.7, 0, 1);
      const s = big ? 1 : -1, R0 = 0.13 * (this.reach + o.reach) / 2 + 0.11, nx = Math.sin(m.angle), nz = Math.cos(m.angle), tx = nz * m.turn, tz = -nx * m.turn;
      const along = 0.1 * (this.reach + o.reach) / 2; // each a little back from the other's end, so the nose comes round to it
      place(this, m.x + s * (nx * R0 - tx * along), m.z + s * (nz * R0 - tz * along), Math.atan2(s * tx, s * tz), 1.6, 0.5);
      const rear = a.set(q.x - Math.sin(ob.yaw) * 0.44 * o.reach, q.y + 0.46 * o.tall, q.z - Math.cos(ob.yaw) * 0.44 * o.reach);
      const gap = Math.hypot(rear.x - b.noseAt.x, rear.z - b.noseAt.z);
      sniffAt(this, rear.x, Math.min(rear.y, p.y + 0.66 * this.tall), rear.z, gap < 0.2 ? 1 : 0.4); b.nose = null; puffs(this, dt, 1.5);
      if (big && m.t > m.long) {
        const how = R(), small = m.boss; n.done();
        if (how < 0.35) { this.begin('shake', 1.6); small.begin('shake', 1.6); }
        else if (how < 0.55) this.begin('bow', 5.5);
      }
    }
  },

  /** Up to the horse's muzzle with his nose, and the horse lets his head down to it. */
  nose(dt) {
    const b = this.body, n = this.nature, s = this.stride, h = n.habits, p = this.place, sin = Math.sin(s.yaw), cos = Math.cos(s.yaw);
    if (s.speed > 0.2 || this.part && this.part < 3 && h.nuzzle !== this && (h.act !== 'none' && h.act !== 'graze' || h.loved)) { if (h.nuzzle === this) h.nuzzle = null; this.t = 99; return; }
    if (!this.part) { if (!n.headFree) { this.t = 99; return; } this.part = 1; this.since = 0; }
    this.since += dt; b.wag = 0.6;
    const front = h.lip() && h.front, mx = front.x, mz = front.z;
    if (this.part === 1) { // round to stand before him, never across his feet
      const x = s.place.x + sin * 2.5, z = s.place.z + cos * 2.5, far = Math.hypot(x - p.x, z - p.z);
      b.look = this.eyed.set(mx, front.y, mz);
      if (far > 0.5) this.go(x, z, 1.4, 0.25);
      else { place(this, x, z, s.yaw + PI); if (Math.abs(near(s.yaw + PI - b.yaw)) < 0.3) { this.part = 2; this.since = 0; this.met = 0; h.nuzzle = this; } }
      if (this.since > 14) this.t = 99;
    } else if (this.part === 2) {
      const reach = Math.max(0.4 * this.reach, ahead(this)), off = this.licks ? -0.006 : 0.028, x = mx + sin * (off + reach), z = mz + cos * (off + reach);
      place(this, x, z, s.yaw + PI, 1.3, 0.3);
      sniffAt(this, mx + sin * (off + 0.007), front.y, mz + cos * (off + 0.007), this.met ? 1 : 0.4); b.nose = null; puffs(this, dt);
      const gap = b.noseAt.distanceTo(front);
      if (gap < 0.025 && !this.licks) { b.shove.x += sin * 0.3; b.shove.z += cos * 0.3; }
      if (gap < 0.09 || this.met) this.met += dt;
      const lick = this.met > 1 ? n.pals?.lick(this, dt, front) : 0; // now and then a lick or three (pals.js)
      if (lick === 2 || !lick && (this.met > 2.8 || this.since > 9)) { this.part = 3; this.since = 0; unsniff(this); h.nuzzle = null; this.say('huff', { level: 0.7 }); }
    } else { this.wish = 0; if (this.since > 0.5) this.t = 99; }
  },

  /** Her hand hangs at her side: a cold nose to it. A small dog makes do with her boot. */
  hand(dt) {
    const b = this.body, n = this.nature, h = n.her, p = this.place;
    if (!h?.on || h.speed > 0.4) { this.t = 99; return; }
    const sin = Math.sin(h.yaw), cos = Math.cos(h.yaw);
    if (!this.part) { this.part = 1; this.since = 0; this.flank = (p.x - h.place.x) * cos - (p.z - h.place.z) * sin >= 0 ? 1 : -1; }
    this.since += dt; b.wag = 0.8;
    const low = this.tall < 0.7, out = low ? 0.12 : 0.27, x = h.place.x + cos * this.flank * out + sin * 0.08, z = h.place.z - sin * this.flank * out + cos * 0.08, y = h.place.y + (low ? 0.2 : 0.72);
    const ux = cos * this.flank, uz = -sin * this.flank, reach = Math.max(0.45 * this.reach, ahead(this)), tx = x + ux * (reach + 0.02), tz = z + uz * (reach + 0.02);
    if (Math.hypot(tx - p.x, tz - p.z) > 0.8) { this.go(tx, tz, 1.6, 0.4); b.look = this.eyed.set(x, y, z); }
    else { place(this, tx, tz, Math.atan2(-ux, -uz)); sniffAt(this, x + ux * 0.025, y, z + uz * 0.025); puffs(this, dt); if (b.noseAt.distanceTo(a.set(x, y, z)) < 0.12) this.pause += dt; }
    if (this.pause > 2.4 || this.since > 10) this.t = 99;
  },
};
