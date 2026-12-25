/**
 * Water, as a dog knows it. He gets thirsty, soonest after a run and in the heat, and goes where there is some: a pond,
 * the dogs' pan by the barn, or for Cuervo the stock tank. He notices when he is standing in it: he looks down at it and
 * smells it, goes slower and lifts his feet higher, will not sit or lie down in it, drinks if he wants to and bats at it
 * if he does not. Out on the bank he shakes himself, and drips, and his legs stay dark till they are dry.
 */
import * as THREE from 'three/webgpu';
import { origin } from '../world/space.js';
import { edge, pondsNear, water } from '../world/height.js';
import { PAN, troughDrop } from '../world/barn.js';
import { Dog } from './dog.js';
import { PRIVATE, ahead, place } from './nature.js';
import { lay, plant, sets } from './pals.js';

const { clamp, lerp } = THREE.MathUtils, R = Math.random, rand = (a, b) => a + R() * (b - a), PI = Math.PI;
const near = (a) => Math.atan2(Math.sin(a), Math.cos(a)), soft = (x, a, b) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const deep = (x, z) => water(x + origin.x, z + origin.z), a = new THREE.Vector3(), b = new THREE.Vector3();
const DRY = new Set(['sit', 'lie', 'belly', 'bow', 'snuffle', 'squat']); // not in the water, thank you
const DROP = 0.0042;

export class Wet {
  constructor(dog) {
    this.dog = dog; this.thirst = rand(0.15, 0.4); this.deep = 0; this.known = false; this.out = 99; // out: seconds since he stood in it
    this.level = 0; this.dipped = false; this.line = 0; this.damp = 0; this.due = false; this.shaking = -1; this.looking = 0; this.fell = 0; this.bored = 0; // line: how high it came up him, m
  }

  /** He is standing in it. */
  get standing() { return this.deep > 0.02; }
  /** 1 on dry land, less the deeper he wades. */
  get drag() { return this.standing ? 1 - 0.55 * soft(this.deep / this.dog.tall, 0.02, 0.24) - (this.looking > 0 ? 0.2 : 0) : 1; }
  /** What he holds himself like, as far as the water lets him. */
  allows(pose) { return !(this.standing && DRY.has(pose)); }

  update(dt) {
    const d = this.dog, body = d.body, p = d.place, sin = Math.sin(body.yaw) * 0.26 * d.reach, cos = Math.cos(body.yaw) * 0.26 * d.reach;
    this.deep = 0; for (const k of [1, -1]) { const x = p.x + sin * k, z = p.z + cos * k, w = deep(x, z); if (w > this.deep) { this.deep = w; this.level = d.ground(x, z) + w - p.y; } } // level: its top, over the ground he stands on
    body.wade = this.deep / d.size;
    this.thirst = clamp(this.thirst + dt * (0.0011 + 0.0045 * body.pant + 0.003 * d.puff) - (body.lap > 0 ? dt * 0.12 : 0), 0, 1);
    if (this.standing) {
      this.out = 0; this.damp = 1; this.line = Math.max(this.line, this.deep + 0.02 * d.tall + 0.012 * Math.min(d.speed, 6)); this.shaking = -1;
      if (this.line > 0.05 * d.tall) this.due = true;
      if (!this.known) { this.known = true; if (d.speed < 3.5 && d.doing !== 'drink') { this.looking = 2.2; d.say('sniff', { level: 0.7 }); } }
    } else {
      this.out += dt; this.damp = Math.max(0, this.damp - dt / 150); if (!this.damp) this.line = 0;
      if (this.out > 6) this.known = false;
      if (this.looking > 0) { this.looking = 0; this.lift(); }
      if (this.due && this.out > 0.7 && this.out < 40 && this.shaking < 0 && d.speed < 1.6 && body.pose === 'stand' && !PRIVATE.has(d.doing) && !d.touch && d.doing !== 'drink' && d.doing !== 'game') { this.due = false; this.shaking = 0; d.say('flap'); d.sound.play('jingle', { at: p }); }
    }
    if (this.looking > 0 && !d.called && (this.dipped || body.nose === null && (!body.look || d.doing === 'follow'))) { // oh: water
      this.looking -= dt; const far = 0.62 * d.reach;
      body.look = d.eyed.set(p.x + sin / 0.26 / d.reach * far, p.y + this.level, p.z + cos / 0.26 / d.reach * far); body.hark = 1; body.wag = Math.max(body.wag, 0.5);
      if (this.looking < 1.5 && this.looking > 0.4 && d.speed < 0.6) { this.dipped = true; body.nose = this.level + 0.03; body.whiff = 1; } else this.lift();
    }
    if (body.nose !== null && this.standing && body.nose < this.level + 0.012) body.nose = this.level + 0.012; // his nose is for air
    if (this.shaking >= 0) this.shake(dt);
    if (body.shake > 0.05 && this.damp > 0.15) this.fling(body.shake, dt);
    this.drips(dt);
    d.dog.soak?.value.set(this.line / d.size, soft(this.damp, 0, 0.5) * (this.line ? 1 : 0));
  }

  /** Head up from it again. */
  lift() { if (this.dipped) { this.dipped = false; this.dog.body.nose = null; this.dog.body.whiff = 0; } }

  /** From his nose to his tail. */
  shake(dt) {
    const d = this.dog, body = d.body, t = this.shaking += dt, k = Math.sin(PI * clamp((t - 0.05) / 1.35, 0, 1)) ** 0.6;
    d.wish = 0; d.turn = 0; body.look = null; body.nose = null; body.shake = k;
    if (t > 1.45) { this.shaking = -1; body.shake = 0; this.damp *= 0.72; }
  }
  /** And it all flies off. */
  fling(k, dt) {
    const d = this.dog, body = d.body;
    for (let n = k * this.damp * dt * 900 * Math.sqrt(d.tall); n > 0; n--) if (n > 1 || R() < n) {
      const along = rand(-0.30, 0.34) * d.reach, round = rand(-0.2, PI + 0.2), r = 0.13 * d.tall, sin = Math.sin(body.yaw), cos = Math.cos(body.yaw), out = Math.cos(round), up = Math.sin(round), fast = rand(1.2, 3.1) * Math.sqrt(d.tall), way = R() < 0.5 ? 1 : -1;
      a.set(d.place.x + sin * along + cos * out * r, d.place.y + 0.46 * d.tall + up * r, d.place.z + cos * along - sin * out * r);
      // off the coat as it whips round: out from him, and along the way it was turning
      b.set(cos * (out - up * way) * fast, (up * 0.8 + out * way) * fast * 0.8 + 0.4, -sin * (out - up * way) * fast);
      d.dust?.fling(a, b, d.place.y - 0.02, rand(0.7, 1.7) * DROP);
    }
  }

  /** It runs off his belly and his elbows, fast at first. */
  drips(dt) {
    const d = this.dog; if (this.standing || this.damp < 0.45 || !this.line) return;
    if ((this.fell -= dt) > 0) return;
    this.fell = rand(0.04, 0.16) / Math.max(0.12, (this.damp - 0.42) * 1.9);
    const l = d.body.legs[Math.floor(R() * 4)], up = Math.min(this.line, 0.4 * d.tall) * rand(0.3, 1);
    d.dust?.drip(a.copy(l.at).multiplyScalar(d.size).setY(l.at.y * d.size + up + 0.02), l.at.y * d.size, DROP * 0.9);
  }

  /** What next, when there is water in it. True if that settles it. */
  choose() {
    const d = this.dog, s = d.stride;
    if (this.standing) {
      if (this.thirst > 0.25 && d.last !== 'drink' && d.doing !== 'drink') { d.pool = pondsNear(d.place.x + origin.x, d.place.z + origin.z, 34)[0]; if (d.pool) { d.begin('drink', 26); return true; } }
      if (s.speed < 0.5 && d.doing !== 'dabble' && this.deep < 0.2 * d.tall && R() < 0.6) { d.begin('dabble', 9); return true; }
      if (s.speed < 0.5) { d.begin('ashore', 9); return true; }
      return false;
    }
    if (d.doing === 'drink') return false;
    const with_ = d.nature?.habits.act === 'drink'; // his horse is at it: so is he, sooner
    if (s.speed < 0.5 ? this.thirst > (with_ ? 0.2 : 0.55) : this.thirst > 0.7) return this.quench(s.speed < 0.5 ? 45 : 14);
    return false;
  }

  /** Off to the nearest water within so many meters, if there is any. */
  quench(far = 45) {
    const d = this.dog, p = d.place, x = p.x + origin.x, z = p.z + origin.z, pan = Math.hypot(PAN.x - x, PAN.z - z), pool = pondsNear(x, z, far)[0] ?? null;
    if (d.tank?.()) return true;
    if (pan < Math.min(far, 28) && Dog.all.every((o) => o === d || o.pool !== PAN || o.doing !== 'drink' || !o.boss)) d.pool = PAN; else if (pool) d.pool = pool; else return false;
    d.begin('drink', 26); return true;
  }
}

/** Up to it and down to it: the edge of a pond, or the pan. */
function drink(dt) {
  const p = this.place, body = this.body, q = this.pool, w = this.wet; if (!q) { this.t = 99; return; }
  const pan = q === PAN, near_ = this.reach < 0.8 ? 0.10 : 0.05, wx = q.x - origin.x, wz = q.z - origin.z, T = this.next;
  const first = !this.boss && Dog.all.find((o) => o.boss && o.doing === 'drink' && o.part === 2 && Math.hypot(o.place.x - p.x, o.place.z - p.z) < 6); if (first) { this.give(first); return; } // not before he has had his
  if (!this.part) {
    this.part = 1; this.sips = 0; const to = Math.atan2(p.x - wx, p.z - wz);
    if (!pan) { // the real waterline on his side of it, and he stands back from that by his own neck
      let x = 0, z = 0; for (let k = 1.4; k > 0.5; k -= 0.02) { const [ex, ez] = edge(q, to, k); x = ex - origin.x; z = ez - origin.z; if (deep(x, z) > 0.012 * this.reach) break; }
      const l = Math.hypot(x - wx, z - wz) || 1; this.goal.set(x + (x - wx) / l * 0.5 * this.reach, 0, z + (z - wz) / l * 0.5 * this.reach);
    }
    else { // whichever side of it is free
      this.brink = null;
      for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, PI]) {
        const h = to + off, back = Math.max(0.5 * this.reach, PAN.r + this.half + 0.06), x = wx + Math.sin(h) * back, z = wz + Math.cos(h) * back; this.path.around(x, z, 4);
        if (this.path.open(x, z, this.half * 0.8) && this.path.clear(x, z, h, 0.5) > 0.4) { this.brink = h; this.goal.set(x, 0, z); break; }
      }
      if (this.brink === null) { this.t = 99; return; }
    }
  }
  if (this.part === 1) {
    if (pan) {
      const h = this.brink, far = Math.hypot(this.goal.x - p.x, this.goal.z - p.z);
      this.goal.set(wx + Math.sin(h) * (near_ + 0.42 * this.reach), 0, wz + Math.cos(h) * (near_ + 0.42 * this.reach));
      if (far > 0.4) this.go(this.goal.x, this.goal.z, 2.6, 0.3);
      else if (place(this, this.goal.x, this.goal.z, h + PI) < 0.05 && Math.abs(near(h + PI - body.yaw)) < 0.25) { this.part = 2; this.t = 0; this.long = 4 + 9 * w.thirst; }
      if (this.t > 16) this.t = 99;
    } else {
      if (this.go(this.goal.x, this.goal.z, 3.5, 0.3 * this.reach) < 0.45 * this.reach && w.deep < 0.18 * this.tall) { const x = wx - this.goal.x, z = wz - this.goal.z, l = Math.hypot(x, z) || 1; this.goal.x += x / l * dt * 0.6; this.goal.z += z / l * dt * 0.6; } // and nearer, till it is under his nose
      const sin = Math.sin(body.yaw), cos = Math.cos(body.yaw);
      if (deep(p.x + sin * 0.55 * this.reach, p.z + cos * 0.55 * this.reach) > 0.015 * this.reach * this.reach && this.speed < 1) { this.part = 2; this.t = 0; this.long = 4 + 9 * w.thirst; } else if (this.t > 14) this.t = 99;
    }
  }
  if (this.part === 2) {
    const done = this.t > this.long - 1.6, level = pan ? p.y + PAN.water : q.y;
    if (pan) { // his nose over the middle of it
      const reach = Math.max(0.3 * this.reach, ahead(this)); place(this, wx + Math.sin(this.brink) * (near_ + reach), wz + Math.cos(this.brink) * (near_ + reach), this.brink + PI, 1.3, 0.25);
    }
    else if (!done && this.t > 0.7 && body.noseAt.y > level + 0.022 && w.deep < 0.2 * this.tall) { body.shove.x += Math.sin(body.yaw) * 0.22; body.shove.z += Math.cos(body.yaw) * 0.22; if (body.lap === 0) this.long += dt; } // the bank slopes: forepaws in, till he can reach
    this.want = done ? 'stand' : 'drink'; body.nose = done ? null : level - p.y + 0.012; body.lap = 0;
    if (!done && body.noseAt.y < level + 0.05) {
      body.lap = Math.max(0, Math.sin(this.t * 2 * PI * 3.4)); T.lap -= dt;
      if (T.lap < 0) {
        T.lap = 0.59; this.say('lap', { level: 0.8, rate: 0.94 + R() * 0.12 });
        if (pan) troughDrop(body.noseAt.x + origin.x, body.noseAt.z + origin.z, 0.6); else this.pools.drop(body.noseAt.x, body.noseAt.z, 0.13);
        if (R() < 0.5) this.dust?.drip(a.copy(body.noseAt).setY(level + 0.035), level, DROP);
      }
      if (w.thirst < 0.02) this.long = Math.min(this.long, this.t + 1.7); // that will do
    }
    this.puff = Math.max(0, this.puff - dt * 0.05);
    if (done) { // up, chops licked, some of it running off his chin
      const u = this.t - this.long + 1.6; body.lick = u > 0.4 ? Math.max(0, Math.sin((u - 0.4) * 9)) * 0.9 : 0;
      if (R() < dt * 7 * (1 - u / 2)) this.dust?.drip(a.copy(body.noseAt).setY(body.noseAt.y - 0.04 * this.tall), pan || !w.standing ? p.y : q.y, DROP);
      if (u > 1.5) { body.lick = 0; if (w.standing) this.begin(R() < 0.45 && w.deep < 0.2 * this.tall ? 'dabble' : 'ashore', 9); else if (R() < 0.35) this.begin('shake', 1.5); else this.t = 99; }
    }
  }
}

/** A paw at the water, and again: up, smack, and a rake back through it. */
function dabble(dt) {
  const w = this.wet, body = this.body, p = this.place, sin = Math.sin(body.yaw), cos = Math.cos(body.yaw), level = p.y + w.level;
  if (!this.part) { this.part = 1; this.strokes = 3 + Math.floor(R() * 4); this.done_ = 0; this.arm = null; this.first = R() < 0.5 ? 1 : -1; }
  if (!w.standing && !this.arm) { this.t = 99; return; }
  if (!this.arm) {
    body.wag = 0.9; body.look = this.eyed.set(p.x + sin * 0.7 * this.reach, level, p.z + cos * 0.7 * this.reach);
    if (this.stride.speed > 1 || this.done_ >= this.strokes) { if (this.done_ && this.boss) this.utter('yip', { level: 0.6 }); this.t = 99; return; }
    if (this.t < 0.7 || !this.still || body.legs.some((l) => !l.down)) return;
    this.arm = body.legs.find((l) => l.k && l.s === this.first); this.beat = 0; this.smacked = false; sets(this, this.arm, a.copy(this.arm.at).multiplyScalar(this.size)); this.held0 = a.y;
  }
  const l = this.arm, u = this.beat = this.beat + dt / 0.52, side = l.s * 0.085 * this.tall, T = this.tall, base = l.was0;
  // up and out ahead of him, down flat on it, and back along the bottom to where it stood
  const x = u < 0.42 ? soft(u, 0, 0.42) : u < 0.6 ? 1 : 1 - soft(u, 0.6, 1), ahead_ = lerp((base.x - p.x) * sin + (base.z - p.z) * cos, 0.40 * this.reach, x), across = lerp((base.x - p.x) * cos - (base.z - p.z) * sin, side, x);
  const high = Math.max(level + 0.15 * T, this.held0 + 0.17 * T), low = Math.max(this.ground(p.x + sin * ahead_ + cos * across, p.z + cos * ahead_ - sin * across), level - 0.05 * T);
  const y = u < 0.42 ? lerp(this.held0, high, soft(u, 0, 0.38)) : u < 0.58 ? lerp(high, low, ((u - 0.42) / 0.16) ** 1.6) : lerp(low, this.held0, soft(u, 0.6, 1)) + 0.02 * T * Math.sin(PI * clamp((u - 0.58) / 0.42, 0, 1));
  lay(l, p.x + sin * ahead_ + cos * across, y, p.z + cos * ahead_ - sin * across);
  body.look = this.eyed.set(l.spot.x + sin * 0.1, level, l.spot.z + cos * 0.1); body.wag = 1; body.hark = 1;
  if (!this.smacked && u > 0.53) {
    this.smacked = true; this.sound.paddle(0.7 * this.tall + 0.2, p); this.pools.drop(l.spot.x, l.spot.z, 0.6);
    this.dust?.splash(l.spot, level, 0.8 + 1.4 * T, { x: sin, z: cos });
  }
  if (u >= 1) { plant(this, l); this.arm = null; this.done_++; if (R() < 0.35) this.first *= -1; if (R() < 0.3) this.t = 0; }
}

/** Out of the water, by the nearest bank. */
function ashore() {
  const p = this.place;
  if (!this.part) {
    this.part = 1; const q = pondsNear(p.x + origin.x, p.z + origin.z, 34)[0]; if (!q) { this.t = 99; return; }
    const [x, z] = edge(q, Math.atan2(p.x + origin.x - q.x, p.z + origin.z - q.z), 1.35); this.goal.set(x - origin.x, 0, z - origin.z);
  }
  if (this.go(this.goal.x, this.goal.z, 1.5, 0.3) < 0.4 || !this.wet.standing && this.t > 1.5) this.t = 99;
}

Object.assign(Dog.prototype, { drink, dabble, ashore });
