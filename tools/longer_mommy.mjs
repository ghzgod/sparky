// Draws the cat's trunk out: node tools/longer_mommy.mjs IN.glb OUT.glb 0.10
// Only the stretch between hips and shoulder blades grows; head, legs, hips and paws keep their shape and simply ride along.
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptEncoder } from 'meshoptimizer/encoder'; import { MeshoptDecoder } from 'meshoptimizer/decoder';
const [from, to, more = '0.10'] = process.argv.slice(2), D = +more, A = -0.235, B = 0.135;
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const doc = await io.read(from), root = doc.getRoot();
const u = (z) => Math.min(1, Math.max(0, (z - A) / (B - A)));
const shift = (z) => { const t = u(z); return D * (t * t * t * (t * (6 * t - 15) + 10) - 0.5); }; // eases in and out, so no ring shows where it begins
const slope = (z) => { const t = u(z); return 1 + D * 30 * t * t * (1 - t) * (1 - t) / (B - A); };
const round = (x) => Math.round(x * 65536) / 65536, unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
for (const m of root.listMeshes()) for (const p of m.listPrimitives()) {
  const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), F = p.getAttribute('_FLOW');
  for (let i = 0; i < P.getCount(); i++) {
    const a = P.getElement(i, []), k = slope(a[2]);
    P.setElement(i, [a[0], a[1], round(a[2] + shift(a[2]))]);
    let n = N.getElement(i, []); n = unit([n[0], n[1], n[2] / k]); N.setElement(i, n);
    if (F) { const f = F.getElement(i, []), g = [f[0], f[1], f[2] * k], d = g[0] * n[0] + g[1] * n[1] + g[2] * n[2], q = g.map((x, c) => x - d * n[c]); if (Math.hypot(...q) > 0.05) F.setElement(i, unit(q)); }
  }
}
// No bone of hers is turned at rest, so a shift is all each takes. A leg goes along whole, by where its hip or shoulder is.
const skin = root.listSkins()[0], back = skin.getInverseBindMatrices(), joints = skin.listJoints(), z0 = new Map(joints.map((j) => [j, j.getWorldTranslation()[2]]));
const moved = new Map(), up = (j) => { const q = j.getParentNode(); return q && z0.has(q) ? q : null; };
const limb = (j) => { for (let q = j; q; q = up(q)) if (/^(thigh|scapula)/.test(q.getName())) return q; return null; };
for (const j of joints) { const l = limb(j); moved.set(j, l ? shift(/^thigh/.test(l.getName()) ? -9 : 9) : shift(z0.get(j))); }
joints.forEach((j, i) => {
  const d = moved.get(j), q = up(j), t = j.getTranslation(), M = back.getElement(i, []);
  j.setTranslation([t[0], t[1], t[2] + d - (q ? moved.get(q) : 0)]); M[14] -= d; back.setElement(i, M);
});
root.listExtensionsUsed().find((e) => e.extensionName === 'EXT_meshopt_compression').setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
await io.write(to, doc);
console.log('wrote', to);
