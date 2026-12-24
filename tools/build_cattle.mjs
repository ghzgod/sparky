// The Node half of tools/build_cattle.py, which calls it.
//   node tools/build_cattle.mjs open source.glb dir      the downloaded file as flat arrays and its pictures
//   node tools/build_cattle.mjs thin dir target...       dir/thin.pos, .att, .idx cut down to each target number of triangles
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const [what, ...rest] = process.argv.slice(2);
if (what === 'open') {
  const [src, out] = rest;
  mkdirSync(out, { recursive: true });
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(src), parts = [], pictures = [];
  for (const node of doc.getRoot().listNodes()) {
    const M = node.getWorldMatrix();
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      const P = p.getAttribute('POSITION'), U = p.getAttribute('TEXCOORD_0'), n = P.getCount(), pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), v = [0, 0, 0];
      for (let i = 0; i < n; i++) {
        P.getElement(i, v);
        for (let c = 0; c < 3; c++) pos[i * 3 + c] = M[c] * v[0] + M[4 + c] * v[1] + M[8 + c] * v[2] + M[12 + c];
        U.getElement(i, v); uv[i * 2] = v[0]; uv[i * 2 + 1] = v[1];
      }
      const tex = p.getMaterial().getBaseColorTexture(), k = parts.length;
      let t = pictures.indexOf(tex);
      if (t < 0) { t = pictures.push(tex) - 1; writeFileSync(`${out}/tex${t}.img`, tex.getImage()); }
      writeFileSync(`${out}/p${k}.pos`, pos); writeFileSync(`${out}/p${k}.uv`, uv); writeFileSync(`${out}/p${k}.idx`, Uint32Array.from(p.getIndices().getArray()));
      parts.push({ tex: t });
    }
  }
  writeFileSync(`${out}/info.json`, JSON.stringify({ parts }));
} else {
  const [dir, ...targets] = rest;
  await MeshoptSimplifier.ready;
  const load = (ext, T) => { const b = readFileSync(`${dir}/thin.${ext}`); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  const pos = load('pos', Float32Array), att = load('att', Float32Array), idx = load('idx', Uint32Array); // att: u, v, normal
  targets.forEach((target, k) => {
    // skin seams hold the far body up at many triangles, so it may tear them once it has run out of other choices
    let [out] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, att, 5, [1.5, 1.5, 0.02, 0.02, 0.02], null, +target * 3, 0.08, ['Prune']);
    if (out.length > +target * 3.3) [out] = MeshoptSimplifier.simplifyWithAttributes(out, pos, 3, att, 5, [0.2, 0.2, 0, 0, 0], null, +target * 3, 0.2, ['Prune', 'Permissive']);
    writeFileSync(`${dir}/lod${k}.idx`, out);
  });
}
