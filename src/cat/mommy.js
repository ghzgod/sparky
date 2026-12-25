/**
 * Mommy's mind: a fat, sweet barn cat. Long rests up high where she watches, washes and dozes; then on to another place,
 * one jump at a time; a stroll, some sun, a drink. She never goes off with the horse. A hand on her and she purrs and makes
 * biscuits; Boozy would like to wrestle and she would not. Perches and routes are in world meters, her body in the scene.
 */
import * as THREE from 'three/webgpu';
import { pupil } from './look.js';
import { origin, onShift } from '../world/space.js';
import { height } from '../world/height.js';
import { Path } from '../game/path.js';
import { dogCircles } from '../game/walker.js';
import { CatBody, DRAPE } from './body.js';

const { clamp, lerp } = THREE.MathUtils, R = Math.random, PI = Math.PI;
const near = (a) => Math.atan2(Math.sin(a), Math.cos(a)), from = (a, b) => a + R() * (b - a), one = (list) => list[(R() * list.length) | 0];
const HOME = 14, REACH_UP = 1.75, ROUND = [[-0.1, 0.11], [0.08, 0.11]]; // m: how far from the barn doors she goes, how high a hand reaches, and along her, how thick
const PAW = 0.074; // half the width between her paws, m
const v = new THREE.Vector3(), NONE = [], ring = [];
const inBarn = (x, z) => Math.abs(x) < 6.5 && z < 0 && z > -20; // world
const narrow = (p) => p && Math.min(p.hx, p.hz) < 0.1;
const axisOf = (p) => p.turn + (p.hx >= p.hz ? PI / 2 : 0);
/** Of the two ways along a ledge, the one nearer yaw. */
const along = (p, yaw) => { const a = axisOf(p); return near(Math.cos(yaw - a) >= 0 ? a : a + PI); };

export class Mommy {
  /** pet: loadPet('mommy', { scale: 0.55 }). perches: makePerches({ barn }). cuervo, boozy: the dogs. */
  constructor({ pet, perches, barn, stride, walker, camera, sound, trees, cuervo, boozy }) {
    const P = this.P = perches;
    this.pet = pet; this.root = pet.root; this.barn = barn; this.stride = stride; this.walker = walker; this.camera = camera; this.sound = sound; this.cuervo = cuervo; this.boozy = boozy;
    const cat = this.cat = this.body = new CatBody(pet, P.floor);
    this.place = cat.place; this.sizes = ROUND; this.path = new Path(NONE, trees, 0.12);
    this.placed = false; this.vetted = 0; this.doing = 'rest'; this.t = 0; this.long = 60; this.job = null; this.kind = 'high'; this.spot = null; this.last = []; this.speed = 0; this.far = Infinity; this.name = 'mommy';
    this.touch = 0; this.love = 0; this.rubbing = 0; this.part = 'back'; this.hand = new THREE.Vector3(); this.eyed = new THREE.Vector3(); this.watch = null;
    this.faces = null; this.stare = { t: 0, on: 0, behind: 0, bored: {}, calm: 0 }; this.turnTo = null;
    this.next = { pose: 20, act: 6, meow: 30, legs: 40, tussle: 45, polite: 30 }; this.unseen = 0; this.circles_ = []; this.trunk = [{ x: 0, z: 0, r: 0.15 }, { x: 0, z: 0, r: 0.15 }]; this.was = { x: 0, z: 0 };
    this.log = null; // a test may give a list: what she does is noted in it
    cat.onLand = () => this.sound.dogStep?.(this.far, 0, 1.2, this.place);
    cat.footing = (out, size) => {
      const p = P.at(this.place.x * size, this.place.z * size, cat.top), x = out.x * size, z = out.z * size; // asked while everything is in her own units
      if (!p || P.floor(x, z, cat.top) > cat.top - 0.06) return;
      P.keep(p, x, z, v, 0.012); out.x = v.x / size; out.z = v.z / size;
    };
    onShift((dx, dz) => { cat.shift(dx, dz); this.hand.x += dx; this.hand.z += dz; this.was.x += dx; this.was.z += dz; });
    if (cuervo) cuervo.polite = (dt) => this.sniffed(cuervo, dt);
    if (cuervo) cuervo.tabby = this;
    if (boozy) boozy.cat = this;
  }

  // ---------------------------------------------------------------- where she is
  get wx() { return this.place.x + origin.x; }
  get wz() { return this.place.z + origin.z; }
  /** How far what she stands on is above the ground, m. */
  get up() { return this.cat.top - height(this.wx, this.wz); }
  /** The surface under her, or null on the ground. */
  get perch() { return this.P.at(this.place.x, this.place.z, this.cat.top); }
  /** Down where hooves and paws go. */
  get grounded() { return this.placed && !this.cat.jumping && this.up < 0.15; }
  /** Down where people and dogs must not walk through her (not while she is winding round someone's legs: that is her doing). */
  get underfoot() { return this.grounded && this.doing !== 'legs'; }
  /** A hand can get to her. */
  get reachable() { return this.placed && !this.cat.aloft && this.up < (this.walker.on ? REACH_UP : 2.1) && this.root.visible; }
  note(what) { this.log?.push({ what, x: +this.wx.toFixed(2), z: +this.wz.toFixed(2), y: +this.cat.top.toFixed(2) }); }

  /** Her round parts for hands and feet: none when nobody can get to her. */
  circles() { const c = this.circles_; if (!this.reachable) { c.length = 0; return c; } return dogCircles(this, c); }
  /** Up on something no higher than his face: he may bring his nose to her, never into her. */
  faced(trunks) { if (this.placed && !this.cat.aloft && this.up > 0.5 && this.up < 1.6) trunks.push({ x: this.place.x, z: this.place.z, r: 0.14 }); }
  /** For the horse's path: room he leaves her while she is down. */
  block(trunks) {
    if (!this.underfoot) return;
    const s = Math.sin(this.cat.yaw), c = Math.cos(this.cat.yaw);
    for (let i = 0; i < 2; i++) { const t = this.trunk[i], a = ROUND[i][0]; t.x = this.place.x + s * a; t.z = this.place.z + c * a; trunks.push(t); }
  }
  /** A dog's own feet take him off her. */
  crowd(dog, dt) {
    if (!this.underfoot || dog.doing === 'polite') return;
    if (Math.hypot(dog.place.x - this.place.x, dog.place.z - this.place.z) > 1.2) return;
    const s = Math.sin(dog.body.yaw), c = Math.cos(dog.body.yaw), sn = Math.sin(this.cat.yaw), cs = Math.cos(this.cat.yaw);
    for (const [a, r] of ROUND) dog.shove(this.place.x + sn * a, this.place.z + cs * a, r, s, c, dt);
  }

  // ---------------------------------------------------------------- setting her down somewhere
  /** Already there, resting: as when nobody saw how she came. */
  settle(avoid = this.spot) {
    const all = this.spots().filter((s) => s !== avoid && s.kind !== 'sun'), up = all.filter((s) => s.y - height(s.x, s.z) > 0.6), seen = up.filter((s) => (inBarn(s.x, s.z) ? Math.abs(s.x) < 4 : s.z > -1));
    const s = one(seen.length && R() < 0.8 ? seen : up.length ? up : all);
    if (!s) return false;
    const cat = this.cat;
    this.pinch(s.perch); cat.jump = null; cat.doing = null; cat.pose = 'stand';
    cat.put(s.x - origin.x, s.z - origin.z, narrow(s.perch) ? along(s.perch, s.yaw) : s.yaw, s.y);
    this.placed = true; this.job = null; this.spot = s; this.kind = 'high';
    this.rest(s, from(30, 200));
    cat.set(one(narrow(s.perch) ? ['loaf'] : ['loaf', 'lie', 'sit']), R() < 0.5 ? 1 : -1);
    for (let i = 0; i < 24; i++) cat.update(1 / 20); // she has been lying here a while
    return true;
  }
  /** On a narrow ledge she sets one paw before the other. */
  pinch(p) { this.cat.pinch = p ? clamp((PAW - Math.min(p.hx, p.hz) * 0.75) / this.cat.size, 0, 0.095) : 0; }

  /** Places she likes, reachable and near home: the barn's resting spots, and the trough's rim for a drink. Not the posts: too small for four paws. */
  spots() {
    if (this.all) return this.all.filter((s) => !s.perch?.gone?.());
    if (!this.P.ready) return NONE;
    const out = [];
    for (const s of this.P.spots()) if (s.kind !== 'post' && Math.hypot(s.x, s.z) <= HOME) out.push(s);
    for (const p of this.P.list) if (p.reach && p.kind === 'rim' && p.hz < p.hx && Math.hypot(p.x, p.z) <= HOME) out.push({ x: p.x, z: p.z, y: p.y, yaw: axisOf(p), kind: p.kind, perch: p });
    return (this.all = out);
  }

  // ---------------------------------------------------------------- jumps she would really make
  /** Would she take this one? Her own judging, without moving her. */
  takes(j) {
    const cat = this.cat, a = j.from, b = j.to, dx = b.x - a.x, dz = b.z - a.z, far = Math.hypot(dx, dz), up = b.y - a.y, s = cat.size;
    if (far > 1.6 || up > 1.2 || up < -1.6 || far < 0.12) return false;
    const J = { D: far / s, y0: a.y / s, y1: b.y / s, yaw: Math.atan2(dx, dz), up: up > 0.15, down: up < -0.15, ox: (a.x - origin.x) / s, oz: (a.z - origin.z) / s };
    cat.edges(J);
    return !(J.down && J.e0 * s > 0.42) && cat.plan(J, { y: J.y0 + 0.30, z: cat.mid.z, pitch: -0.16 });
  }
  /** A few each frame, until every one has been looked at; one she will not do is never on her way again. */
  vet() {
    const L = this.P.links;
    for (let n = 0; n < 12 && this.vetted < L.length; n++) { const j = L[this.vetted++]; if (j.b?.kind === 'post' || !j.walk && !this.takes(j)) j.cost = Infinity; }
    return this.vetted >= L.length;
  }

  // ---------------------------------------------------------------- going somewhere
  here() {
    const p = this.perch;
    return p ? { x: this.wx, z: this.wz, y: this.cat.top, perch: p } : { x: this.wx, z: this.wz, perch: null };
  }
  /** Sets off for a place { x, z, y, perch, yaw }; then: what she does there. False if there is no way. */
  goTo(goal, then, pace = 0.55) {
    const steps = this.P.route(this.here(), goal);
    if (!steps) return false;
    this.job = { steps, i: 0, then, goal, pace, t: 0, best: 1e9, stall: 0, leapt: false, tries: 0, wait: 0, fx: 0, fz: 0, off: 0 };
    this.doing = 'go'; this.cat.doing = null; this.cat.look = null; this.watch = null; this.turnTo = null; this.t = 0;
    return true;
  }
  /** Head for a scene place. Returns how far it is; what she asks of her legs goes in this.wish, [speed, spin]. */
  head(x, z, pace, tol) {
    const p = this.place, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), W = this.wish;
    if (d < tol) return d;
    let h = Math.atan2(dx, dz);
    if (this.grounded && d > 0.25 && this.doing !== 'legs') { // round whoever is in the way
      const look = Math.min(0.8, d), T = this.path.trunks;
      this.around();
      if (this.path.clear(p.x, p.z, h, look, T) < look - 0.05) for (const k of [0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
        const q = h + k;
        if (this.path.clear(p.x, p.z, q, 0.5, T) > 0.45 && this.P.walkable(this.wx + Math.sin(q) * 0.4, this.wz + Math.cos(q) * 0.4)) { h = q; break; }
      }
    }
    const off = near(h - this.cat.yaw);
    W[0] = Math.abs(off) > 0.6 ? 0 : Math.min(pace, 0.14 + d * 2.2) * (1 - Math.abs(off) * 0.8);
    W[1] = clamp(off * 5, -3.2, 3.2);
    return d;
  }
  /** The horse, the dogs and the person, as things to walk round. */
  around() {
    const T = this.path.trunks, s = this.stride, p = this.place, w = this.walker;
    this.path.trees.blockers(p.x, p.z, 1.5, T);
    if (Math.hypot(s.place.x - p.x, s.place.z - p.z) < 4) { const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw); for (const k of [-0.75, 0, 0.75, 1.3]) T.push({ x: s.place.x + sn * k, z: s.place.z + cs * k, r: k > 1 ? 0.3 : 0.45 }); }
    for (const d of [this.cuervo, this.boozy]) if (d && Math.hypot(d.place.x - p.x, d.place.z - p.z) < 3) { const c = dogCircles(d, ring); for (let i = 0; i < c.length; i += 3) T.push({ x: c[i], z: c[i + 1], r: c[i + 2] }); }
    if (w.on) T.push({ x: w.place.x, z: w.place.z, r: 0.2 });
  }

  /** The way to turn after landing: on toward the next thing, and along a ledge too thin to stand across. */
  landing(J, st) {
    const next = J.steps[J.i + 1], to = st.to, b = st.link.b;
    let yaw = next ? Math.atan2((next.x ?? next.to.x) - to.x, (next.z ?? next.to.z) - to.z) : J.then.yaw ?? to.yaw;
    if (next && Math.hypot((next.x ?? next.to.x) - to.x, (next.z ?? next.to.z) - to.z) < 0.08) yaw = to.yaw;
    return narrow(b) ? along(b, yaw) : yaw;
  }

  travel(dt) {
    const J = this.job, cat = this.cat, P = this.P, st = J.steps[J.i];
    if (!st) { this.job = null; this.arrive(J.then); return; }
    J.t += dt;
    if (st.type === 'jump') {
      const to = st.to, tx = to.x - origin.x, tz = to.z - origin.z;
      if (J.leapt) {
        if (cat.jump) return;
        if (Math.hypot(tx - this.place.x, tz - this.place.z) < 0.25 && Math.abs(cat.top - to.y) < 0.1) { this.pinch(st.link.b); this.nextStep(J); this.note('jumped'); }
        else { J.leapt = false; J.wait = from(0.6, 2); J.t = 0; } // she thought better of it: look again
        return;
      }
      if (J.wait > 0) { J.wait -= dt; return; }
      // to the take off, then look, then go; nobody under her where she is going
      const fx = st.from.x - origin.x + Math.sin(st.from.yaw) * J.off, fz = st.from.z - origin.z + Math.cos(st.from.yaw) * J.off;
      const d = this.head(fx, fz, J.pace, 0.06);
      if (d < 0.06 || J.stall > 1 && d < 0.3) {
        if (to.y - height(to.x, to.z) < 0.15 && this.threatAt(tx, tz)) { J.stall = 0; J.wait = 1; return; }
        this.pinch(st.link.a);
        if (cat.leap({ x: tx, y: to.y, z: tz, yaw: this.landing(J, st) })) { J.leapt = true; this.pinch(st.link.b); return; }
        // too near the lip to go up, too far from it to go down
        if (++J.tries > 4) { st.link.cost = Infinity; this.giveUp('refused ' + cat.refused); return; }
        J.off += cat.refused === 'blocked' ? -0.1 : 0.08; J.stall = 0; J.best = 1e9;
        return;
      }
      this.stalled(J, d, dt);
      return;
    }
    // a walk, over the ground or along a surface
    let x = st.x - origin.x, z = st.z - origin.z;
    if (st.on) { this.pinch(st.on); if (P.edge(st.on, this.place.x, this.place.z) > -0.05) { P.keep(st.on, x, z, v, narrow(st.on) ? 0.04 : 0.1); x = v.x; z = v.z; } }
    else this.pinch(null);
    const last = J.i === J.steps.length - 1, next = J.steps[J.i + 1], d = this.head(x, z, J.pace, last ? 0.06 : 0.1);
    if (d < (last ? 0.06 : 0.1) || next?.type === 'jump' && d < 0.12 || narrow(st.on) && d < 0.16) { this.nextStep(J); return; } // no shuffling round on a ledge for a few centimeters
    // a ledge a little higher or a gap she cannot step: a small jump does it
    if (st.on && J.stall > 0.8 && d > 0.13 && d < 0.5) { J.steps[J.i] = { type: 'jump', from: { x: this.wx, z: this.wz, yaw: cat.yaw }, to: { x: st.x, y: st.y, z: st.z }, link: { a: st.on, b: st.on } }; J.stall = 0; J.best = 1e9; return; }
    this.stalled(J, d, dt);
  }
  nextStep(J) { J.i++; J.t = 0; J.best = 1e9; J.stall = 0; J.leapt = false; J.tries = 0; J.off = 0; }
  stalled(J, d, dt) {
    if (!this.wish[0] && this.wish[1] && J.t < 8) return; // coming about is not being stuck
    if (d < J.best - 0.02) { J.best = d; J.stall = 0; } else J.stall += dt;
    if (J.stall > 1.5 && d < 0.3 && J.steps[J.i].type === 'walk') { this.nextStep(J); return; }
    if (J.stall > 3) { if (J.again) this.giveUp('stuck'); else { const { goal, then, pace } = J; if (this.goTo(goal, then, pace)) this.job.again = true; else this.giveUp('no way'); } }
  }
  giveUp(why) { this.note(why); this.job = null; this.rest(null, from(4, 10)); }

  arrive(then) {
    this.note('there ' + then.kind);
    if (then.kind === 'flee') return this.rest(null, from(30, 90));
    if (then.kind === 'legs') { this.doing = 'legs'; this.t = 0; this.part = 0; return; }
    this.rest(then, then.long);
  }

  // ---------------------------------------------------------------- resting
  rest(spot, long) {
    this.doing = 'rest'; this.t = 0; this.long = long; this.spot = spot?.perch ? spot : null; this.turned = false; this.settledIn = false;
    this.next.pose = from(1.5, 4); this.next.act = from(5, 12);
  }
  resting(dt) {
    const cat = this.cat, T = this.next, p = this.perch, s = this.spot, W = this.wish;
    this.pinch(p);
    // turn the way she means to lie, then let herself down
    // (on something narrow that is always lengthwise: across it her paws would be out over the air)
    const yaw = narrow(p) ? along(p, this.turnTo ?? s?.yaw ?? cat.yaw) : s?.yaw;
    if (this.turnTo === null && yaw !== undefined && !cat.busy && (narrow(p) || !this.turned && this.t < 5)) { const off = near(yaw - cat.yaw); if (Math.abs(off) > (narrow(p) ? 0.15 : 0.25)) { W[1] = clamp(off * 4, -2.5, 2.5); return; } }
    this.turned = true;
    if (this.turnTo !== null) { // about, to see
      const off = near(this.turnTo - cat.yaw); if (Math.abs(off) > 0.15 && !cat.doing) { W[1] = Math.sign(off) * Math.min(2.2, Math.abs(off) * 4 + 0.3); return; }
      this.turnTo = null; if (s) this.spot = { ...s, yaw: cat.yaw };
    }
    const low = !p && inBarn(this.wx, this.wz), kind = s?.kind;
    if (kind === 'rim') { // head down over the water
      if (this.t < this.long - 2) { const wz = s.z < 4.2 ? s.z + 0.25 : s.z - 0.25; cat.look = this.eyed.set(s.x - origin.x, s.y - 0.12, wz - origin.z); cat.nose = -0.04; cat.lap = Math.max(0, Math.sin(this.t * 2 * PI * 3.2)); if ((T.act -= dt) < 0) { T.act = 0.6; this.sound.play('lap', { at: this.place, level: 0.35, rate: 1.3 }); } }
      else { cat.nose = null; cat.lap = 0; }
    } else if ((T.pose -= dt) < 0 && !cat.doing) {
      T.pose = from(25, 70);
      const wide = p && Math.min(p.hx, p.hz) > 0.15, choices = narrow(p) ? (Math.min(p.hx, p.hz) < 0.06 ? ['loaf', 'loaf', 'lie'] : ['loaf', 'loaf', 'sit', 'lie']) : !p ? (low ? ['sit', 'loaf'] : ['sit', 'sit', 'loaf', 'lie', 'side']) : wide ? ['loaf', 'lie', 'sit', 'side'] : ['loaf', 'loaf', 'lie', 'sit'];
      cat.set(one(choices), R() < 0.5 ? 1 : -1); this.settledIn = true;
    } else if ((T.act -= dt) < 0 && !cat.busy && this.settledIn) {
      T.act = from(7, 22);
      const r = R(), dozes = this.t > 25 && this.stare.calm > 15 && ['loaf', 'lie', 'side'].includes(cat.pose);
      if (r < 0.12 && !narrow(p)) cat.act('wash', from(6, 11));
      else if (r < 0.18 && !narrow(p)) cat.act('flank', from(4, 7));
      else if (r < 0.38 && dozes) { cat.act('sleep', from(15, 45)); T.act = from(40, 70); }
      else if (r < 0.50) cat.act('blink');
      else if (r < 0.60) cat.act('ear', from(0.8, 1.8), this.someone(v, this.watch ?? 'horse'));
      else if (r > 0.92) cat.set(narrow(p) ? 'loaf' : 'sit');
    }
    if (kind !== 'rim') { cat.nose = null; cat.lap = 0; }
    if (kind !== 'rim') this.heed(dt);
    if (this.t > this.long && !cat.jump) this.choose();
  }
  /**
   * From where she lies she keeps an eye on all of them: whoever moves, whoever is near, one at a time, and follows that
   * one with her head, down over the edge if they are below. When all there is to see is behind her she gets up and turns round.
   */
  heed(dt) {
    const cat = this.cat, S = this.stare, asleep = cat.doing?.name === 'sleep', busy = cat.doing && cat.doing.name !== 'look';
    S.t -= dt; S.on += dt;
    if (S.t < 0) {
      S.t = 0.35; let got = null, best = 0.12, most = 0;
      for (const who of ['horse', 'cuervo', 'boozy', 'person']) {
        const at = this.someone(v, who); if (!at) continue;
        const far = at.distanceTo(this.place), speed = who === 'horse' ? this.stride.speed : who === 'person' ? (this.walker.on ? 0.8 : 0) : this[who]?.speed ?? 0, stirs = Math.min(1, speed / 1.5); if (far > 40) continue;
        const a = Math.abs(near(Math.atan2(at.x - this.place.x, at.z - this.place.z) - cat.yaw)), close = 1 / (1 + (far / 7) ** 2);
        const bored = S.bored[who] = clamp((S.bored[who] ?? 0) + (who === this.watch ? 0.35 / (stirs > 0.2 ? 30 : 9) : -0.35 / 12), 0, 1);
        const pull = (who === 'person' && !this.walker.on ? 0.55 : 1) * close * (0.6 + stirs) * (a < 1.7 ? 1 : 0.4) * (1 - 0.75 * bored) * (who === this.watch ? 1.35 : 1);
        most = Math.max(most, close * stirs); if (pull > best) { best = pull; got = who; }
      }
      S.calm = most > 0.25 ? 0 : S.calm + 0.35;
      if (got !== this.watch && (S.on > 1.4 || !got || !this.watch)) { this.watch = got; S.on = 0; }
    }
    if (asleep && S.calm === 0 && cat.doing.t > 3) cat.doing.t = Math.max(cat.doing.t, cat.doing.long); // someone comes by: her eyes open
    const at = !busy && this.watch ? this.someone(this.eyed, this.watch) : null; cat.look = at;
    if (!at) { S.behind = 0; return; }
    const off = near(Math.atan2(at.x - this.place.x, at.z - this.place.z) - cat.yaw), p = this.perch;
    S.behind = Math.abs(off) > 1.75 && !cat.busy && this.settledIn ? S.behind + dt : 0;
    if (S.behind > 3.5 && this.spot && this.t < this.long - 6) { // she lies lengthwise on a narrow thing: there it has to be half a turn
      const yaw = narrow(p) ? along(p, cat.yaw + PI) : cat.yaw + off;
      S.behind = -6; this.turnTo = near(yaw); this.next.pose = from(1.2, 2.5);
    }
  }
  /** Where the one she watches has their head. */
  someone(out, who = 'horse') {
    if (this.faces?.[who]) return this.faces[who](out);
    const w = this.walker;
    if (who === 'person' && w.on) return out.set(w.place.x, w.place.y + 1.5, w.place.z);
    const d = who === 'cuervo' ? this.cuervo : who === 'boozy' ? this.boozy : null;
    if (d) return out.set(d.place.x, d.place.y + 0.6 * d.tall, d.place.z);
    const s = this.stride; return out.set(s.place.x + Math.sin(s.yaw), s.place.y + 1.5, s.place.z + Math.cos(s.yaw));
  }

  // ---------------------------------------------------------------- her day
  /** The horse is on the move in or by the aisle, or close to her: no time to be on the ground. */
  get busyBelow() {
    const s = this.stride, x = s.place.x + origin.x, z = s.place.z + origin.z;
    return s.speed > 0.3 && (Math.abs(x) < 2.6 && z < 1.5 && z > -21 || Math.hypot(s.place.x - this.place.x, s.place.z - this.place.z) < 7);
  }
  threatAt(x, z) {
    const s = this.stride, sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), dx = x - s.place.x, dz = z - s.place.z;
    const k = clamp(dx * sn + dz * cs, -0.9, 1.2), ahead = s.speed > 0.3 ? dx * sn + dz * cs : 0;
    return Math.hypot(dx - sn * k, dz - cs * k) < 0.9 || ahead > 0 && ahead < s.speed * 3 && Math.abs(dx * cs - dz * sn) < 1;
  }
  /** What next? Weighed by what she did last, so no two days go the same way. */
  choose() {
    const open = (this.barn.doors.open ?? 0) > 0.6, busy = this.busyBelow, inside = inBarn(this.wx, this.wz);
    const odds = { high: 4, ledge: 3, sun: open || !inside ? 1.6 : 0, stroll: 1.2, yard: open || !inside ? 0.8 : 0, rim: open || !inside ? 0.9 : 0 };
    if (busy) { odds.sun = odds.stroll = odds.yard = 0; }
    this.last.forEach((k, i) => { if (odds[k]) odds[k] *= i ? 0.6 : 0.2; });
    const all = this.spots(), ground = (x, z) => height(x, z), P = this.P;
    for (let tries = 0; tries < 4; tries++) {
      let r = R() * Object.values(odds).reduce((a, b) => a + b, 0), kind = 'high';
      for (const [k, o] of Object.entries(odds)) if ((r -= o) < 0) { kind = k; break; }
      let goal = null, long = from(60, 240), pace = from(0.45, 0.65);
      if (kind === 'high' || kind === 'ledge' || kind === 'rim') {
        const fit = all.filter((s) => s !== this.spot && !(busy && s.y - ground(s.x, s.z) < 0.6) && (kind === 'rim' ? s.kind === kind : s.kind !== 'rim' && (kind === 'high') === (s.y - ground(s.x, s.z) > 1.2)));
        goal = one(fit);
        long = kind === 'rim' ? from(12, 20) : kind === 'ledge' ? from(40, 150) : long;
      } else {
        const aisle = kind === 'stroll' && (inside || open);
        for (let i = 0; i < 12 && !goal; i++) {
          const x = aisle ? from(-1.4, 1.4) : from(-5, 5), z = aisle ? from(-17, -1) : kind === 'yard' ? from(1, 9) : from(0.8, 5);
          if (P.walkable(x, z) && !this.threatAt(x - origin.x, z - origin.z)) goal = { x, z, y: ground(x, z), perch: null, kind: kind === 'sun' ? 'sun' : 'ground', yaw: kind === 'sun' ? from(-0.8, 0.8) : undefined };
        }
        long = kind === 'sun' ? from(40, 120) : from(8, 25);
      }
      if (!goal) continue;
      if (this.goTo(goal, { ...goal, long }, pace)) {
        this.spot = null; this.kind = kind; this.last.unshift(kind); this.last.length = Math.min(this.last.length, 2); this.note('off to ' + kind);
        if (R() < 0.35 && !this.perch?.gone && this.up > 0.3 && !narrow(this.perch)) { this.cat.act('stretch', 3.2); this.job.wait = 3.4; this.job.stretch = true; }
        return;
      }
    }
    this.rest(this.spot, from(10, 30));
  }

  // ---------------------------------------------------------------- out of harm's way
  safe(dt) {
    if (!this.grounded || this.cat.jump || this.doing === 'cross') return;
    if (this.job?.then.kind === 'flee') return;
    const s = this.stride, p = this.place;
    let danger = this.threatAt(p.x, p.z) || this.busyBelow && inBarn(this.wx, this.wz);
    for (const d of [this.cuervo, this.boozy]) if (d && d.speed > 2.5 && d.doing !== 'tussle') { const dx = p.x - d.place.x, dz = p.z - d.place.z, l = Math.hypot(dx, dz); if (l < 2.5 && (dx * Math.sin(d.body.yaw) + dz * Math.cos(d.body.yaw)) > 0.7 * l) danger = true; }
    if (!danger) return;
    const sn = Math.sin(s.yaw), cs = Math.cos(s.yaw), side = (p.x - s.place.x) * cs - (p.z - s.place.z) * sn >= 0 ? 1 : -1, far = Math.hypot(p.x - s.place.x, p.z - s.place.z);
    const soon = s.speed > 0.3 ? Math.max(0, far - 1.2) / s.speed : 6;
    this.note('out of the way');
    // up something, if there is time; or else aside
    if (this.climb(Math.min(3.2, (soon - 1.4) * 1.6), 0.3)) return;
    for (const [k, a] of [[1.3, 0], [1.7, 0], [1.3, 0.8], [1.3, -0.8], [2.2, 0]]) for (const way of [side, -side]) {
      const x = this.wx + cs * way * k + sn * a, z = this.wz - sn * way * k + cs * a;
      if (this.P.walkable(x, z) && !this.threatAt(x - origin.x, z - origin.z) && this.goTo({ x, z, perch: null }, { kind: 'flee' }, 2.0)) return;
    }
    this.climb(6, 0.3);
  }
  /** The nearest thing to get up on, within `far` of her, that the horse is not standing by. least: how high. */
  climb(far, least, kind = 'flee', pace = 1.8) {
    let best = null, score = far;
    for (const j of this.P.links) {
      if (j.a || !j.b || j.cost === Infinity || !j.b.reach || j.b.kind === 'rim' || j.to.y - j.from.y < least) continue;
      const d = Math.hypot(j.from.x - this.wx, j.from.z - this.wz) + (kind === 'cross' ? Math.abs(1.2 - j.to.y) * 0.6 : 0);
      if (d < score && !this.threatAt(j.from.x - origin.x, j.from.z - origin.z)) { score = d; best = j; }
    }
    return !!best && this.goTo({ x: best.to.x, z: best.to.z, y: best.to.y, perch: best.b }, { kind: 'flee' }, pace);
  }

  // ---------------------------------------------------------------- a hand on her
  /** h: what the hand or the brush gives: a point of her resting body, and how fast it strokes. */
  rub(h) {
    const { x, y, z } = h.rest, cat = this.cat;
    if (h.point) this.hand.copy(h.point); else this.hand.copy(this.place).setY(cat.top + 0.3);
    this.part = z > 0.22 && y > 0.45 ? 'head' : y < 0.27 ? 'belly' : z < -0.25 ? 'rump' : Math.abs(x) > 0.1 ? 'flank' : 'back';
    this.touch = 0.5; this.love = Math.min(1, this.love + clamp(h.speed, 0.05, 1) * 0.012 + 0.002);
    this.sound.rub(clamp(h.speed / 0.8, 0.15, 1));
    if (this.doing !== 'loved') {
      this.note('petted');
      this.doing = 'loved'; this.t = 0; this.job = null; this.rubbing = 0; this.rolls = R() < 0.4; cat.nose = null; cat.lap = 0;
      if (!cat.jump) { cat.doing = null; cat.act('blink'); if (R() < 0.6) this.sound.play('chirp', { at: this.place, level: 0.7 }); }
    }
  }
  loved(dt) {
    const cat = this.cat, p = this.perch, on = this.touch > 0;
    this.rubbing += on ? dt : 0;
    cat.squint = lerp(cat.squint, 0.85, 1 - Math.exp(-dt * 4));
    // her head goes into the hand
    if (on && !cat.jump) {
      cat.look = this.eyed.copy(this.hand);
      cat.tilt = this.part === 'head' ? ((this.hand.x - this.place.x) * Math.cos(cat.yaw) - (this.hand.z - this.place.z) * Math.sin(cat.yaw) > 0 ? -0.35 : 0.35) : 0;
    }
    if (cat.pose === 'side' || cat.pose === 'belly') { if (!on && this.t > 6) cat.set('lie'); }
    else if (this.rubbing > 1.2 && on && !cat.jump) {
      if (this.rolls && this.love > 0.75 && this.rubbing > 9 && !narrow(p)) { cat.doing = null; cat.set('side', R() < 0.5 ? 1 : -1); this.rolls = false; }
      else {
        if (cat.doing?.name !== 'knead') cat.act('knead', from(7, 12));
        // up goes her rump, and her tail with it; a hand passing over does not have her bobbing
        const want = this.part === 'rump' || this.part === 'flank' || this.part === 'back' ? 'rump' : 'knead';
        this.sway = want === cat.pose ? 0 : (this.sway ?? 0) + dt;
        if (cat.pose !== 'rump' && cat.pose !== 'knead' || this.sway > 0.8) { cat.pose = want; this.sway = 0; }
      }
    }
    if (on) this.t = Math.min(this.t, 4);
    else if (this.t > 7.5 && !cat.doing) { cat.tilt = 0; cat.set('sit'); this.rest(null, from(20, 60)); this.turned = true; this.settledIn = true; this.next.pose = from(10, 25); }
  }

  // ---------------------------------------------------------------- round the legs of someone standing still
  calls(dt) {
    const w = this.walker, T = this.next;
    T.legs -= dt;
    if (!w.on || w.still < 3 || T.legs > 0 || this.doing !== 'rest' || this.cat.jump || !(R() < dt * 0.15)) return;
    const d = Math.hypot(w.place.x - this.place.x, w.place.z - this.place.z);
    if (d > 9 || this.busyBelow) return;
    const x = w.place.x + origin.x, z = w.place.z + origin.z, a = Math.atan2(this.wx - x, this.wz - z);
    for (const k of [0, 0.8, -0.8, 1.6, -1.6, PI]) {
      const gx = x + Math.sin(a + k) * 0.6, gz = z + Math.cos(a + k) * 0.6;
      if (this.P.walkable(gx, gz) && this.goTo({ x: gx, z: gz, perch: null }, { kind: 'legs' }, 0.6)) { T.legs = from(60, 150); this.note('to her legs'); this.sound.play('chirp', { at: this.place }); return; }
    }
  }
  /** Past one shin with her flank against it, round, and back along the other; then she sits and looks up. */
  legs(dt) {
    const w = this.walker, cat = this.cat;
    if (!w.on || w.speed > 0.4) { cat.set('stand'); this.rest(null, from(10, 30)); return; }
    cat.look = this.eyed.set(w.place.x, w.place.y + 1.5, w.place.z); cat.content = 1;
    const dx = this.place.x - w.place.x, dz = this.place.z - w.place.z;
    if (!this.part) { this.part = 1; this.a0 = Math.atan2(dx, dz); this.round = R() < 0.5 ? 1 : -1; this.sound.play('meow', { at: this.place, level: 0.8 }); }
    if (this.part <= 6) { // points round the two legs, close enough to lean on them
      const a = this.a0 + this.round * this.part * 0.9, x = w.place.x + Math.sin(a) * 0.27, z = w.place.z + Math.cos(a) * 0.27;
      this.purrs = 0.8;
      // with a wall or a rail behind those legs, that side is left out: she does not press into it
      if (!this.P.walkable(x + origin.x, z + origin.z) || this.head(x, z, 0.4, 0.1) < 0.1 || this.t > this.part * 3) this.part++;
    } else {
      const off = near(Math.atan2(-dx, -dz) - cat.yaw);
      if (this.t < 30 && Math.abs(off) > 0.3 && cat.pose === 'stand') this.wish[1] = clamp(off * 4, -2.5, 2.5); else { cat.set('sit'); if (this.part === 7) { this.part = 8; cat.act('blink'); this.note('rubbed her legs'); } }
      this.purrs = 0.6;
      if (this.t > 32) this.rest(null, from(15, 40));
    }
  }

  // ---------------------------------------------------------------- the dogs
  /** Boozy may try it on: she is down, awake to the world, and nobody is riding off. */
  get fair() {
    const s = this.stride;
    return this.placed && this.grounded && (this.doing === 'rest' || this.doing === 'go') && this.job?.then.kind !== 'flee' && this.next.tussle <= 0 && s.speed < 0.4 && Math.hypot(s.place.x - this.place.x, s.place.z - this.place.z) < 25;
  }
  /** He is at it. Ears back, a hiss, two or three swats, and up where he cannot come. */
  cross(dog) {
    this.doing = 'cross'; this.t = 0; this.job = null; this.foe = dog; this.swats = 2 + (R() < 0.5 ? 1 : 0); this.part = 0; this.next.tussle = from(150, 300);
    const cat = this.cat; cat.doing = null; cat.nose = null; cat.lap = 0; cat.cross = 1; cat.set('stand');
    this.note('boozy!');
    this.sound.play('hiss', { at: this.place });
  }
  crossed(dt) {
    const cat = this.cat, d = this.foe, off = near(Math.atan2(d.place.x - this.place.x, d.place.z - this.place.z) - cat.yaw);
    cat.look = this.eyed.set(d.place.x, d.place.y + 0.35 * d.tall, d.place.z); cat.cross = 1;
    if (!this.part) {
      if (cat.doing?.name !== 'swat' && Math.abs(off) > 0.45 && this.t < 3) { this.wish[1] = clamp(off * 5, -3.2, 3.2); return; }
      if (this.t > 0.8 && cat.doing?.name !== 'swat') {
        if (this.swats > 0) { cat.act('swat', 1.9, this.eyed); this.swats--; this.note('swat'); if (this.swats === 0) this.sound.play('hiss', { at: this.place, rate: 1.1 }); }
        else { this.part = 1; }
      }
      return;
    }
    cat.cross = 0; cat.doing = null;
    if (this.flyUp() || this.climb(8, 0.3)) this.note('up and away'); else this.rest(null, 10);
  }
  /** Up where he cannot come, by as many jumps as it takes: the nearest such place there is a way to. */
  flyUp() {
    const far = (s) => Math.hypot(s.x - this.wx, s.z - this.wz);
    const high = this.spots().filter((s) => s.kind !== 'rim' && s.y - height(s.x, s.z) >= 0.75).sort((a, b) => far(a) - far(b));
    for (let i = 0; i < high.length && i < 6; i++) if (this.goTo(high[i], { kind: 'flee' }, 2.0)) return true;
    return false;
  }
  /** Cuervo, politely: up to her, a sniff, and on his way; she lets him. */
  sniffed(dog, dt) {
    const d = Math.hypot(this.place.x - dog.place.x, this.place.z - dog.place.z);
    if (!this.grounded || dog.t > 8) { dog.t = 99; dog.body.nose = null; return; }
    dog.body.look = dog.eyed.set(this.place.x, this.place.y + 0.2, this.place.z); dog.body.wag = 0.5;
    if (!dog.part) { if (d > 0.75) { dog.go(this.place.x, this.place.z, 0.9, 0.7); return; } dog.part = 1; dog.t = 3; dog.say('sniff', { level: 0.8 }); this.note('cuervo sniffs'); }
    dog.face(this.place.x, this.place.z); dog.body.nose = 0.16;
  }

  /** He comes to see her where she sits, and up he goes, paws on the edge beside her: she turns to him; then a nose to his nose, or a paw to it. */
  visited(dog, dt) {
    const cat = this.cat, off = near(Math.atan2(dog.place.x - this.place.x, dog.place.z - this.place.z) - cat.yaw), here = dog.part === 6;
    if (this.guest !== dog.dueCat) { this.guest = dog.dueCat; this.mood = R() < 0.4 ? 'cross' : 'kind'; this.swats = 1 + (R() < 0.5); this.greeted = 0; if (cat.doing) cat.doing.t = Math.max(cat.doing.t, cat.doing.long); }
    this.long = Math.max(this.long, this.t + 6); this.watch = 'cuervo'; this.stare.t = Math.max(this.stare.t, 0.5); this.stare.behind = 0; this.next.act = Math.max(this.next.act, 4);
    if (dog.part < 4 && this.turnTo === null && Math.abs(off) > 0.5 && !cat.busy) this.turnTo = near(cat.yaw + off);
    this.next.pose = this.turnTo === null ? this.next.pose : 99;
    if (this.turnTo === null && cat.pose === 'stand' && !cat.busy) { cat.set('sit'); this.next.pose = from(20, 40); }
    if (!here) return;
    this.greeted += dt;
    if (this.mood === 'cross') {
      cat.cross = this.greeted > 0.7 ? 1 : 0;
      if (this.greeted > 1.5 && this.swats > 0 && !cat.doing && Math.abs(off) < 0.7) { cat.act('swat', 1.9, this.eyed.copy(dog.body.noseAt)); this.swats--; this.struck = 1.05; this.note('swat'); this.sound.play('hiss', { at: this.place, rate: 1.1 }); }
      if (this.struck > 0 && (this.struck -= dt) <= 0) { dog.body.jolt = -0.5; dog.shooed = true; }
    } else if (this.greeted > 1 && this.greeted < 1.1 && !cat.busy) cat.act('blink');
    else if (this.greeted > 2.5) this.purrs = Math.max(this.purrs, 0.4);
  }

  dogs(dt) {
    const T = this.next, c = this.cuervo, s = this.stride;
    T.tussle -= dt; T.polite -= dt;
    if (c && T.polite <= 0 && this.grounded && this.doing === 'rest' && !c.called && s.speed < 0.3 && c.doing !== 'polite' && c.doing !== 'visit' && Math.hypot(c.place.x - this.place.x, c.place.z - this.place.z) < 6) { T.polite = from(120, 240); c.begin('polite', 10); c.part = 0; }
  }

  // ---------------------------------------------------------------- every frame
  update(dt) {
    const P = this.P, cat = this.cat;
    if (!P.ready) { this.root.visible = false; P.prepare(3); return; }
    if (!this.vet()) { this.root.visible = false; return; }
    if (!this.placed && !this.settle()) return;
    // unseen and far off she costs next to nothing
    const c = this.camera, d = c.position.distanceTo(this.place), s = this.stride, w = this.walker;
    const behind = v.copy(this.place).applyMatrix4(c.matrixWorldInverse).z > 1;
    this.root.visible = d < 120;
    this.far = this.reachable ? Math.max(0, d - 0.5) : Infinity;
    if (d > 70 || d > 30 && behind) {
      this.sound.purr(0);
      if (d > 70 && Math.hypot(s.place.x - this.place.x, s.place.z - this.place.z) > 60 && (this.unseen += dt) > 45) { this.unseen = -60; this.settle(); } // she has moved on while they were away
      return;
    }
    this.unseen = 0;
    pupil.value += ((Math.abs(this.wx) < 6.5 && this.wz < 0 && this.wz > -22 ? 0.24 : 0.09) - pupil.value) * Math.min(1, dt * 1.5); // they open in the dim of the barn
    const wish = (this.wish ??= [0, 0]); wish[0] = wish[1] = 0; this.purrs = 0;
    this.t += dt; this.touch = Math.max(0, this.touch - dt); this.love = Math.max(0, this.love - (this.touch > 0 ? 0 : dt * 0.02));
    cat.content = 1;
    if (this.doing !== 'loved') { cat.squint = 0; cat.tilt = 0; }
    if (this.doing !== 'cross') { if (this.cuervo?.doing !== 'visit') cat.cross = 0; this.safe(dt); this.calls(dt); this.dogs(dt); }
    if (this.doing === 'go') {
      const J = this.job;
      if (J.stretch && J.wait > 0) J.wait -= dt; else { J.stretch = false; this.travel(dt); }
    } else if (this.doing === 'rest') this.resting(dt);
    else if (this.doing === 'loved') this.loved(dt);
    else if (this.doing === 'legs') this.legs(dt);
    else if (this.doing === 'cross') this.crossed(dt);
    const ground = this.grounded, was = this.was, x = this.place.x, z = this.place.z;
    if (ground && this.underfoot) this.shoved();
    cat.update(dt, wish[0], wish[1]);
    // walls and shut doors have the last word: her middle stays, her paws are where they were
    if (ground && !cat.jumping && this.grounded) {
      const p = this.place, ok = this.open(this.wx, this.wz), shut = (this.barn.doors.open ?? 0) < 0.6 && Math.abs(this.wx) < 2 && (z + origin.z < 0) !== (this.wz < 0);
      if (!ok && this.open(x + origin.x, z + origin.z) || shut) { p.x = x; p.z = z; cat.velocity.set(0, 0, 0); }
    }
    this.speed = Math.hypot(this.place.x - was.x, this.place.z - was.z) / Math.max(dt, 1e-3); was.x = this.place.x; was.z = this.place.z;
    if (cat.jump) this.speed = 0;
    const purr = this.doing === 'loved' ? 0.55 + 0.45 * this.love : Math.max(this.purrs, cat.purring ? 0.7 : 0);
    this.sound.purr(purr, d, 0, this.place);
  }
  /** Open ground, give or take a few centimeters: a way that runs along the edge of it is still a way. */
  open(x, z) { const P = this.P, e = 0.05; return P.walkable(x, z) || P.walkable(x - e, z) || P.walkable(x + e, z) || P.walkable(x, z - e) || P.walkable(x, z + e); }
  /** Stepped aside by whatever is against her: on her own feet. */
  shoved() {
    const p = this.place, cat = this.cat;
    this.around();
    for (const t of this.path.trunks) {
      const dx = p.x - t.x, dz = p.z - t.z, l = Math.hypot(dx, dz), deep = t.r + 0.12 - l;
      if (deep > 0 && l > 1e-4) { const u = Math.min(deep * 8, 1.2); cat.shove.x += (dx / l) * u; cat.shove.z += (dz / l) * u; if (deep > 0.05 && cat.pose !== 'stand' && this.doing !== 'loved') cat.set('stand'); }
    }
  }
}
