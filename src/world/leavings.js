/**
 * What is left lying on the ground: Sparky's droppings, the dogs' small ones, the drops a dog sends at a post and the
 * dark wet places they make. All of it is one instanced mesh, one draw call, and nothing moves once it lies still.
 */
import * as THREE from 'three/webgpu';
import { atan, attribute, positionGeometry, sin, smoothstep } from 'three/tsl';
import { onShift } from './space.js';

const G = 9.81, BALLS = 40, PIECES = 12, WETS = 14, DROPS = 40;
const rand = (a, b) => a + Math.random() * (b - a);
const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), A = V(), B = V();

/** A lump: round enough to roll, rough enough to read as chewed grass; shaded smooth, or it reads as a cut stone. */
function lump() {
  const g = new THREE.IcosahedronGeometry(1, 2), P = g.getAttribute('position'), grain = new Float32Array(P.count);
  const hash = (x, y, z) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); };
  for (let i = 0; i < P.count; i++) {
    A.fromBufferAttribute(P, i);
    const h = hash(+A.x.toFixed(3), +A.y.toFixed(3), +A.z.toFixed(3)); // the same for the corners that are one point
    g.attributes.normal.setXYZ(i, A.x, A.y, A.z); A.multiplyScalar(0.90 + 0.18 * h); P.setXYZ(i, A.x, A.y, A.z); grain[i] = 0.55 + 0.9 * hash(A.z, A.x, A.y);
  }
  g.setAttribute('grain', new THREE.BufferAttribute(grain, 1));
  return g;
}

export class Leavings {
  /** ground(x, z): scene meters. press(...): the grass lies down under what lands in it. */
  constructor({ scene, ground, press }) {
    this.ground = ground; this.press = press;
    const n = BALLS + PIECES + WETS + DROPS, g = lump();
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('tint', this.tint);
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, metalness: 0 }), tint = attribute('tint', 'vec4');
    const at = positionGeometry.xz, round = atan(at.y, at.x), ragged = at.length().mul(sin(round.mul(3)).mul(0.2).add(sin(round.mul(7).add(1)).mul(0.13)).add(1.15)); // a soaked place has no rim
    m.colorNode = tint.xyz.mul(attribute('grain', 'float')); m.opacityNode = tint.w.lessThan(0.99).select(tint.w.mul(smoothstep(0.35, 1.15, ragged).oneMinus()), tint.w); m.transparent = true; m.depthWrite = true; // a wet patch thins as it dries, smoothly: speckling read as holes in the wood
    this.mesh = new THREE.InstancedMesh(g, m, n); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.visible = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    M.makeScale(0, 0, 0);
    this.all = Array.from({ length: n }, (_, i) => { this.mesh.setMatrixAt(i, M); return { i, on: false, still: true, kind: '', at: V(), v: V(), turn: new THREE.Quaternion(), size: V(), age: 0, fade: 0, color: new THREE.Color(), a: 1, hit: null }; });
    let from = 0; const take = (k) => this.all.slice(from, (from += k));
    this.balls = take(BALLS); this.pieces = take(PIECES); this.wets = take(WETS); this.drops = take(DROPS);
    this.next = { balls: 0, pieces: 0, wets: 0, drops: 0 };
    scene.add(this.mesh);
    onShift((dx, dz) => { for (const p of this.all) if (p.on) { p.at.x += dx; p.at.z += dz; this.draw(p); } });
  }

  /** The next place in a ring: when it is full the oldest goes. */
  claim(kind) {
    const list = this[kind], p = list[this.next[kind]];
    this.next[kind] = (this.next[kind] + 1) % list.length;
    p.on = true; p.still = false; p.kind = kind; p.age = 0; p.fade = 0; p.a = 1; p.hit = null; this.mesh.visible = true;
    return p;
  }

  /** One ball of Sparky's, falling from `at` with the way he is going. */
  ball(at, vx = 0, vz = 0) {
    const p = this.claim('balls'), r = rand(0.021, 0.027);
    p.at.copy(at); p.v.set(vx + rand(-0.12, 0.12), rand(-0.2, 0), vz + rand(-0.12, 0.12));
    p.size.set(r * rand(0.95, 1.15), r * rand(0.85, 1), r); p.turn.setFromUnitVectors(UP, A.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize());
    p.color.setRGB(rand(0.060, 0.085), rand(0.058, 0.072), 0.016);
    for (let i = 1; i <= 6; i++) { const old = this.balls[(this.next.balls + i - 1) % BALLS]; if (old.on && !old.fade && this.balls.filter((q) => q.on).length > BALLS - 6) old.fade = 6 + i; } // the oldest thin away before their places are needed
  }

  /** One of a dog's, as thick as `r`. */
  piece(at, r, yaw) {
    const p = this.claim('pieces');
    p.at.copy(at); p.v.set(rand(-0.05, 0.05), -0.1, rand(-0.05, 0.05));
    p.size.set(r, r, r * rand(1.8, 2.8)); p.turn.setFromAxisAngle(UP, yaw + rand(-0.8, 0.8));
    p.color.setRGB(rand(0.040, 0.055), rand(0.022, 0.030), 0.010);
  }

  /** A drop on its way. hit: what it is aimed at, { x, z, r } in the scene, and the patch it darkens there. */
  drop(at, v, hit) {
    const p = this.claim('drops');
    p.at.copy(at); p.v.copy(v); p.size.set(0.0028, 0.0028, 0.018); p.color.setRGB(0.50, 0.38, 0.08); // long and thin: a broken stream, not beads p.hit = hit;
    return p;
  }

  /** A dark patch: flat on the ground, or upright on what faces (nx, nz). Grows as it is fed. */
  wet(x, y, z, nx = 0, nz = 0, wide = 0.09) {
    const p = this.claim('wets'), up = !(nx || nz); p.wide = wide; // as wide as what it is on will hold
    p.at.set(x, y, z); // upright: its thickness out from the thing, its length down it
    if (up) p.turn.identity(); else { B.set(nx, 0, nz).normalize(); A.crossVectors(B, UP); p.turn.setFromRotationMatrix(M.makeBasis(A, B, UP)); }
    p.size.set(Math.min(wide, 0.025), up ? 0.004 : 0.006, 0.025); p.color.setRGB(0.022, 0.016, 0.007); p.a = 0.85; p.still = false;
    return p;
  }
  feed(p, dt) { p.size.x = Math.min(p.wide, p.size.x + dt * 0.024); p.size.z = Math.min(0.16, p.size.z + dt * 0.05); p.age = 0; p.a = 0.85; this.draw(p); } // the wet runs on down

  /** The freshest ball lying about near (x, z), for a nose. */
  near(x, z, r) { return this.balls.find((p) => p.on && p.still && Math.hypot(p.at.x - x, p.at.z - z) < r)?.at; }

  draw(p) {
    if (p.kind === 'drops' && p.on) p.turn.setFromUnitVectors(B.set(0, 0, 1), A.copy(p.v).normalize());
    M.compose(p.at, p.turn, p.on ? p.size : A.set(0, 0, 0));
    this.mesh.setMatrixAt(p.i, M); this.tint.setXYZW(p.i, p.color.r, p.color.g, p.color.b, p.a);
    this.mesh.instanceMatrix.needsUpdate = this.tint.needsUpdate = true;
  }
  gone(p) { p.on = false; p.still = true; this.draw(p); }

  update(dt) {
    for (const p of this.all) {
      if (!p.on) continue;
      if (p.kind === 'wets') { // it dries over a few minutes
        p.age += dt; const a = 0.85 * Math.min(1, Math.max(0, (200 - p.age) / 140));
        if (a <= 0) this.gone(p); else if (Math.abs(a - p.a) > 0.02) { p.a = a; this.draw(p); }
        continue;
      }
      if (p.fade) { p.a -= dt / p.fade; if (p.a <= 0) this.gone(p); else this.draw(p); if (p.still) continue; }
      if (p.still || !p.on) continue;
      p.v.y -= G * dt; p.at.addScaledVector(p.v, dt); p.age += dt;
      const floor = this.ground(p.at.x, p.at.z);
      if (p.kind === 'drops') {
        const h = p.hit, struck = h && Math.hypot(p.at.x - h.x, p.at.z - h.z) < h.r;
        if (struck || p.at.y < floor + 0.004 || p.age > 1.5) { this.gone(p); continue; }
      } else {
        const low = floor + p.size.y * 0.85;
        if (p.at.y < low) {
          p.at.y = low;
          if (p.v.y < -0.5) { // a small bounce, and away to one side
            if (p.kind === 'balls') { p.v.y *= -0.24; p.v.x = p.v.x * 0.6 + rand(-0.22, 0.22); p.v.z = p.v.z * 0.6 + rand(-0.22, 0.22); this.press?.(p.at.x, p.at.z, 0.07, 0.7, 1, 0); } else p.v.set(0, 0, 0);
          } else p.v.y = 0;
          const slow = Math.exp(-dt * 6); p.v.x *= slow; p.v.z *= slow;
          for (const q of p.kind === 'balls' ? this.balls : this.pieces) { // they lie against each other, not in each other
            if (q === p || !q.on || !q.still) continue;
            const dx = p.at.x - q.at.x, dz = p.at.z - q.at.z, d = Math.hypot(dx, dz), room = (p.size.x + q.size.x) * 0.92;
            if (d < room && d > 1e-4) { p.at.x += dx / d * (room - d); p.at.z += dz / d * (room - d); }
          }
          if (Math.hypot(p.v.x, p.v.z) < 0.03 && !p.v.y) p.still = true;
        }
        const roll = Math.hypot(p.v.x, p.v.z);
        if (p.kind === 'balls' && roll > 0.01) p.turn.premultiply(Q.setFromAxisAngle(A.set(p.v.z / roll, 0, -p.v.x / roll), roll * dt / p.size.y));
      }
      this.draw(p);
    }
  }
}
