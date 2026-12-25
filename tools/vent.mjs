// What sits under the tail: a small bare ring of puckered skin, on Sparky, Cuervo and Mommy. Boozy's is under his long coat and never shows.
// Like male.mjs it works on the packed model, finer points added after the old ones, whose places in the list the hair and the lighter triangle lists count on.
// Run once after it: node tools/vent.mjs <sparky|cuervo|mommy> [model to start from] [its .bin] && python3 tools/male_skin.py <name> <folder with the pictures so far> vent
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const name = process.argv[2], from = process.argv[3] ?? `public/models/${name}.glb`;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), soft = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;

/* at: the middle of it on the skin; size: how far out the ring reaches; high: how far the ring stands out; deep: the hollow in its middle; folds and how sharp they are;
   edge: how fine the skin gets; stay: how much of it goes with the hips and not with the tail. Meters in the model (Mommy's is 1 / 0.55 of life). root: where the tail begins, if the skin there needs easing. */
const PLAN = {
  sparky: { at: [0, 1.246, -0.612], size: 0.030, high: 0.013, deep: 0.008, folds: 17, sharp: 0.0016, edge: 0.0034, stay: 0.7, hips: ['DEF-pelvis.L', 'DEF-pelvis.R'] },
  cuervo: { at: [0, 0.499, -0.3866], size: 0.0112, high: 0.0036, deep: 0.0030, folds: 13, sharp: 0.0006, edge: 0.0014, stay: 0.7, hips: ['pelvis'] },
  mommy: { at: [0, 0.340, -0.4165], size: 0.0125, high: 0.0036, deep: 0.0030, folds: 11, sharp: 0.0006, edge: 0.0016, stay: 1, hips: ['pelvis'], root: { at: [0, 0.385, -0.425], size: 0.075 } },
}[name];
if (!PLAN) throw new Error('usage: node tools/vent.mjs <sparky|cuervo|mommy> [model to start from] [its .bin]');

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(from), root = doc.getRoot();
const mesh = root.listMeshes().find((m) => m.listPrimitives().some((p) => p.getMaterial()?.getName() === 'coat')), prim = mesh.listPrimitives().find((p) => p.getMaterial().getName() === 'coat');
if (mesh.getExtras().vent) throw new Error('already done: give the model from before it as the second argument');
const bones = root.listNodes().find((n) => n.getMesh() === mesh).getSkin().listJoints().map((j) => j.getName());

const at = {}, sizes = {};
for (const s of prim.listSemantics()) { const a = prim.getAttribute(s), n = a.getElementSize(), v = []; sizes[s] = n; at[s] = []; for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); at[s].push(v.slice(0, n)); } }
const P = at.POSITION, N = at.NORMAL, J = at.JOINTS_0, W = at.WEIGHTS_0, first = P.length;
let tri = []; { const I = prim.getIndices().getArray(); for (let i = 0; i < I.length; i += 3) tri.push([I[i], I[i + 1], I[i + 2]]); }

const C = PLAN.at, R = PLAN.size, far = (p) => Math.hypot(p[0] - C[0], p[1] - C[1], p[2] - C[2]), place = (i) => P[i].map((v) => Math.round(v * 5e4)).join();
// finer skin there: an edge too long for how near it lies is halved, on both sides of a seam alike, and its triangles are split to match, so nothing opens
for (let round = 0; round < 8; round++) {
  const cut = new Map(), halved = new Set(), k = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a), pair = (a, b) => [place(a), place(b)].sort().join('|');
  for (const t of tri) {
    const near = Math.min(...t.map((i) => far(P[i])), far([0, 1, 2].map((c) => (P[t[0]][c] + P[t[1]][c] + P[t[2]][c]) / 3))); if (near > R * 3) continue;
    const want = PLAN.edge * (near < R * 1.25 ? 1 : mix(1, 5, (near / R - 1.25) / 1.75)); let e = 0, long = 0;
    for (let q = 0; q < 3; q++) { const a = P[t[q]], b = P[t[(q + 1) % 3]], l = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); if (l > long) { long = l; e = q; } }
    if (long > want * 1.4) halved.add(pair(t[e], t[(e + 1) % 3]));
  }
  if (!halved.size) break;
  const half = (a, b) => {
    const key = k(a, b); if (cut.has(key)) return cut.get(key);
    const i = P.length; cut.set(key, i);
    for (const s in at) { if (s === 'JOINTS_0' || s === 'WEIGHTS_0') continue; at[s].push(at[s][a].map((v, c) => (v + at[s][b][c]) / 2)); }
    for (const s of ['NORMAL', '_FLOW']) if (at[s]) { const v = at[s][i], l = Math.hypot(...v) || 1; at[s][i] = v.map((x) => x / l); }
    const sum = new Map(); for (const q of [a, b]) J[q].forEach((j, c) => W[q][c] && sum.set(j, (sum.get(j) ?? 0) + W[q][c] / 2));
    J.push([...sum.keys()]); W.push([...sum.values()]); top4(i); return i;
  };
  const next = [];
  for (const v of tri) {
    const m = [0, 1, 2].map((e) => (halved.has(pair(v[e], v[(e + 1) % 3])) ? half(v[e], v[(e + 1) % 3]) : -1)), n = m.filter((x) => x >= 0).length, [a, b, c] = v;
    if (!n) next.push(v);
    else if (n === 3) next.push([a, m[0], m[2]], [m[0], b, m[1]], [m[2], m[1], c], m);
    else { const r = n === 1 ? m.findIndex((x) => x >= 0) : (m.findIndex((x) => x < 0) + 1) % 3, [p, q, o] = [v[r], v[(r + 1) % 3], v[(r + 2) % 3]], x = m[r], y = m[(r + 1) % 3];
      if (n === 1) next.push([p, x, o], [x, q, o]); else next.push([x, q, y], [p, x, y], [p, y, o]); }
  }
  tri = next;
}
function top4(i) { const best = J[i].map((j, c) => [j, W[i][c]]).sort((x, y) => y[1] - x[1]).slice(0, 4), all = best.reduce((x, y) => x + y[1], 0); while (best.length < 4) best.push([0, 0]); J[i] = best.map((x) => x[0]); W[i] = best.map((x) => x[1] / all); }

const n = P.length, was = P.map((p) => p.slice()), skin = new Float32Array(n), key = P.map((_, i) => place(i)), one = new Map(), id = key.map((s, i) => (one.has(s) ? one.get(s) : (one.set(s, i), i)));
const near = Array.from({ length: n }, () => new Set()); for (const t of tri) for (let e = 0; e < 3; e++) { const a = id[t[e]], b = id[t[(e + 1) % 3]]; near[a].add(b); near[b].add(a); }
const normals = () => { const g = Array.from({ length: n }, () => [0, 0, 0]); for (const t of tri) { const [a, b, c] = t.map((i) => P[i]), u = b.map((v, q) => v - a[q]), w = c.map((v, q) => v - a[q]), x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (const i of t) for (let q = 0; q < 3; q++) g[id[i]][q] += x[q]; } return g.map((v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); }); };
const start = normals(), out = [0, 0, 0]; for (let i = 0; i < n; i++) if (id[i] === i && far(P[i]) < R) for (let q = 1; q < 3; q++) out[q] += start[i][q]; // which way it faces, straight back
{ const l = Math.hypot(...out); for (let q = 0; q < 3; q++) out[q] /= l; }
const up = [0, -out[2], out[1]], touched = [], hips = PLAN.hips.map((b) => bones.indexOf(b)); // up along the skin
if (up[1] < 0) { up[1] *= -1; up[2] *= -1; }
if (hips.includes(-1)) throw new Error('no such bone');
for (let i = 0; i < n; i++) {
  const v = was[i].map((x, q) => x - C[q]), x = v[0], y = v[1] * up[1] + v[2] * up[2], away = v[1] * out[1] + v[2] * out[2], r = Math.hypot(x, y * 0.94) / R; if (r > 2.6 || Math.abs(away) > R * 2 || start[id[i]][2] > -0.1) continue;
  const a = Math.atan2(y, x), wave = Math.cos(a * PLAN.folds + 0.9 * Math.sin(a * 3 + 1)) + 0.35 * Math.cos(a * (PLAN.folds + 6) + 2);
  const flat = soft(1.5, 0.7, r), ring = Math.exp(-(((r - 0.62) / 0.40) ** 2)) * soft(1.9, 1.0, r), hole = Math.exp(-((r / 0.17) ** 2)), pleat = soft(0.03, 0.20, r) * soft(1.15, 0.55, r);
  const h = PLAN.high * (ring - 0.25 * hole) - PLAN.deep * hole + PLAN.sharp * wave * pleat - away * flat * 0.8; // the skin under it is evened out first
  P[i] = was[i].map((c, q) => c + out[q] * h); skin[i] = Math.max(1.5 * soft(1.70, 0.80, r), 2 * soft(0.20, 0.08, r), pleat * (1.5 + 0.28 * clamp(-wave))); touched.push(i);
  const g = PLAN.stay * soft(2.4, 1.2, r); if (g > 0) { J[i] = [...J[i], ...hips]; W[i] = [...W[i].map((w) => w * (1 - g)), ...hips.map(() => g / hips.length)]; const sum = new Map(); J[i].forEach((j, c) => sum.set(j, (sum.get(j) ?? 0) + W[i][c])); J[i] = [...sum.keys()]; W[i] = [...sum.values()]; top4(i); }
}
if (PLAN.root) { // where the tail leaves her the skin went over from hips to tail too suddenly and crumpled when she put it up
  const o = PLAN.root, zone = []; for (let i = 0; i < n; i++) if (id[i] === i) { const g = soft(1, 0.45, Math.hypot(...was[i].map((v, q) => v - o.at[q])) / o.size); if (g > 0) zone.push([i, g]); }
  let held = P.map((_, i) => { const m = new Map(); J[i].forEach((j, c) => W[i][c] && m.set(j, (m.get(j) ?? 0) + W[i][c])); return m; });
  for (let k = 0; k < 40; k++) { const to = held.slice(); for (const [i, g] of zone) { const m = new Map(), s = near[i].size; for (const [j, v] of held[i]) m.set(j, v * (1 - 0.6 * g)); for (const q of near[i]) for (const [j, v] of held[id[q]]) m.set(j, (m.get(j) ?? 0) + v * 0.6 * g / s); to[i] = m; } held = to; }
  const inZone = new Set(zone.map((v) => v[0])); for (let i = 0; i < n; i++) if (inZone.has(id[i])) { J[i] = [...held[id[i]].keys()]; W[i] = [...held[id[i]].values()]; top4(i); }
}
const end = normals();
for (const i of touched) { N[i] = end[id[i]]; if (at._FLOW) { const f = at._FLOW[i], d = f[0] * N[i][0] + f[1] * N[i][1] + f[2] * N[i][2], v = f.map((x, q) => x - d * N[i][q]), l = Math.hypot(...v); at._FLOW[i] = l > 0.05 ? v.map((x) => x / l) : up.map((x) => -x); } }

for (const s of prim.listSemantics()) { // the same kinds of numbers as before
  const a = prim.getAttribute(s), Kind = a.getArray().constructor, m = sizes[s], o = new Kind(n * m), top = a.getNormalized() ? { Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 65535 }[Kind.name] : 0;
  for (let i = 0; i < n; i++) { for (let c = 0; c < m; c++) { const v = at[s][i][c]; o[i * m + c] = top ? Math.round(clamp(v, -1, 1) * top) : s === 'POSITION' ? Math.round(v * 65536) / 65536 : v; } if (s === 'WEIGHTS_0' && top) { let d = top, b = 0; for (let c = 0; c < 4; c++) { d -= o[i * 4 + c]; if (o[i * 4 + c] > o[i * 4 + b]) b = c; } o[i * 4 + b] += d; } }
  a.setArray(o);
}
if (n > 65535) throw new Error('too many points for short triangle lists');
const list = new Uint32Array(tri.flat()); prim.getIndices().setArray(new Uint16Array(list));
mesh.setExtras({ ...mesh.getExtras(), vent: 1 });
(root.listExtensionsUsed().find((e) => e.extensionName === 'EXT_meshopt_compression') ?? doc.createExtension(EXTMeshoptCompression).setRequired(true)).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(`public/models/${name}.glb`, doc);
console.log(name, first, 'to', n, 'points', tri.length, 'triangles, shaped', touched.length, 'facing', out.map((v) => v.toFixed(2)).join());
if (name !== 'sparky') { // the lighter triangle lists over the same points
  const old = readFileSync(process.argv[4] ?? `public/models/${name}.bin`), u = new Uint32Array(old.buffer.slice(old.byteOffset, old.byteOffset + old.length)), thin = u[0], rays = u.length - 1 - thin, pos = new Float32Array(P.flat()), nor = new Float32Array(N.flat());
  const keep = new Uint8Array(n), own = []; for (let i = 0; i < n; i++) if (skin[i] > 0.4) keep[i] = 1; // too small for a lighter version of it: left whole
  for (const t of tri) if (t.every((i) => keep[i])) own.push(t);
  const [light] = MeshoptSimplifier.simplifyWithAttributes(list, pos, 3, nor, 3, [0.4, 0.4, 0.4], keep, thin + own.length * 3 + 150 * 3, 0.02), [traced] = MeshoptSimplifier.simplify(list.map((i) => id[i]), pos, 3, rays, 0.006, ['Prune']);
  writeFileSync(`public/models/${name}.bin`, Buffer.from(new Uint32Array([light.length, ...light, ...traced]).buffer)); console.log('light', thin / 3, 'to', light.length / 3, 'traced', rays / 3, 'to', traced.length / 3);
}
mkdirSync('tmp/male', { recursive: true });
for (const [e, v] of [['pos', new Float32Array(P.flat())], ['tri', list], ['uv', new Float32Array(at.TEXCOORD_0.flat())], ['skin', skin]]) writeFileSync(`tmp/male/${name}_new.${e}`, Buffer.from(v.buffer));
