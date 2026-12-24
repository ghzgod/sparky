/**
 * Where a fat cat can be up off the ground, and how she gets there. Flat rectangles in world meters, the jumps between them
 * (and from the ground) with their arcs tried against the barn as built, and the ways over the ground between jumps.
 * Only floor(), edge(), keep() and path() are meant for every frame; they make nothing new.
 */
import { height } from './height.js';
import { origin } from './space.js';

const G = 9.81;
const STEP_UP = 0.06; // a surface this far above her feet is still the one she stands on
const RISE = 1.15, FALL = 1.5, FAR_UP = 1.3, FAR = 1.6; // what a fat cat manages from a standstill
// her body for bumping into things, as balls: ahead of her middle, above her feet, radius. 24 cm wide, 46 long, 34 high
const BALLS = [[-0.11, 0.16, 0.12], [0, 0.16, 0.12], [0.11, 0.16, 0.12], [0.15, 0.26, 0.075]];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const groundAt = (x, z) => height(x + origin.x, z + origin.z); // scene place

// ---------------------------------------------------------------- the barn's wood and iron, sorted into small cubes
const X0 = -13, Z0 = -21.5, Y0 = -0.5, CUBE = 0.4, NX = 65, NY = 16, NZ = 100;
const cubeI = (x) => Math.floor((x - X0) / CUBE), cubeJ = (y) => Math.floor((y - Y0) / CUBE), cubeK = (z) => Math.floor((z - Z0) / CUBE);
function sortSolids(meshes) {
  const tri = [], cubes = new Map();
  for (const m of meshes) {
    const p = m.geometry.attributes.position.array, index = m.geometry.index.array;
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
      const i0 = cubeI(Math.min(p[a], p[b], p[c])), i1 = cubeI(Math.max(p[a], p[b], p[c]));
      const j0 = cubeJ(Math.min(p[a + 1], p[b + 1], p[c + 1])), j1 = cubeJ(Math.max(p[a + 1], p[b + 1], p[c + 1]));
      const k0 = cubeK(Math.min(p[a + 2], p[b + 2], p[c + 2])), k1 = cubeK(Math.max(p[a + 2], p[b + 2], p[c + 2]));
      if (i1 < 0 || i0 >= NX || j1 < 0 || j0 >= NY || k1 < 0 || k0 >= NZ) continue;
      const n = tri.length / 9;
      tri.push(p[a], p[a + 1], p[a + 2], p[b], p[b + 1], p[b + 2], p[c], p[c + 1], p[c + 2]);
      for (let i = Math.max(0, i0); i <= Math.min(NX - 1, i1); i++) for (let j = Math.max(0, j0); j <= Math.min(NY - 1, j1); j++) for (let k = Math.max(0, k0); k <= Math.min(NZ - 1, k1); k++) {
        const key = (i * NY + j) * NZ + k;
        let list = cubes.get(key);
        if (!list) cubes.set(key, (list = []));
        list.push(n);
      }
    }
  }
  const box = new Float32Array((tri.length / 9) * 6);
  for (let n = 0; n < tri.length / 9; n++) for (let a = 0; a < 3; a++) { const o = n * 9 + a; box[n * 6 + a] = Math.min(tri[o], tri[o + 3], tri[o + 6]); box[n * 6 + 3 + a] = Math.max(tri[o], tri[o + 3], tri[o + 6]); }
  return { tri: Float32Array.from(tri), box, cubes };
}

/** Squared distance from a point to triangle n of t. */
function far2(t, n, px, py, pz) {
  const o = n * 9, ax = t[o], ay = t[o + 1], az = t[o + 2];
  const abx = t[o + 3] - ax, aby = t[o + 4] - ay, abz = t[o + 5] - az, acx = t[o + 6] - ax, acy = t[o + 7] - ay, acz = t[o + 8] - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let v = 0, w = 0;
  if (d1 > 0 || d2 > 0) {
    const bpx = apx - abx, bpy = apy - aby, bpz = apz - abz, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = apx - acx, cpy = apy - acy, cpz = apz - acz, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) v = 1;
    else if (d6 >= 0 && d5 <= d6) w = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + (d5 - d6)); v = 1 - w; }
    else { const s = 1 / (va + vb + vc); v = vb * s; w = vc * s; }
  }
  const x = apx - abx * v - acx * w, y = apy - aby * v - acy * w, z = apz - abz * v - acz * w;
  return x * x + y * y + z * z;
}

export function makePerches({ barn }) {
  const { tri, box, cubes } = sortSolids(barn.solids);
  const list = [];
  const add = (o) => { const p = { turn: 0, top: null, tol: 0, gone: null, reach: false, ...o, id: list.length }; p.cos = Math.cos(p.turn); p.sin = Math.sin(p.turn); p.high = p.y - height(p.x, p.z); list.push(p); return p; };
  const rect = (kind, x0, x1, z0, z1, y, more) => add({ kind, x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, y, ...more });

  /** The top of the wood under (x, z), looking down from yTop. */
  const under = (x, z, yTop) => {
    let best = -Infinity;
    const i = cubeI(x), k = cubeK(z);
    for (let j = Math.min(NY - 1, cubeJ(yTop)); j >= 0 && best === -Infinity; j--) for (const n of cubes.get((i * NY + j) * NZ + k) ?? []) {
      const o = n * 9, ax = tri[o], az = tri[o + 2], e1x = tri[o + 3] - ax, e1z = tri[o + 5] - az, e2x = tri[o + 6] - ax, e2z = tri[o + 8] - az, d = e1x * e2z - e2x * e1z;
      if (Math.abs(d) < 1e-10) continue;
      const u = ((x - ax) * e2z - e2x * (z - az)) / d, v = (e1x * (z - az) - (x - ax) * e1z) / d;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      const y = tri[o + 1] + u * (tri[o + 4] - tri[o + 1]) + v * (tri[o + 7] - tri[o + 1]);
      if (y <= yTop && y > best) best = y;
    }
    return best;
  };

  // ---------------- bales: what of each top is not under another one
  const L = 0.5, W = 0.24;
  const baleTop = (b) => (p, x, z) => { // the lumpy top, between its own points
    const dx = x - b.x, dz = z - b.z, c = Math.cos(b.turn), s = Math.sin(b.turn);
    const u = clamp(((dx * c - dz * s) / L + 1) / 2, 0, 0.9999) * b.nu, v = clamp(((dx * s + dz * c) / W + 1) / 2, 0, 0.9999) * b.nw;
    const i = Math.floor(u), j = Math.floor(v), a = u - i, e = v - j, o = j * (b.nu + 1) + i, h = b.lift;
    return (h[o] * (1 - a) + h[o + 1] * a) * (1 - e) + (h[o + b.nu + 1] * (1 - a) + h[o + b.nu + 2] * a) * e;
  };
  for (const b of barn.bales) {
    const c = Math.cos(b.turn), s = Math.sin(b.turn), top = baleTop(b);
    let free = [[-L, L, -W, W]]; // x0, x1, z0, z1 in the bale's own frame
    for (const o of barn.bales) {
      if (Math.abs(o.y - b.y - 0.37) > 0.06) continue;
      const dx = o.x - b.x, dz = o.z - b.z, x = dx * c - dz * s, z = dx * s + dz * c, q = o.turn - b.turn;
      const hx = Math.abs(Math.cos(q)) * L + Math.abs(Math.sin(q)) * W, hz = Math.abs(Math.sin(q)) * L + Math.abs(Math.cos(q)) * W;
      free = free.flatMap(([x0, x1, z0, z1]) => {
        if (x - hx >= x1 || x + hx <= x0 || z - hz >= z1 || z + hz <= z0) return [[x0, x1, z0, z1]];
        const a = Math.max(x0, x - hx), e = Math.min(x1, x + hx);
        return [[x0, x - hx, z0, z1], [x + hx, x1, z0, z1], [a, e, z0, z - hz], [a, e, z + hz, z1]].filter((r) => r[1] - r[0] > 0.01 && r[3] - r[2] > 0.01);
      });
    }
    for (const [x0, x1, z0, z1] of free) {
      const hx = (x1 - x0) / 2, hz = (z1 - z0) / 2, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      if (Math.min(hx, hz) < 0.07 || Math.max(hx, hz) < 0.1) continue;
      const x = b.x + mx * c + mz * s, z = b.z - mx * s + mz * c;
      add({ kind: b.y > 3 ? 'loftbale' : 'bale', x, z, hx, hz, turn: b.turn, y: top(null, x, z), top, tol: 0.025 });
    }
  }

  // ---------------- flat wood the barn told us about
  for (const l of barn.ledges) rect(l.kind, l.x0, l.x1, l.z0, l.z1, l.y);
  // the edge of the loft, between the posts, and the tie beams out to where the struts leave them room
  for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) rect('loft', Math.min(sx * 1.9, sx * 2.08), Math.max(sx * 1.9, sx * 2.08), -4 * k - 3.86, -4 * k - 0.26, 3.24);
  for (let k = 0; k <= 5; k++) {
    const z = k === 0 ? -0.14 : k === 5 ? -19.86 : -4 * k;
    for (const sx of [-1, 1]) rect('beam', Math.min(sx * 0.6, sx * 4.4), Math.max(sx * 0.6, sx * 4.4), z - 0.08, z + 0.08, 4.42);
  }
  // the yard: barrel, the top of the hitching rail and the rim of the trough (both measured), and fence posts close by
  rect('barrel', 7.26, 7.64, 0.36, 0.74, 0.87);
  const along = (kind, ax, az, bx, bz, half, pieces, yTop) => {
    for (let k = 0; k < pieces; k++) {
      const x = ax + (bx - ax) * (k + 0.5) / pieces, z = az + (bz - az) * (k + 0.5) / pieces, long = Math.hypot(bx - ax, bz - az) / pieces / 2;
      let y = 0, n = 0;
      for (let i = -2; i <= 2; i++) { const t = i / 2.5 * long, h = under(x + (ax === bx ? 0 : t), z + (ax === bx ? t : 0), yTop); if (h > 0) { y += h; n++; } }
      if (n) rect(kind, x - (ax === bx ? half : long), x + (ax === bx ? half : long), z - (ax === bx ? long : half), z + (ax === bx ? long : half), y / n, { tol: 0.005 });
    }
  };
  along('hitch', 8.1, 2.0, 8.1, 6.8, 0.045, 8, 1.4);
  for (const sx of [-1, 1]) along('rim', -8.4 + sx * 0.537, 3.8, -8.4 + sx * 0.537, 4.6, 0.018, 1, 0.75);
  for (const sz of [-1, 1]) along('rim', -8.55, 4.2 + sz * 1.138, -8.25, 4.2 + sz * 1.138, 0.018, 1, 0.75);
  for (const post of barn.fence.posts) if (Math.abs(post.x) < 11 && post.z > -8 && post.z < 8) rect('post', post.top.x - 0.055, post.top.x + 0.055, post.top.z - 0.055, post.top.z + 0.055, post.top.y, { gone: () => !post.whole });

  // ---------------- looking things up: which rectangles lie over each half meter square
  const HALF = 0.5, MX = 52, MZ = 80, squares = Array.from({ length: MX * MZ }, () => []);
  for (const p of list) {
    const ex = Math.abs(p.cos) * p.hx + Math.abs(p.sin) * p.hz + p.tol, ez = Math.abs(p.sin) * p.hx + Math.abs(p.cos) * p.hz + p.tol;
    for (let i = Math.floor((p.x - ex - X0) / HALF); i <= Math.floor((p.x + ex - X0) / HALF); i++) for (let k = Math.floor((p.z - ez - Z0) / HALF); k <= Math.floor((p.z + ez - Z0) / HALF); k++) if (i >= 0 && i < MX && k >= 0 && k < MZ) squares[i * MZ + k].push(p);
  }
  /** How far inside its nearest edge a world place is, meters; below 0 it is off. */
  const margin = (p, wx, wz) => { const dx = wx - p.x, dz = wz - p.z; return Math.min(p.hx - Math.abs(dx * p.cos - dz * p.sin), p.hz - Math.abs(dx * p.sin + dz * p.cos)); };
  const surface = (p, wx, wz) => (p.top ? p.top(p, wx, wz) : p.y);
  let found = null;
  const look = (wx, wz, y) => {
    let best = -Infinity;
    found = null;
    const i = Math.floor((wx - X0) / HALF), k = Math.floor((wz - Z0) / HALF);
    if (i < 0 || i >= MX || k < 0 || k >= MZ) return best;
    const here = squares[i * MZ + k];
    for (let n = 0; n < here.length; n++) {
      const p = here[n];
      if (p.y - 0.05 > y + STEP_UP || p.y + 0.05 <= best || margin(p, wx, wz) < -p.tol || p.gone?.()) continue;
      const h = surface(p, wx, wz);
      if (h <= y + STEP_UP && h > best) { best = h; found = p; }
    }
    return best;
  };

  // ---------------- room, and the way over the ground
  const hit = (x, y, z, r) => {
    const i0 = cubeI(x - r), i1 = cubeI(x + r), j0 = cubeJ(y - r), j1 = cubeJ(y + r), k0 = cubeK(z - r), k1 = cubeK(z + r);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) {
      const c = cubes.get((i * NY + j) * NZ + k);
      if (c) for (let n = 0; n < c.length; n++) {
        const o = c[n] * 6;
        if (box[o] < x + r && box[o + 3] > x - r && box[o + 1] < y + r && box[o + 4] > y - r && box[o + 2] < z + r && box[o + 5] > z - r && far2(tri, c[n], x, y, z) < r * r) return true;
      }
    }
    for (const b of barn.bales) { // solid boxes, their rounded tops a little under the surface
      const dx = x - b.x, dz = z - b.z;
      if (Math.abs(dx) > 0.7 || Math.abs(dz) > 0.7 || Math.abs(y - b.y - 0.19) > 0.19 + r) continue;
      const c = Math.cos(b.turn), s = Math.sin(b.turn);
      if (Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - L + 0.02), Math.max(0, Math.abs(y - b.y - 0.18) - 0.18), Math.max(0, Math.abs(dx * s + dz * c) - W + 0.02)) < r) return true;
    }
    return false;
  };
  /** Would her body, feet at (x, y, z) heading yaw, be inside anything? */
  const blocked = (x, y, z, yaw) => {
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (let n = 0; n < BALLS.length; n++) { const [a, up, r] = BALLS[n]; if (hit(x + s * a, y + up, z + c * a, r)) return true; }
    return false;
  };

  // the ground, in 10 cm squares: taken where wood, iron or a bale stands lower than her back (rails she passes under)
  const C = 0.1, GX = 240, GZ = 385, GX0 = -12, GZ0 = -21, taken = new Uint8Array(GX * GZ), leaf = new Uint8Array(GX * GZ);
  const cell = (x, z) => { const i = Math.floor((x - GX0) / C), k = Math.floor((z - GZ0) / C); return i < 0 || i >= GX || k < 0 || k >= GZ ? -1 : i * GZ + k; };
  const fill = (into, x0, x1, z0, z1, test) => {
    for (let i = Math.max(0, Math.floor((x0 - GX0) / C)); i <= Math.min(GX - 1, Math.floor((x1 - GX0) / C)); i++) for (let k = Math.max(0, Math.floor((z0 - GZ0) / C)); k <= Math.min(GZ - 1, Math.floor((z1 - GZ0) / C)); k++) if (!test || test(GX0 + (i + 0.5) * C, GZ0 + (k + 0.5) * C)) into[i * GZ + k] = 1;
  };
  const WIDE = 0.15, doorZ = 0.02; // half her width and a bit, so a corner cut on the grid still misses
  function* ground() { // a long look, so it is taken a bit at a time with the rest of the work
  for (let n = 0; n < tri.length; n += 9) {
    if (n % 1800 === 0) yield;
    const lo = Math.min(tri[n + 1], tri[n + 4], tri[n + 7]), hi = Math.max(tri[n + 1], tri[n + 4], tri[n + 7]);
    if (lo > 0.33 || hi < 0.05) continue;
    const x0 = Math.min(tri[n], tri[n + 3], tri[n + 6]) - WIDE, x1 = Math.max(tri[n], tri[n + 3], tri[n + 6]) + WIDE, z0 = Math.min(tri[n + 2], tri[n + 5], tri[n + 8]) - WIDE, z1 = Math.max(tri[n + 2], tri[n + 5], tri[n + 8]) + WIDE;
    const door = z0 > doorZ - WIDE && z1 < 0.45 && Math.abs(tri[n]) < 2; // the two front doors move
    fill(door ? leaf : taken, x0, x1, z0, z1, (x, z) => {
      let inside = true, near = false, sign = 0;
      for (let e = 0; e < 3; e++) {
        const ax = tri[n + e * 3], az = tri[n + e * 3 + 2], bx = tri[n + ((e + 1) % 3) * 3], bz = tri[n + ((e + 1) % 3) * 3 + 2], dx = bx - ax, dz = bz - az;
        const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), side = Math.sign(dx * (z - az) - dz * (x - ax));
        if (Math.hypot(x - ax - dx * t, z - az - dz * t) < WIDE) near = true;
        if (!side || (sign && side !== sign)) inside = false;
        sign = side;
      }
      return near || inside;
    });
  }
  for (const b of barn.bales) if (b.y < 0.3) {
    const c = Math.cos(b.turn), s = Math.sin(b.turn);
    fill(taken, b.x - 0.7, b.x + 0.7, b.z - 0.7, b.z + 0.7, (x, z) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * c - dz * s) < L + WIDE && Math.abs(dx * s + dz * c) < W + WIDE; });
  }
  fill(taken, -9.07, -7.73, 2.93, 5.47); // inside the trough
  yield; parts.push(flood(false));
  yield; parts.push(flood(true));
  }
  const free = (i, open) => i >= 0 && !taken[i] && (open || !leaf[i]);
  const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  const flood = (open) => { // which parts of the ground join up, doors open or shut
    const part = new Int16Array(GX * GZ), todo = [];
    let n = 0;
    for (let s = 0; s < GX * GZ; s++) if (!part[s] && free(s, open)) {
      part[s] = ++n; todo.push(s);
      while (todo.length) {
        const a = todo.pop(), i = Math.floor(a / GZ), k = a % GZ;
        for (let d = 0; d < 4; d++) { const u = i + STEPS[d][0], v = k + STEPS[d][1], b = u * GZ + v; if (u >= 0 && u < GX && v >= 0 && v < GZ && !part[b] && free(b, open)) { part[b] = n; todo.push(b); } }
      }
    }
    return part;
  };
  const parts = []; // doors shut, doors open
  const AISLE = cell(0, -2), YARD = cell(0, 3);
  const state = () => ((barn.doors.open ?? 0) > 0.6 ? 1 : 0);
  /** Ground she can get to at all: joined to the aisle or the yard (not shut in a stall). */
  const walkable = (x, z) => { const i = cell(x, z); return free(i, 1) && (parts[1][i] === parts[1][AISLE] || parts[1][i] === parts[1][YARD]); };
  const near = (x, z, open) => { // the square it is in, or the nearest free one within 30 cm
    const i = cell(x, z);
    if (free(i, open)) return i;
    for (let r = 1; r <= 3; r++) for (let d = 0; d < 8; d++) { const j = cell(x + STEPS[d][0] * r * C, z + STEPS[d][1] * r * C); if (free(j, open)) return j; }
    return -1;
  };
  const joined = (ax, az, bx, bz, open) => { const a = near(ax, az, open), b = near(bx, bz, open); return a >= 0 && b >= 0 && parts[open][a] === parts[open][b]; };

  const clearLine = (ax, az, bx, bz, open) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (C / 10)); for (let s = 0; s <= n; s++) if (!free(cell(ax + (bx - ax) * s / (n || 1), az + (bz - az) * s / (n || 1)), open)) return false; return true; };
  const reckon = new Float32Array(GX * GZ), came = new Int32Array(GX * GZ), done = new Uint8Array(GX * GZ), heap = new Int32Array(GX * GZ * 4), keys = new Float32Array(GX * GZ * 4);
  /** Way points over the ground from one world place to another, as [[x, z], ...] ending at the goal; null if there is none. */
  const ways = (ax, az, bx, bz) => {
    const open = state();
    if (!joined(ax, az, bx, bz, open)) return null;
    if (clearLine(ax, az, bx, bz, open)) return [[bx, bz]];
    const start = near(ax, az, open), goal = near(bx, bz, open), gi = Math.floor(goal / GZ), gk = goal % GZ, cost = reckon.fill(Infinity), from = came;
    let n = 0; // a heap of squares, least hoped-for length first
    const push = (b, f) => { let i = n++; while (i) { const up = (i - 1) >> 1; if (keys[up] <= f) break; keys[i] = keys[up]; heap[i] = heap[up]; i = up; } keys[i] = f; heap[i] = b; };
    const pop = () => {
      const top = heap[0], b = heap[--n], f = keys[n];
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && keys[c + 1] < keys[c]) c++; if (keys[c] >= f) break; keys[i] = keys[c]; heap[i] = heap[c]; i = c; }
      keys[i] = f; heap[i] = b;
      return top;
    };
    done.fill(0); cost[start] = 0; push(start, 0);
    while (n) {
      const a = pop();
      if (a === goal) break;
      if (done[a]) continue;
      done[a] = 1;
      const i = Math.floor(a / GZ), k = a % GZ;
      for (let d = 0; d < 8; d++) {
        const du = STEPS[d][0], dv = STEPS[d][1], u = i + du, v = k + dv, b = u * GZ + v;
        if (u < 0 || u >= GX || v < 0 || v >= GZ || done[b] || cost[a] + STEPS[d][2] >= cost[b] || !free(b, open) || (du && dv && !(free(u * GZ + k, open) && free(i * GZ + v, open)))) continue;
        cost[b] = cost[a] + STEPS[d][2]; from[b] = a;
        const x = Math.abs(u - gi), z = Math.abs(v - gk);
        push(b, cost[b] + (x > z ? x + 0.414 * z : z + 0.414 * x) * 1.001); // the true length over open squares, so hardly any other is looked at
      }
    }
    const path = [[bx, bz]];
    for (let a = goal; a !== start; a = from[a]) path.push([GX0 + (Math.floor(a / GZ) + 0.5) * C, GZ0 + (a % GZ + 0.5) * C]);
    path.reverse();
    const out = []; // pulled tight
    for (let at = [ax, az], n = 0; n < path.length; ) {
      const sees = (m) => clearLine(at[0], at[1], path[m][0], path[m][1], open), end = path.length - 1;
      let far = n;
      if (sees(end)) far = end;
      else {
        let step = 1;
        while (far + step < end && sees(far + step)) { far += step; step *= 2; }
        for (step >>= 1; step; step >>= 1) if (far + step < end && sees(far + step)) far += step;
      }
      out.push((at = path[far])); n = far + 1;
    }
    return out;
  };

  // ---------------------------------------------------------------- jumps
  /** Where she is u of the way (0 to 1, in time) through a jump: out gets x, y, z (world), yaw and pitch (nose up +). */
  const path = (j, u, out = {}) => {
    const s = clamp(u, 0, 1), t = s * j.time, a = j.from, b = j.to, vy = G * (j.t1 - t), flat = Math.hypot(b.x - a.x, b.z - a.z) / j.time;
    out.x = a.x + (b.x - a.x) * s; out.z = a.z + (b.z - a.z) * s;
    out.y = j.apex - (G / 2) * (t - j.t1) * (t - j.t1);
    out.yaw = a.yaw; out.pitch = Math.atan2(vy, flat);
    return out;
  };
  const at = {};
  const OVER = [0.07, 0.16, 0.3]; // how high the arc goes over the higher end, lowest first
  function arc(from, to) {
    const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz), rise = to.y - from.y;
    if (d < 0.12 || d > (rise > 0.1 ? FAR_UP : FAR) || rise > RISE || rise < -FALL) return null;
    for (let o = 0; o < OVER.length; o++) {
      const apex = Math.max(from.y, to.y) + OVER[o], t1 = Math.sqrt(2 * (apex - from.y) / G), t2 = Math.sqrt(2 * (apex - to.y) / G), j = { from, to, apex, t1, time: t1 + t2 };
      const n = Math.ceil((d + 2 * (apex - from.y) + Math.abs(rise)) / 0.06);
      let ok = true;
      for (let s = 1; s < n && ok; s++) { path(j, s / n, at); ok = !blocked(at.x, at.y, at.z, from.yaw); }
      if (ok) return j;
    }
    return null;
  }

  // places on a surface where she might take off or land: along its length, a little in from the ends and edges
  const marks = (p) => {
    const long = p.hx >= p.hz, half = long ? p.hx : p.hz, side = long ? p.hz : p.hx;
    const into = Math.max(0, half - 0.08), n = Math.min(24, Math.round((2 * into) / 0.16)), out = [];
    const across = side > 0.16 ? [-(side - 0.12), 0, side - 0.12] : [0];
    for (let i = 0; i <= n; i++) for (const w of across) {
      const u = n ? -into + (2 * into * i) / n : 0, lx = long ? u : w, lz = long ? w : u;
      const x = p.x + lx * p.cos + lz * p.sin, z = p.z - lx * p.sin + lz * p.cos;
      out.push({ x, z, y: surface(p, x, z) });
    }
    return out;
  };
  const spotsOf = list.map(marks);
  const narrow = (p) => p && Math.min(p.hx, p.hz) < 0.12;
  const skew = (p, yaw) => { if (!narrow(p)) return 0; const axis = p.turn + (p.hx >= p.hz ? Math.PI / 2 : 0); return Math.abs(Math.sin(yaw - axis)) * 0.2; };

  /** The easiest jump from surface a to surface b (null: the ground), of those whose arc is clear. */
  function find(a, b) {
    if (a === b) return null;
    const tries = [];
    const offer = (f, t, onA, onB) => {
      const dx = t.x - f.x, dz = t.z - f.z, d = Math.hypot(dx, dz), rise = t.y - f.y;
      if (d < 0.12 || d > (rise > 0.1 ? FAR_UP : FAR) || rise > RISE || rise < -FALL) return;
      const yaw = Math.atan2(dx, dz);
      tries.push({ f, t, yaw, cost: d + Math.abs(rise) + Math.max(0, rise - 0.9) * 2 + skew(onA, yaw) + skew(onB, yaw) + (d < 0.3 ? 0.3 : 0) });
    };
    if (a && b) for (const f of spotsOf[a.id]) for (const t of spotsOf[b.id]) offer(f, t, a, b);
    else {
      const p = a ?? b, rise = p.y - height(p.x, p.z);
      if (a ? rise > FALL + 0.05 : rise > RISE + 0.05) return null;
      for (const m of spotsOf[p.id]) for (let k = 0; k < 16; k++) for (const r of [0.3, 0.45, 0.65, 0.9, 1.2]) {
        const x = m.x + Math.sin((k * Math.PI) / 8) * r, z = m.z + Math.cos((k * Math.PI) / 8) * r;
        if (!walkable(x, z) || look(x, z, 0.5) > -Infinity) continue;
        const g = { x, z, y: height(x, z) };
        if (a) offer(m, g, a, null); else offer(g, m, null, b);
      }
    }
    tries.sort((u, v) => u.cost - v.cost);
    for (let i = 0, tried = 0; i < tries.length && tried < 60; i++) {
      const { f, t, yaw, cost } = tries[i];
      const from = { x: f.x, y: f.y, z: f.z, yaw }, to = { x: t.x, y: t.y, z: t.z, yaw };
      if (blocked(from.x, from.y, from.z, yaw) || blocked(to.x, to.y, to.z, yaw)) continue;
      tried++;
      const j = arc(from, to);
      if (j) return Object.assign(j, { a, b, cost: cost + 0.3, walk: false });
    }
    return null;
  }

  const reachOut = (p) => Math.hypot(p.hx, p.hz);
  function* work() {
  yield* ground();
  for (const a of list) {
    for (const b of list) {
      yield;
      if (a === b || Math.hypot(a.x - b.x, a.z - b.z) > reachOut(a) + reachOut(b) + FAR || b.y - a.y > RISE + 0.05 || a.y - b.y > FALL + 0.05) continue;
      // two tops at one height that touch are walked across
      if (Math.abs(a.y - b.y) < 0.09) {
        let best = null, least = 0.13;
        for (const f of spotsOf[a.id]) for (const t of spotsOf[b.id]) {
          const x = clamp(f.x, b.x - b.hx, b.x + b.hx), z = clamp(f.z, b.z - b.hz, b.z + b.hz), gap = Math.hypot(x - f.x, z - f.z), d = Math.hypot(t.x - f.x, t.z - f.z);
          if (gap < 0.13 && d < 0.7 && (!best || d < least)) { best = [f, t]; least = d; }
        }
        if (best) {
          const [f, t] = best, yaw = Math.atan2(t.x - f.x, t.z - f.z);
          if (!blocked((f.x + t.x) / 2, Math.max(f.y, t.y), (f.z + t.z) / 2, yaw)) { links.push({ a, b, walk: true, cost: least, from: { ...f, yaw }, to: { ...t, yaw } }); continue; }
        }
      }
      const j = find(a, b);
      if (j) links.push(j);
    }
    for (const j of [find(null, a), find(a, null)]) { if (j) links.push(j); yield; }
  }

  // reachable: from the ground and back to it
  const spread = (forward) => {
    const seen = new Set();
    for (let more = true; more; ) {
      more = false;
      for (const j of links) { const s = forward ? j.a : j.b, t = forward ? j.b : j.a; if (t && !seen.has(t) && (!s || seen.has(s))) { seen.add(t); more = true; } }
    }
    return seen;
  };
  const up = spread(true), down = spread(false);
  for (const p of list) p.reach = up.has(p) && down.has(p);

  // ---------------------------------------------------------------- places to rest
  for (const p of list) {
    if (!p.reach || p.kind === 'rim') continue;
    const long = p.hx >= p.hz, half = long ? p.hx : p.hz, side = long ? p.hz : p.hx;
    if (half < 0.17 || (side < 0.04)) continue;
    for (const u of half > 0.5 ? [-half / 2, half / 2] : [0]) {
      const x = p.x + (long ? u * p.cos : u * p.sin), z = p.z + (long ? -u * p.sin : u * p.cos), y = surface(p, x, z);
      const inside = Math.abs(x) < 6.5 && z < 0 && z > -20, see = inside ? { x: 0, z: z + (Math.abs(x) < 2.2 ? 3 : 0) } : { x: 0, z: 7 };
      const want = Math.atan2(see.x - x, see.z - z), axis = p.turn + (long ? Math.PI / 2 : 0);
      // along the ledge on a narrow one, whichever end looks out; on a wide one straight at what there is to see
      const first = side < 0.14 ? (Math.cos(want - axis) >= 0 ? axis : axis + Math.PI) : want;
      for (const yaw of [first, first + Math.PI, axis, axis + Math.PI]) {
        if (blocked(x, y, z, yaw)) continue;
        rests.push({ x, z, y, yaw: Math.atan2(Math.sin(yaw), Math.cos(yaw)), kind: p.kind, perch: p, look: see });
        break;
      }
    }
  }
  for (let i = 0; i < links.length; i++) { const j = links[i]; let l = leaving.get(j.a); if (!l) leaving.set(j.a, (l = [])); l.push(i); }
  api.ready = true;
  }
  const links = [], rests = [], leaving = new Map(); // leaving: surface (or null) -> the links that start there
  const job = work();
  /** Works on the jumps for about ms milliseconds; true once they are all known. */
  const prepare = (ms = 4) => { const until = performance.now() + ms; while (!api.ready) { job.next(); if (performance.now() >= until) break; } return api.ready; };

  // ---------------------------------------------------------------- the way from here to there
  const same = (s, x, z, y) => s && Math.abs(y - s.y) < 0.12 && margin(s, x, z) > -0.06;
  /**
   * From a world place (ground, or on a surface: give y or perch) to another or a spot. Steps in order:
   * { type: 'walk', x, z, y, on } go there on the ground (on: null) or along that surface; { type: 'jump', from, to, link }.
   * A walk with a jump-less change of surface is a step across tops that touch. Null if there is no way (doors shut, say).
   */
  function route(start, goal) {
    const open = state();
    const perchOf = (q) => { if (q.perch !== undefined) return q.perch; if (q.y === undefined) return null; look(q.x, q.z, q.y); return found && same(found, q.x, q.z, q.y) ? found : null; };
    const a = perchOf(start), b = perchOf(goal);
    const flat = (u, v) => Math.hypot(u.x - v.x, u.z - v.z);
    const leg = (s, p, q) => (s || joined(p.x, p.z, q.x, q.z, open) ? flat(p, q) : Infinity);
    const cost = new Float64Array(links.length).fill(Infinity), back = new Int32Array(links.length).fill(-1), done = new Uint8Array(links.length), seen = [];
    let best = a === b ? leg(a, start, goal) : Infinity, last = -1;
    const whole = (j) => !j.a?.gone?.() && !j.b?.gone?.();
    for (const i of leaving.get(a) ?? []) if (whole(links[i])) { cost[i] = leg(a, start, links[i].from) + links[i].cost; seen.push(i); }
    for (;;) {
      let n = -1;
      for (let s = 0; s < seen.length; s++) { const i = seen[s]; if (!done[i] && cost[i] < best && (n < 0 || cost[i] < cost[n])) n = i; }
      if (n < 0) break;
      done[n] = 1;
      const j = links[n];
      if (j.b === b) { const c = cost[n] + leg(b, j.to, goal); if (c < best) { best = c; last = n; } }
      for (const i of leaving.get(j.b) ?? []) {
        const k = links[i];
        if (done[i] || !whole(k)) continue;
        const c = cost[n] + k.cost;
        if (c >= cost[i]) continue;
        const all = c + leg(k.a, j.to, k.from);
        if (all < cost[i]) { if (cost[i] === Infinity) seen.push(i); cost[i] = all; back[i] = n; }
      }
    }
    if (best === Infinity) return null;
    const chain = [];
    for (let n = last; n >= 0; n = back[n]) chain.unshift(links[n]);
    const steps = [];
    let here = start;
    const walk = (on, q) => {
      if (on) { if (flat(here, q) > 0.02) steps.push({ type: 'walk', x: q.x, z: q.z, y: q.y ?? surface(on, q.x, q.z), on }); }
      else for (const [x, z] of ways(here.x, here.z, q.x, q.z) ?? []) if (Math.hypot(x - here.x, z - here.z) > 0.02) steps.push({ type: 'walk', x, z, y: height(x, z), on: null });
      here = q;
    };
    for (const j of chain) {
      walk(j.a, j.from);
      if (j.walk) steps.push({ type: 'walk', x: j.to.x, z: j.to.z, y: j.to.y, on: j.b });
      else steps.push({ type: 'jump', from: j.from, to: j.to, link: j });
      here = j.to;
    }
    walk(b, goal);
    return steps;
  }

  const api = {
    list, links, ready: false, prepare,
    /** The height of what she stands on at a scene place, her feet now at y: the highest top not more than 6 cm above them, else the ground. */
    floor(x, z, y) { const h = look(x + origin.x, z + origin.z, y); return h > -Infinity ? h : groundAt(x, z); },
    /** The surface under a scene place for feet at y, or null for the ground. */
    at(x, z, y) { look(x + origin.x, z + origin.z, y); return found; },
    /** Scene place: how far inside the surface's nearest edge, meters (below 0: off it). */
    edge(p, x, z) { return margin(p, x + origin.x, z + origin.z); },
    /** The nearest scene place on the surface at least pad in from its edges (its middle line if it is narrower), written to out.x, out.z. */
    keep(p, x, z, out, pad = 0.02) {
      const dx = x + origin.x - p.x, dz = z + origin.z - p.z, a = Math.max(0, p.hx - pad), b = Math.max(0, p.hz - pad);
      const u = clamp(dx * p.cos - dz * p.sin, -a, a), v = clamp(dx * p.sin + dz * p.cos, -b, b);
      out.x = p.x + u * p.cos + v * p.sin - origin.x; out.z = p.z - u * p.sin + v * p.cos - origin.z;
      return out;
    },
    /** The height of a surface's top at a scene place. */
    top(p, x, z) { return surface(p, x + origin.x, z + origin.z); },
    /** The jump (or step across) from a to b (null: the ground), if there is one. */
    jump(a, b) { let best = null; for (const j of links) if (j.a === a && j.b === b && !a?.gone?.() && !b?.gone?.() && (!best || j.cost < best.cost)) best = j; return best; },
    path, route, ways, walkable,
    /** Places to rest, all reachable: { x, z, y, yaw, kind, perch, look: { x, z } } in world meters. */
    spots(kind) { return rests.filter((r) => (!kind || r.kind === kind) && !r.perch.gone?.()); },
  };
  return api;
}
