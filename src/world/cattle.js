/**
 * A range herd of white-faced cattle: cows, a few calves at their mothers' sides and one bull. They graze, chew the cud lying
 * down, and are worked as stockmen know cattle: each has a flight zone and a point of balance at the shoulder.
 *
 * Drawn instanced from the baked poses of cattle_model.js, three distances, one draw for each build and distance in use.
 * A hoof on the ground is held where it came down: each leg carries a small shift of its own, so turns, shoves, blends
 * between clips and slopes never slide or sink a foot.
 */
import * as THREE from 'three/webgpu';
import { Fn, attribute, cos, float, normalLocal, sin, varying, vec3 } from 'three/tsl';
import { at as file } from '../files.js';
import { loadCattle, cattleSkin, cattleMaps, cattleCoat } from './cattle_model.js';
import * as land from './height.js';
import { origin, onShift } from './space.js';

const TAU = Math.PI * 2, { clamp, lerp } = THREE.MathUtils;
const near = (a) => Math.atan2(Math.sin(a), Math.cos(a)), rand = (a, b) => a + Math.random() * (b - a), frac = (x) => x - Math.floor(x);
const KINDS = ['cow', 'calf', 'bull'], HOOVES = ['hoofH_lh', 'hoofF_lf', 'hoofH_rh', 'hoofF_rf'], PHASE = ['lh', 'lf', 'rh', 'rf'];
const GAITS = { walk: 1, trot: 1, lope: 1, turnL: 1, turnR: 1, grazestep: 1 }, FOLDED = { liedown: 1, rest: 1, getup: 1 }, ONCE = { swish: 1, liedown: 1, getup: 1 };
// how much of a hoof's shift each bone of its leg takes: all of it at the foot, none at the top
const SHARE = { hoofH: 1, hoofF: 1, pasternH: 1, pasternF: 1, cannonH: 0.7, cannonF: 0.7, gaskin: 0.35, forearm: 0.45, thigh: 0.08, arm: 0.12, blade: 0 };
const EXTRA = { neck1: [0, 0.3], neck2: [0, 0.65], head: [0, 1], jaw: [0, 1], earL: [0, 1, 3], earR: [0, 1, 3], tail1: [1, 0.2], tail2: [1, 0.45], tail3: [1, 0.7], tail4: [1, 0.9], tail5: [1, 1], ribL: [2, 1], ribR: [2, 1] };
// a body as circles down its middle, [along, radius] on a grown cow: rump, loin, barrel, shoulder, neck, head
const BODY = [[-0.68, 0.30], [-0.3, 0.39], [0.14, 0.40], [0.56, 0.36], [1.02, 0.23], [1.45, 0.20]];
const ZONE = { cow: 9, bull: 6, calf: 7.5 }; // flight zone, m
const LOD = { low: [9, 34], medium: [20, 60], high: [28, 85] };
const STEP = 32; // floats of each instance: two frames and a blend, place, lean, four hoof shifts
const BUSY = { go: 1, rise: 1, lie: 1, scratch: 1 };
const CAST = { // kind, coat (0 red and white, 1 black baldy), size, whose calf
  many: [['cow', 0, 1.02], ['cow', 0, 0.97], ['cow', 1, 1.0], ['cow', 0, 1.04], ['cow', 0, 0.95], ['cow', 0, 0.99], ['cow', 1, 0.96], ['bull', 0, 1.02], ['calf', 0, 1.0, 0], ['calf', 1, 0.9, 2], ['calf', 0, 1.08, 3]],
  few: [['cow', 0, 1.02], ['cow', 1, 0.98], ['cow', 0, 1.0], ['cow', 0, 0.95], ['bull', 0, 1.02], ['calf', 0, 1.0, 0], ['calf', 1, 0.95, 1]],
};

/** One material for one build: posed by the baked frames, then head, tail, ribs, ears and hooves moved, leaned and placed. */
function paint(poses, maps, joints, bones, cheap) {
  const m = new THREE.MeshStandardNodeMaterial({ metalness: 0, side: THREE.DoubleSide });
  const A = attribute('iA', 'vec4'), B = attribute('iB', 'vec4'), where = attribute('iAt', 'vec4'), body = attribute('iBody', 'vec4');
  const neck = joints[bones.indexOf('neck1')];
  const skin = cattleSkin(poses, A, B, cheap);
  m.positionNode = Fn(() => {
    const p = skin.toVar(), n = normalLocal.toVar();
    const legs = attribute('legW', 'vec4'), part = attribute('partW', 'vec4'), f0 = attribute('iF0', 'vec4'), f1 = attribute('iF1', 'vec4'), f2 = attribute('iF2', 'vec4'), f3 = attribute('iF3', 'vec4');
    // the head turns to look, more toward its end
    const turn = f0.w.mul(part.x), ct = cos(turn), st = sin(turn), pivot = vec3(0, neck[1], neck[2]), q = p.sub(pivot);
    p.assign(vec3(q.x.mul(ct).add(q.z.mul(st)), q.y, q.z.mul(ct).sub(q.x.mul(st))).add(pivot));
    n.assign(vec3(n.x.mul(ct).add(n.z.mul(st)), n.y, n.z.mul(ct).sub(n.x.mul(st))));
    // the tail switches from side to side (the clips themselves raise it when they run)
    p.x.addAssign(f2.w.mul(part.y.mul(part.y)));
    p.y.addAssign(f3.w.mul(part.w)); // an ear flicked
    p.x.mulAssign(B.w.mul(part.z).add(1)); // blowing
    p.mulAssign(body.z);
    p.addAssign(f0.xyz.mul(legs.x).add(f1.xyz.mul(legs.y)).add(f2.xyz.mul(legs.z)).add(f3.xyz.mul(legs.w)));
    // lean over, pitch nose up, then turn to the heading
    const cr = cos(body.y), sr = sin(body.y), cp = cos(body.x), sp = sin(body.x), cy = cos(where.w), sy = sin(where.w);
    const lean = (v) => { const x = v.x.mul(cr).sub(v.y.mul(sr)), y = v.x.mul(sr).add(v.y.mul(cr)), z = v.z.mul(cp).sub(y.mul(sp)); return vec3(x.mul(cy).add(z.mul(sy)), y.mul(cp).add(v.z.mul(sp)), z.mul(cy).sub(x.mul(sy))); };
    normalLocal.assign(lean(n).normalize());
    return lean(p).add(where.xyz);
  })();
  const coat = cattleCoat(maps, varying(body.w));
  // each one's red is its own shade
  m.colorNode = coat.colorNode.mul(varying(body.w.sub(body.w.add(0.5).floor())).mul(0.55).add(float(1)));
  m.roughnessNode = coat.roughnessNode.max(0.55); // shinier, the wet nose mirrors the sky and turns blue
  return m;
}

/** A mesh that draws up to `room` of one build at one distance. */
function drawer(base, material, room, bones) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const k of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) g.setAttribute(k, base.getAttribute(k));
  const n = base.getAttribute('position').count, ids = base.getAttribute('skinIndex'), ws = base.getAttribute('skinWeight'), w = new Float32Array(n * 8);
  for (let v = 0; v < n; v++) for (let c = 0; c < 4; c++) {
    const name = bones[ids.getComponent(v, c)], k = ws.getComponent(v, c), leg = name.match(/^(\w+?)_(lh|lf|rh|rf)$/);
    if (leg) w[v * 8 + PHASE.indexOf(leg[2])] += k * SHARE[leg[1]];
    const x = EXTRA[name];
    if (x) { w[v * 8 + 4 + x[0]] += k * x[1]; if (x[2]) w[v * 8 + 4 + x[2]] += k; }
  }
  const fixed = new THREE.InterleavedBuffer(w, 8);
  g.setAttribute('legW', new THREE.InterleavedBufferAttribute(fixed, 4, 0));
  g.setAttribute('partW', new THREE.InterleavedBufferAttribute(fixed, 4, 4));
  const each = new THREE.InstancedInterleavedBuffer(new Float32Array(room * STEP), STEP);
  each.setUsage(THREE.DynamicDrawUsage);
  ['iA', 'iB', 'iAt', 'iBody', 'iF0', 'iF1', 'iF2', 'iF3'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(each, 4, i * 4)));
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  return { mesh, each, data: each.array, n: 0, triangles: base.index.count / 3 };
}

export class Cattle {
  /** `herd`: the wild horses (its ghost is Sparky). `walker`, `pups`: set later with `watch`. */
  constructor({ scene, camera, renderer, ground, trees, blockers, herd, quality = 'medium' }) {
    Object.assign(this, { scene, camera, renderer, ground, trees, blockers, herd, quality });
    this.animals = []; this.horses = this.animals; // the dogs read them as they read the horses
    this.placed = false; this.chaser = null; this.walker = null; this.pups = [];
    this.center = { x: 0, z: 0 }; this.heading = 0; this.clock = 0; this.quiet = rand(8, 20); this.hoofAt = 0; this.seekAt = 0; this.tried = 0; this.first = true; this.warm = 4;
    this.out = { x: 0, z: 0, far: 1e9, speed: 0 };
    this.onCall = null; this.onHooves = null; this.chased = false;
    this.stats = { ms: 0, draws: 0, triangles: 0 };
    this.rider = { x: 0, z: 0 };
    this.lent = []; this.low = 1e9;
    this.threats = Array.from({ length: 4 }, () => ({ on: false, x: 0, z: 0, vx: 0, vz: 0, zone: 1, notice: 40, horse: false }));
    this.hits = []; this.solid = []; this.circlesNow = []; this.near = []; this.pond = null; this.pondAt = 0;
    this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.p = new THREE.Vector3(); this.answer = { who: null, t: -1 };
    const cast = CAST[quality === 'low' ? 'few' : 'many'];
    this.cast = cast;
    onShift((dx, dz) => this.shift(dx, dz));
    this.ready = this.load();
  }

  async load() {
    const model = await loadCattle(file('models/cattle.bin'));
    const loader = new THREE.TextureLoader(), maps = cattleMaps({ load: (url) => loader.load(file(url)) });
    this.model = model;
    this.poses = {}; this.draws = {};
    for (const kind of KINDS) {
      const room = this.cast.filter((c) => c[0] === kind).length, map = (this.poses[kind] = model.poses(kind)), J = model.kinds[kind].joints;
      const mats = [false, true].map((cheap) => paint(map, maps, J, model.bones, cheap));
      this.draws[kind] = [0, 1, 2].map((lod) => {
        const d = drawer(model.geometry(kind, lod), mats[lod === 2 ? 1 : 0], room, model.bones);
        d.mesh.name = `cattle ${kind} ${lod}`; d.mesh.castShadow = this.quality !== 'low'; d.mesh.receiveShadow = true; d.mesh.visible = false;
        this.scene.add(d.mesh);
        return d;
      });
    }
    this.animals.push(...this.cast.map(([kind, coat, size, mother], i) => this.make(i, kind, coat, size, mother)));
    for (const a of this.animals) if (a.mother !== null) { a.dam = this.animals[a.mother]; a.dam.calf = a; }
    // built while loading: each drawn once, buried
    for (const kind of KINDS) for (const d of this.draws[kind]) { d.data.fill(0); d.data[9] = -600; d.data[14] = 1; d.mesh.geometry.instanceCount = 1; d.mesh.visible = true; }
  }

  make(i, kind, coat, size, mother) {
    const K = this.model.kinds[kind], J = K.joints, at = (b) => J[this.model.bones.indexOf(b)];
    const hooves = HOOVES.map((name) => ({ name, rest: at(name)[1] * size, x: 0, z: 0, ox: 0, oy: 0, oz: 0, locked: false, step: -1, sx: 0, sz: 0, up: 0, kz: 0 }));
    return {
      i, kind, K, coat, size, mother: mother ?? null, dam: null, calf: null, long: size * K.nose / 1.687, wide: size * K.width / 0.722,
      shade: coat + (frac(i * 0.618) - 0.5) * 0.7, voice: kind === 'calf' ? rand(1.0, 1.14) : kind === 'bull' ? rand(0.9, 1) : 0.9 + frac(i * 0.381) * 0.2,
      x: 0, y: -600, z: 0, yaw: 0, pitch: 0, roll: 0, speed: 0, turning: 0, want: 0, course: 0, push: 0,
      clip: 'stand', u: Math.random(), was: 'stand', wasU: 0, fade: 1, rate: rand(0.9, 1.1), hooves, own: rand(-0.7, 0.7),
      state: 'graze', t: 0, from: { x: 0, z: 0 }, boxed: 0, long_: rand(3, 14), goal: { x: 0, z: 0 }, tx: null, tz: null, faceTo: null,
      alarm: 0, delay: 0, seen: false, heat: 0, ran: 0, running: 0, stamina: rand(15, 25), puff: 0, stuck: 0, calm: 0, kick: -1, kicked: rand(3, 9), flick: 0, flickIn: rand(1, 6), swish: 9, swishIn: rand(2, 12), look: 0, lookTo: 0, bawl: rand(2, 6), lost: false, threat: null, dist: 99, push: 0, hurry: 0, du: 0, sway: 0, rub: 0, warn: false, side: 1, wait: null, avoid: 0, lookAt_: 0,
      fA: new THREE.Vector4(), fB: new THREE.Vector4(),
      c: new Float32Array(BODY.length * 3), reach: 0, prev: { x: 0, z: 0, yaw: 0 }, lod: 0,
    };
  }

  watch(walker, pups) { this.walker = walker; this.pups = pups; }

  shift(dx, dz) {
    for (const a of this.animals) { a.x += dx; a.z += dz; a.goal.x += dx; a.goal.z += dz; a.prev.x += dx; a.prev.z += dz; a.from.x += dx; a.from.z += dz; if (a.tx !== null) { a.tx += dx; a.tz += dz; } for (const h of a.hooves) { h.x += dx; h.z += dz; } this.lay(a); }
    this.center.x += dx; this.center.z += dz; this.rider.x += dx; this.rider.z += dz;
    if (this.placed) this.write(); // the slide comes after update and before the picture
  }

  /** The middle of the herd, or null before it is anywhere. */
  get band() {
    if (!this.placed) return null;
    const o = this.out;
    o.x = this.center.x; o.z = this.center.z; o.far = Math.hypot(o.x - this.rider.x, o.z - this.rider.z);
    return o;
  }

  // ---------------------------------------------------------------- where they live
  /** How unfit a spot is for cattle: trees, water, steep ground. */
  rough(x, z) {
    const wx = x + origin.x, wz = z + origin.z, y = land.height(wx, wz), p = land.pond(wx, wz);
    return land.woods(wx, wz) + (p && land.shore(p, wx, wz) < 1.5 ? 9 : 0) + Math.max(0, Math.hypot(land.height(wx + 3, wz) - y, land.height(wx, wz + 3) - y) / 3 - 0.14) * 4;
  }

  /** Open grass 130 to 220 m from the barn, off the side the wild ones are not on; later, ahead and out of sight. A few tries a call. */
  seek(stride) {
    const p = stride.place;
    if (Math.hypot(p.x + origin.x, p.z + origin.z) > 260) this.first = false;
    for (let n = 0; n < 6; n++) {
      let x, z;
      if (this.first) {
        this.side ??= Math.random() < 0.5 ? 1 : -1;
        const a = (++this.tried > 40 ? -this.side : this.side) * rand(1.35, 2.5), r = rand(145, 195);
        x = Math.sin(a) * r - origin.x; z = Math.cos(a) * r - origin.z;
      } else {
        const behind = ++this.tried > 60, a = stride.yaw + (behind ? Math.PI + rand(-0.9, 0.9) : rand(-1.2, 1.2)), r = rand(280, 440);
        x = p.x + Math.sin(a) * r; z = p.z + Math.cos(a) * r;
        if (Math.hypot(x + origin.x, z + origin.z) < 130) continue;
        if (!behind && this.herd && !this.herd.hidden(p.x, p.z, x, z)) continue;
      }
      let worst = this.rough(x, z);
      for (let k = 0; k < 8; k++) worst = Math.max(worst, this.rough(x + Math.sin(k * 0.785) * 18, z + Math.cos(k * 0.785) * 18));
      if (worst > (this.tried > 90 ? 0.5 : 0.1)) continue;
      const band = this.herd?.band;
      if (band && Math.hypot(band.x - x, band.z - z) < 90) continue;
      this.tried = 0;
      this.settle(x, z);
      return;
    }
  }

  /** Puts the herd at this scene place, grazing, one or two lying. */
  settle(x, z) {
    this.center.x = x; this.center.z = z; this.heading = rand(-Math.PI, Math.PI);
    const done = [];
    for (const a of this.animals) {
      const dam = a.dam;
      for (let n = 0; n < 300; n++) {
        const t = rand(0, TAU), r = dam ? rand(1.6, 3) : Math.sqrt(Math.random()) * (10 + n / 20);
        a.x = (dam ? dam.x : x) + Math.sin(t) * r; a.z = (dam ? dam.z : z) + Math.cos(t) * r;
        a.yaw = near(this.heading + a.own * 0.8);
        this.lay(a);
        if (done.every((o) => this.gap(a, o) > 0.5) && this.rough(a.x, a.z) < 1) break;
      }
      done.push(a);
      Object.assign(a, { speed: 0, turning: 0, heat: 0, ran: 0, puff: 0, alarm: 0, calm: 0, threat: null, faceTo: null, seen: false, lookTo: 0, look: 0 });
      this.begin(a, 'graze', rand(4, 20));
      a.clip = a.was = 'graze'; a.fade = 1; a.u = Math.random();
      for (const h of a.hooves) { h.locked = false; h.ox = h.oy = h.oz = 0; h.step = -1; }
      this.lean(a, 1);
    }
    for (const a of [this.animals[1], this.animals[3]]) if (a && a.kind === 'cow') { this.begin(a, 'lie', rand(50, 110)); a.clip = a.was = 'rest'; a.part = 1; }
    this.placed = true; this.first = false;
  }

  begin(a, state, long = 8) { a.state = state; a.t = 0; a.long_ = long; a.part = 0; a.want = 0; }

  /** Changes clip, fading from the one before. */
  play(a, clip) {
    if (a.clip === clip) return;
    if (a.fade < 0.6 && clip !== 'liedown' && clip !== 'getup') return; // one blend at a time
    const moving = GAITS[clip] && GAITS[a.clip];
    a.was = a.clip; a.wasU = a.u; a.clip = clip; a.fade = 0;
    if (!moving) a.u = ONCE[clip] || FOLDED[clip] ? 0 : GAITS[clip] ? 0.02 : Math.random();
  }

  // ---------------------------------------------------------------- what stands in the way
  lay(a) {
    const s = Math.sin(a.yaw), k = Math.cos(a.yaw), c = a.c, down = FOLDED[a.clip] ? 1.18 : 1;
    let reach = 0;
    for (let i = 0; i < BODY.length; i++) {
      const [along, r] = BODY[i], on = along * a.long;
      c[i * 3] = a.x + s * on; c[i * 3 + 1] = a.z + k * on; c[i * 3 + 2] = r * a.wide * down;
      reach = Math.max(reach, Math.abs(on) + r * a.wide * down);
    }
    a.reach = reach;
  }

  /** Daylight between two bodies given as circles; `this.nx, nz` points from the first to the second where they are closest. */
  gap(a, b) {
    const A = a.c, B = b.c;
    let best = 1e9;
    for (let i = 0; i < A.length; i += 3) for (let j = 0; j < B.length; j += 3) {
      if (A[i + 2] < 0 || B[j + 2] < 0) continue;
      const dx = B[j] - A[i], dz = B[j + 1] - A[i + 1], d = Math.sqrt(dx * dx + dz * dz), g = d - A[i + 2] - B[j + 2];
      if (g < best) { best = g; this.nx = dx / (d || 1); this.nz = dz / (d || 1); }
    }
    return best;
  }

  /** Puts circles of the herd within `far` of a spot onto a list of things to go round: as numbers for her on foot, as `{x, z, r}` for a dog. */
  circles(x, z, far, list, flat = false) {
    if (!this.placed) return;
    let n = 0;
    for (const a of this.animals) if (Math.abs(a.x - x) < far + 2 && Math.abs(a.z - z) < far + 2) for (let i = 0; i < a.c.length; i += 3) {
      if (flat) list.push(a.c[i], a.c[i + 1], a.c[i + 2]);
      else { const o = (this.lent[n++] ??= { x: 0, z: 0, r: 0 }); o.x = a.c[i]; o.z = a.c[i + 1]; o.r = a.c[i + 2]; list.push(o); }
    }
  }

  /** The nearest one to a scene place; how far is left in `nearest.d`. */
  nearest(x, z, skip = null) {
    let best = null, low = 1e9;
    if (this.placed) for (const a of this.animals) { const d = Math.hypot(a.x - x, a.z - z); if (d < low && a.kind !== skip) { low = d; best = a; } }
    this.low = low;
    return best;
  }

  /** The one farthest from the middle of the herd, if any has broken away. */
  stray(far = 8) {
    let best = null, most = far;
    for (const a of this.animals) { const d = Math.hypot(a.x - this.center.x, a.z - this.center.z); if (d > most && a.kind === 'cow') { most = d; best = a; } }
    return best;
  }

  /** Gathers what a body must stay out of that will not give way: Sparky, the dogs, her, the wild horses. */
  obstacles() {
    const S = this.solid, C = this.center;
    let n = 0;
    const add = (x, z, r, who) => { if (r > 0 && Math.abs(x - C.x) < 60 && Math.abs(z - C.z) < 60) { const o = (S[n] ??= { x: 0, z: 0, r: 0, who: 0 }); o.x = x; o.z = z; o.r = r; o.who = who; n++; } };
    const g = this.herd?.ghost;
    if (g) { this.herd.layRider(); for (let i = 0; i < g.c.length; i += 3) add(g.c[i], g.c[i + 1], g.c[i + 2], 'horse'); }
    for (const d of this.pups) { const p = d.place, s = Math.sin(d.body.yaw), k = Math.cos(d.body.yaw); for (const [on, r] of d.sizes) add(p.x + s * on, p.z + k * on, r, d); }
    if (this.walker?.on) add(this.walker.place.x, this.walker.place.z, 0.3, 'her');
    if (this.herd?.placed) for (const h of this.herd.horses) if (Math.hypot(h.x - C.x, h.z - C.z) < 60) for (let i = 0; i < h.c.length; i += 3) add(h.c[i], h.c[i + 1], h.c[i + 2], 'wild');
    this.solids = n;
  }

  /** How bad a way ahead is: trunks, water, walls and rails, steep ground, the things that will not give way. */
  blocked(a, course, far) {
    const s = Math.sin(course), k = Math.cos(course);
    let bad = 0;
    for (const at of [0.45, 1]) {
      const d = a.long * 1.5 + far * at, x = a.x + s * d, z = a.z + k * d, wx = x + origin.x, wz = z + origin.z;
      if (this.trees) bad += this.trees.blockers(x, z, a.wide * 0.6, this.hits).length;
      if (land.water(wx, wz) > 0.12) bad += 2;
      if (Math.abs(wx) < 90 && Math.abs(wz) < 130) for (const b of this.blockers) if (Math.abs(wx - b.x) < b.hx + 0.8 && Math.abs(wz - b.z) < b.hz + 0.8) { bad += 2; break; }
      for (let i = 0; i < this.solids; i++) { const o = this.solid[i]; if (Math.hypot(o.x - x, o.z - z) < o.r + a.wide * 0.5) { bad += 1; break; } }
    }
    return bad;
  }

  /** Pushes one body out of trunks, walls, rails and water. Returns how deep it was. */
  fixed(a, most) {
    let deep = 0;
    const out = (cx, cz, r, x, z) => {
      const dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz) || 1, push = Math.min(r - d, most);
      if (r - d > deep) deep = r - d;
      if (push > 0) { a.x += (dx / d) * push; a.z += (dz / d) * push; }
    };
    for (let i = 0; i < a.c.length; i += 3) {
      const x = a.c[i], z = a.c[i + 1], r = a.c[i + 2], wx = x + origin.x, wz = z + origin.z;
      if (this.trees) { const n = this.trees.blockers(x, z, r, this.hits); for (let j = 0; j < n.length; j++) out(n[j].x, n[j].z, n[j].r + r, x, z); }
      if (Math.abs(wx) < 90 && Math.abs(wz) < 130) for (const b of this.blockers) {
        const ox = wx - b.x, oz = wz - b.z;
        if (Math.abs(ox) > b.hx + r || Math.abs(oz) > b.hz + r) continue;
        const cx = x - ox + clamp(ox, -b.hx, b.hx), cz = z - oz + clamp(oz, -b.hz, b.hz);
        if (cx === x && cz === z) out(x - ox, z - oz, Math.min(b.hx, b.hz) + r + Math.abs(ox) + Math.abs(oz), x, z); else out(cx, cz, r, x, z);
      }
    }
    const wet = land.water(a.c[9] + origin.x, a.c[10] + origin.z) - 0.14; // the shoulder
    if (wet > 0) { const w = land.pond(a.c[9] + origin.x, a.c[10] + origin.z); out(w.x - origin.x, w.z - origin.z, Math.hypot(a.x + origin.x - w.x, a.z + origin.z - w.z) + Math.min(most, wet), a.x, a.z); }
    return deep;
  }

  // ---------------------------------------------------------------- what frightens them
  look(dt, stride) {
    const T = this.threats, p = stride.place, set = (t, x, z, zone, notice, horse) => {
      const vx = t.on ? (x - t.x) / dt : 0, vz = t.on ? (z - t.z) / dt : 0, jump = Math.hypot(vx, vz) > 25;
      t.vx = jump ? 0 : vx; t.vz = jump ? 0 : vz; t.x = x; t.z = z; t.zone = zone; t.notice = notice; t.horse = horse; t.on = true;
    };
    set(T[0], p.x, p.z, 1, 40, true);
    for (let i = 0; i < 2; i++) { const d = this.pups[i]; if (d) set(T[1 + i], d.place.x, d.place.z, i ? 0.25 : 0.45, 14, false); else T[1 + i].on = false; }
    if (this.walker?.on) set(T[3], this.walker.place.x, this.walker.place.z, 0.75, 34, false); else T[3].on = false;
  }

  /** What each one feels of what is near: how much it is pressed, and by whom; heads come up one after another. */
  feel(a, dt) {
    let push = 0, worst = null, seen = null, low = 1e9, sx = 0, sz = 0;
    for (const t of this.threats) {
      if (!t.on) continue;
      const dx = a.x - t.x, dz = a.z - t.z, d = Math.max(0, Math.hypot(dx, dz) - 0.8), v = Math.hypot(t.vx, t.vz), toward = Math.max(0, (t.vx * dx + t.vz * dz) / (Math.hypot(dx, dz) || 1));
      const r = ZONE[a.kind] * t.zone * (1 + Math.min(1.3, toward * 0.16 + v * 0.03)); // fast and straight at it is felt from farther off
      const p = d < r ? 1 - d / r : 0;
      if (p > push) { push = p; worst = t; sx = t.vx; sz = t.vz; }
      const n = t.notice + Math.min(25, v * 3);
      if (d < n && d / n < low) { low = d / n; seen = t; a.dist = d; }
    }
    a.push = push; a.hurry = Math.hypot(sx, sz);
    if (seen) {
      if (!a.seen) { a.seen = true; a.delay = rand(0.2, 1.2) + Math.min(2.6, a.dist / 14) * Math.random(); }
      a.alarm = 6;
    } else if ((a.alarm -= dt) <= 0) a.seen = false;
    a.threat = worst ?? seen ?? (a.alarm > 0 ? a.threat : null);
    if (a.seen && a.delay > 0 && (a.delay -= dt * (push > 0 ? 8 : 1)) > 0) return false;
    return a.alarm > 0;
  }

  // ---------------------------------------------------------------- one animal's mind
  mind(a, dt) {
    const aware = this.feel(a, dt), t = a.threat, C = this.center, H = this.heading;
    a.t += dt; a.lookTo = 0; a.faceTo = null;
    const folded = FOLDED[a.clip] === 1 && a.state === 'lie';
    const toT = t ? Math.atan2(t.x - a.x, t.z - a.z) : 0, offT = t ? near(toT - a.yaw) : 0;
    if (a.push > 0.02 || a.heat > 0.3) {
      if (a.state === 'lie') { this.begin(a, 'rise'); return this.rise(a, dt); }
      if (a.state !== 'go' && a.state !== 'rise') this.begin(a, 'go', 1e9);
    }
    if (a.state === 'rise') return this.rise(a, dt);
    if (a.state === 'go') return this.flee(a, dt);
    if (aware && t) {
      // chewing stops, the head comes up and they stare; the nearest get up and walk off, looking back
      if (a.dist < 20 * (t.horse ? 1 : 0.6)) {
        if (a.state === 'lie') { this.begin(a, 'rise'); return this.rise(a, dt); }
        if (a.state !== 'leave' && a.dist < 15 * (t.horse ? 1 : 0.6)) { this.begin(a, 'leave', rand(4, 9)); a.course = Math.atan2(a.x - t.x, a.z - t.z) + a.own * 0.5; }
      }
      if (a.state === 'leave') {
        if (a.t > a.long_) this.begin(a, 'watch', 6);
        else { this.steer(a, a.course, a.dist < 14 ? 0.9 : 0.55, dt); a.lookTo = clamp(near(toT - a.yaw), -1.25, 1.25); return; }
      }
      if (a.state === 'lie') { a.lookTo = clamp(offT, -0.9, 0.9); return this.lie(a, dt); }
      if (a.state !== 'watch' && a.state !== 'face') this.begin(a, 'watch', rand(3, 6)); // one that has turned to face stays squared up
      a.t = 0;
    }
    if (a.state === 'watch' || a.state === 'face') {
      // turned to face what moved them, head up; after a while, back to the grass
      if (t && Math.abs(offT) > (a.state === 'face' ? 0.35 : 1.0)) a.faceTo = toT;
      if (a.kind === 'bull' && t && !t.horse && a.dist < 6) { this.stand(a, 'graze'); a.faceTo = Math.abs(offT) > 0.3 ? toT : null; a.warn = true; } // head down at a dog
      else { this.stand(a, 'alert'); a.warn = false; }
      a.lookTo = clamp(offT, -1.1, 1.1);
      if (a.t > a.long_) { a.threat = null; this.begin(a, 'graze', rand(3, 12)); }
      return this.halt(a, dt);
    }
    if (a.kind === 'calf' && a.dam) return this.calf(a, dt);
    switch (a.state) {
      case 'lie': return this.lie(a, dt);
      case 'graze': {
        this.stand(a, 'graze');
        if (Math.abs(near(H + a.own - a.yaw)) > 1.2) a.faceTo = H + a.own * 0.7;
        if (a.t > a.long_) this.choose(a);
        return this.halt(a, dt);
      }
      case 'idle': {
        this.stand(a, 'stand');
        if (a.t > a.long_) this.begin(a, 'graze', rand(10, 35));
        return this.halt(a, dt);
      }
      case 'swish': {
        this.stand(a, 'swish');
        if (a.clip === 'swish' && a.u >= 1) this.begin(a, 'graze', rand(6, 20));
        return this.halt(a, dt);
      }
      case 'walk': { // drifting on to fresh grass, muzzle down, or back to the others
        const dx = a.goal.x - a.x, dz = a.goal.z - a.z, d = Math.hypot(dx, dz), far = Math.hypot(C.x - a.x, C.z - a.z) > 18;
        if (d < 0.6 || a.t > a.long_) { this.begin(a, 'graze', rand(8, 30)); return this.halt(a, dt); }
        this.steer(a, Math.atan2(dx, dz), far ? 1.0 : 0.28, dt, !far);
        return;
      }
      case 'scratch': return this.scratch(a, dt);
      case 'drink': return this.drink(a, dt);
      default: this.begin(a, 'graze', 8);
    }
  }

  /** What a grazing animal does next. */
  choose(a) {
    const C = this.center, r = Math.random(), far = Math.hypot(C.x - a.x, C.z - a.z);
    if (far > 14) { this.begin(a, 'walk', 30); a.goal.x = C.x + rand(-7, 7); a.goal.z = C.z + rand(-7, 7); return; }
    const down = this.animals.filter((o) => o.state === 'lie').length;
    if (r < 0.46) { const h = this.heading + a.own * 1.2, d = rand(1, 5); this.begin(a, 'walk', 25); a.goal.x = a.x + Math.sin(h) * d; a.goal.z = a.z + Math.cos(h) * d; }
    else if (r < 0.54) this.begin(a, 'idle', rand(5, 14));
    else if (r < 0.66) this.begin(a, 'swish');
    else if (r < 0.77 && down < this.animals.length / 3 && a.kind !== 'bull') this.begin(a, 'lie', rand(45, 140));
    else if (r < 0.83 && !this.animals.some((o) => o.state === 'scratch') && this.post(a)) this.begin(a, 'scratch', rand(10, 18));
    else if (r < 0.9 && this.pond && Math.hypot(this.pond.x - origin.x - a.x, this.pond.z - origin.z - a.z) < 90) this.drinkAt(a);
    else this.begin(a, 'graze', rand(8, 28));
    if (r > 0.95) this.heading = near(this.heading + rand(-0.6, 0.6));
  }

  /** Stands in one of the clips that keep all four feet down. */
  stand(a, clip) {
    if (Math.abs(a.speed) < 0.12 && !a.faceTo) this.play(a, clip);
  }

  halt(a, dt) {
    if (a.faceTo !== null) return this.spin(a, a.faceTo, dt);
    a.want = 0;
    a.speed = Math.max(0, a.speed - 2 * dt);
    a.turning *= Math.exp(-dt * 4);
    if (a.speed > 0.05) this.gait(a);
    else if (GAITS[a.clip]) this.play(a, a.state === 'watch' || a.state === 'face' ? 'alert' : a.state === 'graze' ? 'graze' : 'stand');
  }

  /** Turns on the spot, stepping round. */
  spin(a, to, dt) {
    const off = near(to - a.yaw);
    a.speed = Math.max(0, a.speed - 2.5 * dt);
    if (Math.abs(off) < 0.1 || a.speed > 0.1) { a.faceTo = null; if (a.speed > 0.05) this.gait(a); return; }
    const clip = off > 0 ? 'turnL' : 'turnR';
    if (a.clip !== 'turnL' && a.clip !== 'turnR' || a.fade >= 1) this.play(a, clip);
    if (a.clip === clip) { const C = a.K.clips[clip], rate = (a.heat > 0.3 || a.warn ? 1.7 : 1) * Math.min(1, 0.35 + Math.abs(off)); a.turning = C.turn / C.duration * rate; }
  }

  /** Sets off along a course at a speed: turning and picking up pace only as fast as 600 kg can. */
  steer(a, course, want, dt, head = false) {
    a.want = want; a.course = course;
    if ((a.lookAt_ -= dt) <= 0) { // look a little way ahead and take the clearer side
      a.lookAt_ = 0.25; a.avoid = 0;
      const far = 1 + a.speed * 1.4;
      let low = this.blocked(a, course, far);
      if (low) for (const turn of [0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.7]) { const r = this.blocked(a, course + turn, far) + Math.abs(turn) * 0.05; if (r < low) { low = r; a.avoid = turn; } }
    }
    course += a.avoid;
    // the others in the way: ease off behind one, bear away from one alongside
    let steer = 0, limit = 9;
    const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
    for (const o of this.animals) {
      if (o === a) continue;
      const rx = o.x - a.x, rz = o.z - a.z;
      if (Math.abs(rx) > 7 || Math.abs(rz) > 7) continue;
      const on = rx * fx + rz * fz, over = rx * fz - rz * fx, long = 1.6 * (a.long + o.long) + a.speed * 0.5, side = a.wide * 0.45 + o.wide * 0.45 + 0.35;
      if (on < -0.5 || on > long || Math.abs(over) > side + 0.6) continue;
      const kin = o === a.dam || o === a.calf, ov = o.speed * Math.cos(o.yaw - a.yaw);
      if (Math.abs(over) < side) limit = Math.min(limit, Math.max(0, ov + (on - long * 0.72) * 1.1));
      steer += (over > 0 ? -1 : 1) * (1 - on / long) * (kin ? 0.4 : 0.9);
    }
    want = Math.min(want, limit);
    if (limit < 0.2 && a.speed < 0.15) a.stuck += dt * 2; // head to head, each would wait for the other for ever
    course += clamp(steer, -1, 1);
    const off = near(course - a.yaw);
    if (a.speed < 0.15 && Math.abs(off) > 1.15) return this.spin(a, course, dt); // round first, then off
    if (Math.abs(off) > 1.3) want = Math.min(want, 1.4);
    const nimble = a.kind === 'calf' ? 1.5 : 1;
    a.speed += clamp(want - a.speed, -3 * dt, 2.5 * dt);
    const most = Math.min(0.62, 2.6 / Math.max(a.speed, 0.6)) * nimble * Math.min(1, 0.3 + a.speed);
    a.turning += (clamp(off * 1.8, -most, most) - a.turning) * Math.min(1, 4 * dt);
    if (a.speed > 0.04) this.gait(a, head); else this.play(a, a.heat > 0.3 ? 'alert' : 'stand');
  }

  gait(a, head = false) {
    const v = a.speed, c = a.clip, size = a.kind === 'calf' ? 0.85 : 1;
    this.play(a, v > (c === 'lope' ? 3.7 : 4.3) * size ? 'lope' : v > (c === 'trot' || c === 'lope' ? 1.7 : 2.1) * size ? 'trot' : head && v < 0.6 ? 'grazestep' : 'walk');
  }

  /** Pushed: away from it, forward or back by which side of the shoulder it comes from, and with the others. */
  flee(a, dt) {
    const t = a.threat, C = this.center, fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
    let x = 0, z = 0, mates = 0, hx = 0, hz = 0, cx = 0, cz = 0, pace = 0;
    for (const o of this.animals) {
      if (o === a) continue;
      cx += o.x; cz += o.z; mates++;
      const d = Math.hypot(o.x - a.x, o.z - a.z);
      if (o.state === 'go' && d < 30) { const w = (o.i === 0 ? 3 : 1) * (0.3 + o.speed); hx += Math.sin(o.yaw) * w; hz += Math.cos(o.yaw) * w; pace = Math.max(pace, o.speed); }
      if (d < 2.6 && d > 0.01) { x -= (o.x - a.x) / d * (2.6 - d) * 0.35; z -= (o.z - a.z) / d * (2.6 - d) * 0.35; }
    }
    cx /= mates || 1; cz /= mates || 1;
    const apart = Math.hypot(cx - a.x, cz - a.z), group = Math.hypot(hx, hz);
    let want = 0;
    if (a.push > 0.02 && t) {
      const ax = a.x - t.x, az = a.z - t.z, d = Math.hypot(ax, az) || 1;
      // the point of balance: from behind the shoulder it goes on, from ahead of it it turns back
      const shoulder = a.long * 0.45, ahead = (t.x - a.x - fx * shoulder) * fx + (t.z - a.z - fz * shoulder) * fz > 0;
      x += ax / d * 1.3 + fx * (ahead ? -0.35 : 0.8); z += az / d * 1.3 + fz * (ahead ? -0.35 : 0.8);
      const behind = near(Math.atan2(-ax, -az) - a.yaw - Math.PI);
      if (Math.abs(behind) < 0.45) { const bend = (behind >= 0 ? -1 : 1) * 0.35; x += fz * bend; z -= fx * bend; a.lookTo = behind >= 0 ? -1.2 : 1.2; } // straight behind: round to see
      else if (Math.abs(near(Math.atan2(-ax, -az) - a.yaw)) > 1.5) a.lookTo = clamp(near(Math.atan2(-ax, -az) - a.yaw), -0.8, 0.8);
      want = 1.1 + a.push * 4.6 + Math.min(2.2, a.hurry * 0.4);
      a.heat = Math.min(1, Math.max(a.heat, 0.45) + a.push * dt * 1.5); a.calm = 0;
    } else {
      a.heat = Math.max(0, a.heat - dt * 0.14); a.calm += dt;
      want = Math.min(pace * 0.8, 2.2) * Math.min(1, a.heat * 1.6);
    }
    if (group > 0.1) { x += hx / group * 0.9; z += hz / group * 0.9; }
    if (mates && apart > 3.5) {
      // one cut off tries hard to get back, round whoever stands between
      const lost = apart > 14, pull = lost ? 2.2 : Math.min(1.1, (apart - 3.5) / 9);
      let way = Math.atan2(cx - a.x, cz - a.z);
      if (lost && t) { const off = near(Math.atan2(t.x - a.x, t.z - a.z) - way); if (Math.abs(off) < 0.9 && Math.hypot(t.x - a.x, t.z - a.z) < Math.min(apart, 16)) way -= (off >= 0 ? 1 : -1) * 1.25; }
      x += Math.sin(way) * pull; z += Math.cos(way) * pull;
      if (lost) { want = Math.max(want, a.push > 0.02 ? 4.2 : 2.6); a.heat = Math.max(a.heat, 0.4); a.calm = 0; }
    }
    if (a.dam) { // a calf stays with its mother before all else
      const d = Math.hypot(a.dam.x - a.x, a.dam.z - a.z), sy = Math.sin(a.dam.yaw), cy = Math.cos(a.dam.yaw), side = (a.x - a.dam.x) * cy - (a.z - a.dam.z) * sy > 0 ? 1 : -1;
      const gx = a.dam.x + cy * side * 1.1 - sy * 0.3 - a.x, gz = a.dam.z - sy * side * 1.1 - cy * 0.3 - a.z, gd = Math.hypot(gx, gz) || 1, k = Math.min(3, d / 2);
      x += gx / gd * k; z += gz / gd * k;
      want = d > 3 ? Math.max(want, a.dam.speed + Math.min(2.5, (d - 3) * 0.5)) : lerp(want, a.dam.speed, 0.6);
    }
    if (a.calf && Math.hypot(a.calf.x - a.x, a.calf.z - a.z) > 6) want = Math.min(want, Math.max(1.6, a.calf.speed * 0.9)); // she will not leave it
    // they tire: after a quarter of a minute of running they slow, puffing
    if (a.ran > a.stamina) want = Math.min(want, a.ran > a.stamina + 7 ? 1.3 : 2.6);
    if (a.speed < 2.2) want = Math.min(want, 2.9); // a trot first, then the lope
    a.running = a.speed > 2.3 ? a.running + dt : 0;
    if (a.running > 0.9 && a.ran <= a.stamina && a.push > 0.3) want = Math.max(want, 2.6 + a.push * 4);
    if (a.kind === 'bull') want = Math.min(want, 4.5);
    want = Math.min(want, a.kind === 'calf' ? 5.6 : 5.8);
    if (a.push > 0.5 && a.speed > 1.5 && a.kind !== 'bull' && (a.kicked -= dt) < 0) { a.kicked = rand(5, 16); a.kick = 0; }
    // boxed in by water, a wall or the others with nobody at its back: it gives up trying and stands
    if (a.push > 0.02 || Math.hypot(a.x - a.from.x, a.z - a.from.z) > 0.8) { a.from.x = a.x; a.from.z = a.z; a.boxed = 0; } else a.boxed += dt;
    if (a.calm > 2.5 && a.heat < 0.3 || a.calm > 9 || a.boxed > 7) {
      a.boxed = 0; // left alone: stop, turn round and face, then graze
      a.heat = 0;
      this.begin(a, 'face', rand(7, 16));
      return;
    }
    this.steer(a, x || z ? Math.atan2(x, z) : a.yaw, want, dt);
  }

  rise(a, dt) {
    a.want = a.speed = a.turning = 0;
    if (a.clip === 'liedown') { if (a.u >= 1) this.play(a, 'rest'); return; } // down first, before it can get up
    if (a.clip === 'rest') { a.wait ??= rand(0.1, 1.2); if ((a.wait -= dt) <= 0) { a.wait = null; this.play(a, 'getup'); } return; } // not all at the same moment
    if (a.clip === 'getup' && a.u < 1) return;
    this.begin(a, a.push > 0.02 || a.heat > 0.3 ? 'go' : 'watch', a.push > 0.02 || a.heat > 0.3 ? 1e9 : rand(2, 4));
    this.play(a, 'stand');
  }

  lie(a, dt) {
    a.want = a.speed = a.turning = 0;
    if (!a.part) { if (a.fade >= 1) { this.play(a, 'liedown'); a.part = 1; } return; }
    if (a.clip === 'liedown' && a.u >= 1) this.play(a, 'rest');
    if (a.clip === 'rest' && a.t > a.long_) { a.part = 2; this.play(a, 'getup'); }
    if (a.clip === 'getup' && a.u >= 1) { this.play(a, 'stand'); this.begin(a, 'idle', rand(3, 8)); }
  }

  /** A calf keeps to its mother, and now and then runs for the fun of it. */
  calf(a, dt) {
    const m = a.dam, d = Math.hypot(m.x - a.x, m.z - a.z);
    if (a.state === 'play') {
      if (a.t > a.long_) { this.begin(a, 'graze', rand(6, 15)); return this.halt(a, dt); }
      const to = Math.atan2(m.x - a.x, m.z - a.z);
      return this.steer(a, to + a.side * (d < 7 ? 1.9 : 0.7), a.t > a.long_ - 1 ? 1.6 : 4.6, dt);
    }
    if (a.state === 'lie') { if (d > 9) a.long_ = 0; return this.lie(a, dt); }
    if (d > (a.state === 'walk' ? 2.6 : 5)) {
      if (a.state !== 'walk') this.begin(a, 'walk', 40);
      const sy = Math.sin(m.yaw), cy = Math.cos(m.yaw), side = (a.x - m.x) * cy - (a.z - m.z) * sy > 0 ? 1 : -1, gx = m.x + cy * side * 1.2, gz = m.z - sy * side * 1.2;
      return this.steer(a, Math.atan2(gx - a.x, gz - a.z), d > 12 ? 4 : d > 6 ? 2.6 : 1, dt);
    }
    if (a.state === 'walk') this.begin(a, 'graze', rand(4, 14));
    if (a.t > a.long_) {
      const r = Math.random();
      if (r < 0.22) { this.begin(a, 'play', rand(3, 6)); a.side = Math.random() < 0.5 ? 1 : -1; }
      else if (r < 0.45) this.begin(a, 'swish');
      else if (r < 0.6 && m.state === 'lie') this.begin(a, 'lie', rand(30, 70));
      else this.begin(a, r < 0.75 ? 'idle' : 'graze', rand(5, 14));
    }
    if (a.state === 'swish') { this.stand(a, 'swish'); if (a.clip === 'swish' && a.u >= 1) this.begin(a, 'graze', 8); }
    else this.stand(a, a.state === 'idle' ? 'stand' : 'graze');
    return this.halt(a, dt);
  }

  /** A trunk to rub on, if one stands near. */
  post(a) {
    if (!this.trees) return false;
    const n = this.trees.blockers(a.x, a.z, 28, this.hits);
    let best = null, low = 28;
    for (let i = 0; i < n.length; i++) { const d = Math.hypot(n[i].x - a.x, n[i].z - a.z); if (d < low && n[i].r > 0.12) { low = d; best = n[i]; } }
    if (!best) return false;
    const way = Math.atan2(a.x - best.x, a.z - best.z), out = best.r + a.wide * 0.4 + 0.06;
    a.goal.x = best.x + Math.sin(way) * out; a.goal.z = best.z + Math.cos(way) * out; a.tx = best.x; a.tz = best.z;
    return true;
  }

  scratch(a, dt) {
    const dx = a.goal.x - a.x, dz = a.goal.z - a.z, d = Math.hypot(dx, dz), trunk = Math.atan2(a.tx - a.x, a.tz - a.z);
    if (a.part === 0) { // walk up to stand beside it
      if (d < 0.5 || Math.hypot(a.tx - a.x, a.tz - a.z) < 1.1 * a.wide + 0.4) a.part = 1;
      else if (a.t > 40) return this.begin(a, 'graze', 10);
      else return this.steer(a, Math.atan2(dx, dz), clamp(d * 0.4, 0.3, 1), dt);
    }
    this.stand(a, 'stand');
    const side = near(trunk - a.yaw) > 0 ? 1 : -1;
    if (a.part === 1) { a.faceTo = trunk - side * Math.PI / 2; if (Math.abs(near(a.faceTo - a.yaw)) < 0.2) { a.part = 2; a.faceTo = null; a.t = 0; } }
    else {
      a.rub = -side * 0.055 * Math.max(0, Math.sin(a.t * 4.2)) * Math.min(1, a.t); // leans in and drags up and down it
      a.lookTo = -side * 0.25;
      if (a.t > a.long_) { a.rub = 0; return this.begin(a, 'graze', rand(8, 20)); }
    }
    return this.halt(a, dt);
  }

  drinkAt(a) {
    const p = this.pond, from = Math.atan2(a.x + origin.x - p.x, a.z + origin.z - p.z) + rand(-0.4, 0.4), e = land.edge(p, from, 1.02);
    this.begin(a, 'drink', 80);
    a.way = from; a.goal.x = e[0] - origin.x + Math.sin(from) * a.long * 1.4; a.goal.z = e[1] - origin.z + Math.cos(from) * a.long * 1.4;
  }

  drink(a, dt) {
    const dx = a.goal.x - a.x, dz = a.goal.z - a.z, d = Math.hypot(dx, dz);
    if (a.part === 0) {
      if (a.t > a.long_) return this.begin(a, 'graze', 10);
      if (d > 0.7) return this.steer(a, Math.atan2(dx, dz), clamp(d * 0.4, 0.35, 1.2), dt);
      a.part = 1; a.t = 0;
    }
    if (a.part === 1) { a.faceTo = a.way + Math.PI; if (Math.abs(near(a.faceTo - a.yaw)) < 0.15) { a.part = 2; a.faceTo = null; a.t = 0; } }
    else { this.stand(a, 'graze'); if (a.t > 14) return this.begin(a, 'graze', rand(5, 15)); }
    return this.halt(a, dt);
  }

  // ---------------------------------------------------------------- moving, and not through anything
  move(a, dt) {
    const C = a.K.clips[a.clip], turn = a.clip === 'turnL' || a.clip === 'turnR';
    let du = dt * a.rate / C.duration;
    if (turn) { du = a.turning / C.turn * dt; a.yaw = near(a.yaw + a.turning * dt); }
    else if (GAITS[a.clip]) {
      // the legs move the body: the cycle goes by the ground covered
      du = a.speed * dt / (C.stride * a.size);
      a.yaw = near(a.yaw + a.turning * dt);
      a.x += Math.sin(a.yaw) * a.speed * dt; a.z += Math.cos(a.yaw) * a.speed * dt;
    } else if (FOLDED[a.clip] || ONCE[a.clip]) du = dt / C.duration * (a.clip === 'getup' && a.push > 0 ? 1.35 : 1);
    a.du = du;
    a.u = ONCE[a.clip] ? Math.min(1, a.u + du) : frac(a.u + du);
    if (a.fade < 1) {
      a.fade = Math.min(1, a.fade + dt / (FOLDED[a.clip] || FOLDED[a.was] ? 0.25 : GAITS[a.clip] ? 0.3 : 0.6));
      const W = a.K.clips[a.was];
      if (!ONCE[a.was]) a.wasU = frac(a.wasU + (GAITS[a.was] ? du : dt / W.duration));
    }
  }

  /** No body overlaps another, or anything solid: push apart a step at a time, and whoever still cannot be cleared stays put. */
  solve(dt, stride) {
    const A = this.animals, S = this.solid;
    for (const a of A) { this.lay(a); a.held = false; a.most = (a.speed + 1.6) * dt; }
    for (let pass = 0; pass < 3; pass++) for (let i = 0; i < A.length; i++) {
      const a = A[i];
      for (let j = i + 1; j < A.length; j++) {
        const b = A[j];
        if (Math.hypot(a.x - b.x, a.z - b.z) > a.reach + b.reach + 0.1) continue;
        const g = this.gap(a, b) - 0.04;
        if (g >= 0) continue;
        // the lying one and the standing one give way to whoever is moving
        const wa = FOLDED[a.clip] ? 0.05 : FOLDED[b.clip] ? 0.95 : a.kind === 'calf' ? 0.75 : b.kind === 'calf' ? 0.25 : 0.5;
        const ka = Math.min(a.most, -g * wa), kb = Math.min(b.most, -g * (1 - wa));
        a.x -= this.nx * ka; a.z -= this.nz * ka; b.x += this.nx * kb; b.z += this.nz * kb;
        this.lay(a); this.lay(b);
      }
      for (let n = 0; n < this.solids; n++) {
        const o = S[n], dx = a.x - o.x, dz = a.z - o.z;
        if (dx * dx + dz * dz > (a.reach + o.r + 0.1) ** 2) continue;
        for (let k = 0; k < a.c.length; k += 3) {
          const ex = a.c[k] - o.x, ez = a.c[k + 1] - o.z, d = Math.hypot(ex, ez), into = a.c[k + 2] + o.r + 0.03 - d;
          if (into <= 0 || d < 1e-4) continue;
          const push = Math.min(into, a.most * 2);
          a.x += ex / d * push; a.z += ez / d * push; this.lay(a);
        }
      }
      if (this.fixed(a, a.most * 2) > 0) this.lay(a);
    }
    // the hard rule
    const stay = (a) => { a.x = a.prev.x; a.z = a.prev.z; a.yaw = a.prev.yaw; a.held = true; this.lay(a); };
    for (let again = 0; again < 3; again++) for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) {
      const a = A[i], b = A[j];
      if ((a.held && b.held) || Math.hypot(a.x - b.x, a.z - b.z) > a.reach + b.reach || this.gap(a, b) >= 0) continue;
      if (!a.held) stay(a);
      if (!b.held) stay(b);
    }
    // Sparky goes where he is ridden: where one he touches could not get out of the way, he is stopped against it
    const g = this.herd?.ghost, own = this.herd?.own;
    if (g) for (const a of A) {
      if (Math.hypot(a.x - g.x, a.z - g.z) > a.reach + g.reach + 0.2) continue;
      for (let pass = 0; pass < 4; pass++) {
        const into = -this.gap(a, g);
        if (into <= 0) break;
        const sx = this.nx * (into + 0.01), sz = this.nz * (into + 0.01);
        stride.shift(sx, sz);
        if (own) { own.position.x += sx; own.position.z += sz; own.updateMatrixWorld(true); }
        for (let i = 0; i < g.c.length; i += 3) { g.c[i] += sx; g.c[i + 1] += sz; }
        g.x += sx; g.z += sz;
      }
    }
    // and a dog that ran into one is put back outside it
    for (const d of this.pups) {
      const p = d.place, s = Math.sin(d.body.yaw), k = Math.cos(d.body.yaw);
      for (const [on, r] of d.sizes) {
        const x = p.x + s * on, z = p.z + k * on;
        for (const a of A) {
          if (Math.abs(a.x - x) > 2.5 || Math.abs(a.z - z) > 2.5) continue;
          for (let i = 0; i < a.c.length; i += 3) {
            const ex = x - a.c[i], ez = z - a.c[i + 1], e = Math.hypot(ex, ez), into = a.c[i + 2] + r - e;
            if (into > 0 && e > 1e-4) { p.x += ex / e * into; p.z += ez / e * into; }
          }
        }
      }
    }
    for (const a of A) {
      if (a.held) { a.speed *= 0.6; a.stuck += dt; } else a.stuck = Math.max(0, a.stuck - dt * 0.5);
      // boxed in: round the other way
      if (a.stuck > 0.5) { a.stuck = 0; a.lookAt_ = 0.8; a.avoid = (Math.random() < 0.5 ? 1 : -1) * rand(1.2, 2.4); }
    }
  }

  // ---------------------------------------------------------------- the pose, and the feet
  /** The frames of the clip it is in and the one it is leaving, and where each hoof is in that pose. */
  hoof(a, name, out) {
    const M = this.model, map = this.poses[a.kind], A = a.fA, B = a.fB;
    M.place(map, A.x, name, out); M.place(map, A.y, name, this.b); out.lerp(this.b, A.z);
    if (a.fade < 1) { M.place(map, B.x, name, this.a); M.place(map, B.y, name, this.b); this.a.lerp(this.b, B.z); out.lerp(this.a, 1 - a.fade); }
    return out.multiplyScalar(a.size);
  }

  /** Lies the body to the land under it. */
  lean(a, k) {
    const s = Math.sin(a.yaw), c = Math.cos(a.yaw), f = 0.73 * a.long, w = 0.3 * a.wide, G = this.ground;
    const front = G(a.x + s * f, a.z + c * f), back = G(a.x - s * f, a.z - c * f), left = G(a.x + c * w, a.z - s * w), right = G(a.x - c * w, a.z + s * w);
    const down = FOLDED[a.clip] === 1;
    a.pitch += (Math.atan2(front - back, f * 2) - a.pitch) * k;
    a.roll += (Math.atan2(left - right, w * 2) * (down ? 1 : 0.4) - a.roll) * k;
    const y = down ? (front + back + left + right) / 4 : (front + back) / 2;
    a.y = k >= 1 ? y : a.y + (y - a.y) * k;
  }

  /** Holds every hoof that is on the ground where it came down, and finds it the ground. */
  feet(a, dt) {
    const C = a.K.clips[a.clip], gait = GAITS[a.clip] === 1, folded = FOLDED[a.clip] === 1 || (a.fade < 1 && FOLDED[a.was] === 1);
    const s = Math.sin(a.yaw), c = Math.cos(a.yaw), sp = Math.sin(a.pitch), cp = Math.cos(a.pitch), sr = Math.sin(a.roll + a.sway), cr = Math.cos(a.roll + a.sway);
    const turnClip = a.clip === 'turnL' || a.clip === 'turnR', wander = turnClip ? 0 : a.turning;
    const stanceTime = gait && a.du > 0 ? Math.min(0.9, C.duty * dt / a.du) : 0.5;
    let stepping = a.hooves.some((h) => h.step >= 0);
    for (let leg = 0; leg < 4; leg++) {
      const h = a.hooves[leg], p = this.hoof(a, h.name, this.p), low = p.y - h.rest;
      const high = a.kick >= 0 && !(leg & 1) ? Math.sin(Math.PI * a.kick) : 0; // both hind feet out behind
      const down = !folded && !high && h.step < 0 && low < (a.fade < 1 ? 0.015 : 0.028) * a.size && (!gait || frac(a.u - C.at[PHASE[leg]]) < C.duty);
      if (h.step >= 0) { // a small step to set a foot right
        h.step += dt / 0.32;
        const k = Math.min(1, h.step), e = k * k * (3 - 2 * k);
        h.ox = h.sx * (1 - e); h.oz = h.sz * (1 - e); h.up = Math.sin(Math.PI * k) * 0.09 * a.size;
        if (k >= 1) { h.step = -1; h.up = 0; stepping = false; }
      } else if (down) {
        if (!h.locked) {
          const x = (p.x + h.ox) * cr - (p.y + h.oy) * sr, y = (p.x + h.ox) * sr + (p.y + h.oy) * cr, z = (p.z + h.oz) * cp - y * sp;
          h.x = a.x + x * c + z * s; h.z = a.z - x * s + z * c; h.locked = true;
        } else {
          // the shift that puts it back where it stood, through the body's lean and heading
          const wx = h.x - a.x, wz = h.z - a.z, x = wx * c - wz * s, z = wx * s + wz * c, y = p.y + h.oy, lx = (x + y * sr) / cr;
          h.ox = lx - p.x; h.oz = (z + (lx * sr + y * cr) * sp) / cp - p.z;
          const off = Math.hypot(h.ox, h.oz);
          if (off > 0.34 * a.size) { h.locked = false; h.step = 0; h.sx = h.ox; h.sz = h.oz; }
          else if (!gait && !stepping && off > 0.12 * a.size) { h.locked = false; h.step = 0; h.sx = h.ox; h.sz = h.oz; stepping = true; }
        }
      } else {
        h.locked = false;
        if (!gait && !folded && !high && Math.hypot(h.ox, h.oz) > 0.06 * a.size) { h.step = 0; h.sx = h.ox; h.sz = h.oz; } // standing, a foot out of place is picked up, not dragged in
        // in the air it reaches to where the turn will want it
        const k = Math.min(1, dt * 11), tx = clamp(wander * p.z * stanceTime / 2, -0.17, 0.17), tz = clamp(-wander * p.x * stanceTime / 2, -0.1, 0.1);
        h.ox += ((folded ? 0 : tx) - h.ox) * k; h.oz += ((folded ? 0 : tz) - h.oz) * k;
      }
      // the ground under this foot against the ground the body stands on
      const x = p.x + h.ox, z = p.z + h.oz, want = folded ? 0 : this.ground(a.x + x * c + z * s, a.z - x * s + z * c) - (a.y + z * sp + x * sr);
      h.oy = clamp(want, -0.45, 0.45) + h.up + high * 0.55 * a.size;
      h.kz = -high * 0.45 * a.size;
    }
  }

  // ---------------------------------------------------------------- one frame
  update(dt, stride) {
    const p = stride.place;
    this.rider.x = p.x; this.rider.z = p.z;
    if (!this.model) return;
    if (this.warm) { if (!--this.warm) for (const k of KINDS) for (const d of this.draws[k]) d.mesh.visible = false; return; }
    if (!(dt > 0)) return;
    const t0 = performance.now();
    dt = Math.min(dt, 0.05);
    this.clock += dt;
    const C = this.center;
    if (!this.placed) { if (this.clock > this.seekAt) { this.seekAt = this.clock + 0.2; this.seek(stride); } return; }
    const far = Math.hypot(C.x - p.x, C.z - p.z);
    if (far > 650) { // left far behind: new pasture, out of sight
      if (this.clock > this.seekAt) { this.seekAt = this.clock + 0.3; this.seek(stride); }
      if (Math.hypot(C.x - p.x, C.z - p.z) > 650) return this.hide();
    }
    if (this.clock > this.pondAt) { this.pondAt = this.clock + 6; this.pond = land.pondsNear(C.x + origin.x, C.z + origin.z, 90)[0] ?? null; }
    if (far < 260) {
      this.look(dt, stride);
      this.obstacles();
      for (const a of this.animals) { const o = a.prev; o.x = a.x; o.z = a.z; o.yaw = a.yaw; }
      for (const a of this.animals) { this.mind(a, dt); this.move(a, dt); }
      this.solve(dt, stride);
    } else for (const a of this.animals) { a.speed = a.turning = 0; if (GAITS[a.clip]) this.play(a, 'graze'); if (a.state !== 'lie') this.begin(a, 'graze', rand(5, 20)); this.move(a, dt); this.lay(a); }
    let x = 0, z = 0, v = 0, n = 0;
    for (const a of this.animals) {
      this.small(a, dt);
      this.model.frame(a.kind, a.clip, a.u, a.fA);
      this.model.frame(a.kind, a.was, a.wasU, a.fB);
      this.lean(a, Math.min(1, 6 * dt));
      this.feet(a, dt);
      if (a.mother === null) { x += a.x; z += a.z; n++; }
      v += a.speed;
    }
    // the middle of most of them: a straggler does not drag it off
    x /= n; z /= n;
    let mx = 0, mz = 0, m = 0;
    for (const a of this.animals) if (a.mother === null && Math.hypot(a.x - x, a.z - z) < 22) { mx += a.x; mz += a.z; m++; }
    C.x = m ? mx / m : x; C.z = m ? mz / m : z;
    this.out.speed = v / this.animals.length;
    this.sounds(dt, far);
    this.write();
    this.stats.ms = performance.now() - t0;
  }

  /** Tail, ears, breath, the head's turning and a kick: the small things on top of the clips. */
  small(a, dt) {
    a.look += (a.lookTo - a.look) * Math.min(1, 2.5 * dt);
    if (a.kick >= 0 && (a.kick += dt / 0.45) > 1) a.kick = -1;
    a.ran = a.speed > 2.4 ? Math.min(40, a.ran + dt) : Math.max(0, a.ran - dt * 0.6);
    a.puff += ((a.ran > 8 ? Math.min(1, (a.ran - 8) / 12) : 0) - a.puff) * Math.min(1, dt * 0.7);
    if ((a.flickIn -= dt) < 0) { a.flickIn = rand(1.5, 7); a.flick = 0; }
    a.flick += dt * 3.2;
    if ((a.swishIn -= dt) < 0) { a.swishIn = rand(3, 14); a.swish = 0; }
    a.swish += dt;
    a.sway = a.state === 'scratch' && a.part === 2 ? a.rub : 0;
    if (a.kind === 'calf' && a.dam) {
      const d = Math.hypot(a.dam.x - a.x, a.dam.z - a.z);
      a.lost = d > 12;
    }
  }

  sounds(dt, far) {
    const A = this.animals;
    let run = 0;
    for (const a of A) {
      if (a.speed > 3) run++;
      if (a.lost && (a.bawl -= dt) < 0) { a.bawl = rand(2.5, 6); this.onCall?.(a, 'bawl'); if (Math.random() < 0.7) { this.answer.who = a.dam; this.answer.t = rand(0.8, 2); } }
    }
    if (this.answer.t >= 0 && (this.answer.t -= dt) < 0) this.onCall?.(this.answer.who, 'moo');
    const pushed = A.some((a) => a.state === 'go');
    if ((this.quiet -= dt * (pushed ? 4 : 1)) < 0) {
      this.quiet = rand(14, 45);
      const a = A[(Math.random() * A.length) | 0];
      if (far < 320 && !FOLDED[a.clip]) this.onCall?.(a, a.kind === 'bull' ? 'bellow' : a.kind === 'calf' ? 'bawl' : 'moo');
    }
    if (run > 1 && this.clock > this.hoofAt) { this.hoofAt = this.clock + 1 / 6; this.onHooves?.(far, this.out.speed + 2, this.center); }
  }

  hide() { for (const k of KINDS) for (const d of this.draws[k]) d.mesh.visible = false; }

  /** Puts everybody into the draw for its build and distance. */
  write() {
    const eye = this.camera.position, [close, mid] = LOD[this.quality] ?? LOD.medium;
    for (const k of KINDS) for (const d of this.draws[k]) d.n = 0;
    for (const a of this.animals) {
      const dx = a.x - eye.x, dz = a.z - eye.z, dist = Math.hypot(dx, dz);
      if (dist > 700) continue; // those behind the eye stay in: held for a photo she can swing right round to them
      // a little slack, or one at the edge would flicker between two
      a.lod = dist < close * (a.lod === 0 ? 1.1 : 1) ? 0 : dist < mid * (a.lod <= 1 ? 1.1 : 1) ? 1 : 2;
      const d = this.draws[a.kind][a.lod], D = d.data, o = d.n++ * STEP, A = a.fA, B = a.fB, h = a.hooves;
      D[o] = A.x; D[o + 1] = A.y; D[o + 2] = A.z; D[o + 3] = 1 - a.fade;
      D[o + 4] = B.x; D[o + 5] = B.y; D[o + 6] = B.z; D[o + 7] = a.puff * 0.045 * (0.5 + 0.5 * Math.sin(this.clock * 9 + a.i));
      D[o + 8] = a.x; D[o + 9] = a.y; D[o + 10] = a.z; D[o + 11] = a.yaw;
      D[o + 12] = a.pitch; D[o + 13] = a.roll + a.sway; D[o + 14] = a.size; D[o + 15] = a.shade;
      for (let i = 0; i < 4; i++) { const q = o + 16 + i * 4; D[q] = h[i].ox; D[q + 1] = h[i].oy; D[q + 2] = h[i].oz + h[i].kz; }
      D[o + 19] = a.look;
      D[o + 27] = a.swish < 1.6 && !FOLDED[a.clip] ? Math.sin(a.swish * 9) * Math.sin(a.swish / 1.6 * Math.PI) * 0.16 * a.size : 0;
      D[o + 31] = a.flick < 1 ? Math.sin(a.flick * Math.PI * 2) * 0.035 : 0;
    }
    let draws = 0, tris = 0;
    for (const k of KINDS) for (const d of this.draws[k]) {
      d.mesh.visible = d.n > 0; d.mesh.geometry.instanceCount = d.n;
      if (d.n) { d.each.needsUpdate = true; draws++; tris += d.n * d.triangles; }
    }
    this.stats.draws = draws; this.stats.triangles = tris;
  }
}
