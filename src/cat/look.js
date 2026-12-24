/** What Mommy has that no dog has: green eyes with a slit in them, and whiskers. Her coat is her paint. */
import * as THREE from 'three/webgpu';
import { Fn, attribute, atan, cameraViewMatrix, clamp, dot, float, mix, mx_noise_float, normalView, normalize, positionGeometry, positionLocal, positionViewDirection, pow, select, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { StrandMaterial, coatUniforms, facing, hairGloss, hairShift, hairThin, pixelAt } from '../horse/materials.js';
import { COAT, SHORT } from '../dog/load.js';

/** How wide her pupils stand: a slit in the sun, a fat almond in the dark of the barn. */
export const pupil = uniform(0.10);

/** Pale green round a warmer ring, dark at the rim, hardly any white; the light sinks in and comes back up from the far side. */
function makeEye(eyes) {
  const m = new THREE.MeshPhongNodeMaterial({ shininess: 900, specular: 0xffffff }), p = positionGeometry, left = p.x.greaterThan(0), of = (k) => select(left, vec3(...eyes[0][k]), vec3(...eyes[1][k]));
  const d = normalize(p.sub(of('c'))), u = dot(d, of('out')), w = dot(d, of('up')), v = w.sub(0.04), r = vec2(u, v).length(), front = dot(d, of('g'));
  const streak = mx_noise_float(vec2(atan(v, u).mul(14), r.mul(4))).mul(0.30).add(1);
  const ring = mix(vec3(0.36, 0.31, 0.075), vec3(0.23, 0.33, 0.115), smoothstep(0.20, 0.46, r));
  const lit = smoothstep(0.60, -0.55, v).mul(0.65).add(0.35); // from above, so the lower half glows
  const iris = mix(ring.mul(streak).mul(lit), vec3(0.018, 0.022, 0.010), smoothstep(0.66, 0.80, r));
  const slit = smoothstep(1.12, 0.92, vec2(u.div(pupil), v.div(pupil.mul(0.28).add(0.44))).length());
  const under = smoothstep(0.66, 0.26, w); // the upper lid shades the ball under it
  m.colorNode = mix(mix(iris, vec3(0.0012), slit), vec3(0.06, 0.045, 0.035), smoothstep(0.84, 0.92, r).max(select(front.lessThan(0.1), 1, 0))).mul(under.mul(0.7).add(0.3));
  const up3 = cameraViewMatrix.transformDirection(vec3(0, 1, 0)), up = dot(normalView, up3), fres = pow(float(1).sub(clamp(dot(normalView, positionViewDirection), 0, 1)), 3).mul(0.5).add(0.05);
  const spot = smoothstep(0.19, 0.09, vec2(u.sub(0.20), w.sub(0.30).mul(1.3)).length());
  m.emissiveNode = coatUniforms.sky.mul(under.mul(0.6).add(0.4)).mul(fres.mul(smoothstep(0, 0.45, up)).mul(0.05).add(spot.mul(0.11)));
  return m;
}
export const CAT_COAT = { ...COAT, skin: (maps, o) => COAT.skin(maps, { sheen: 0.06, tip: [0.49, 0.505], ...o }), eye: makeEye };
export const CAT_HAIR = { ...SHORT, make: (maps, how) => SHORT.make(maps, { sheen: 0.06, ...how }) };

/** Long white whiskers in rows out of her pads, and a few over each eye. They ride on her head. */
export function whiskers(pet) {
  const { bones, meshes, rig, eyes } = pet, P = meshes.coat.geometry.getAttribute('position'), v = new THREE.Vector3(), list = [];
  const skin = (x, y, z) => { // the nearest of her skin
    let best = 1, k = 0; for (let i = 0; i < P.count; i++) { const d = v.fromBufferAttribute(P, i).distanceToSquared(OUT.set(x, y, z)); if (d < best) { best = d; k = i; } }
    return new THREE.Vector3().fromBufferAttribute(P, k);
  };
  let n = 7; const R = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  for (const [i, s] of [[0, 1], [1, -1]]) {
    for (let row = 0; row < 4; row++) for (let k = 0; k < (row === 0 || row === 3 ? 3 : 4); k++) {
      const at = skin(s * (0.030 + 0.0065 * k), 0.561 - 0.0075 * row, 0.486 - 0.006 * k);
      list.push({ at, way: new THREE.Vector3(s * 0.9, 0.26 - 0.19 * row + 0.1 * (R() - 0.5), 0.22 - 0.20 * k), long: 0.085 + 0.018 * k + 0.02 * R(), drop: 0.16 + 0.12 * R() });
    }
    const [x, y, z] = eyes[i].c;
    for (let k = 0; k < 3; k++) list.push({ at: skin(x + s * 0.007 * (k - 1), y + 0.034, z + 0.012), way: new THREE.Vector3(s * (0.25 + 0.28 * k), 0.85, 0.25), long: 0.045 + 0.012 * R(), drop: -0.12 });
  }
  const seg = 8, pos = [], along = [], corner = [], index = [], keep = [], p = new THREE.Vector3(), t = new THREE.Vector3();
  for (const w of list) {
    w.way.normalize(); const first = pos.length / 3, stay = R();
    for (let k = 0; k <= seg; k++) {
      const u = k / seg; p.copy(w.at).addScaledVector(w.way, w.long * u); p.y -= w.long * w.drop * u * u; t.copy(w.way); t.y -= 2 * w.drop * u; t.normalize();
      for (const e of [-1, 1]) { pos.push(p.x, p.y, p.z); along.push(t.x, t.y, t.z); corner.push(u, e); keep.push(stay); }
      if (k < seg) { const a = first + k * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  }
  const g = new THREE.BufferGeometry(), put = (name, a, size) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), size));
  put('position', pos, 3); put('normal', along, 3); put('tangent', along.flatMap((x, i) => (i % 3 === 2 ? [x, 1] : [x])), 4); put('_corner', corner, 2); put('_keep', keep, 1); g.setIndex(index);
  const m = new StrandMaterial(0.2, 0.14, 0.2), c = attribute('_corner', 'vec2'), way = attribute('normal', 'vec3'); m.side = THREE.DoubleSide;
  m.normalNode = positionViewDirection;
  m.positionNode = Fn(() => { // a hair is thinner than a pixel from two steps away: fewer of them then, not fatter ones
    const px = pixelAt(positionLocal).toVar(), some = smoothstep(0, 0.12, float(0.0011).div(px).add(0.10).sub(attribute('_keep', 'float')));
    return positionLocal.add(facing(positionLocal, way).mul(c.y.mul(px.mul(0.44).max(0.00040)).mul(some).mul(float(1).sub(c.x.mul(0.75)))));
  })();
  m.colorNode = Fn(() => { hairShift.assign(0); hairGloss.assign(0.6); hairThin.assign(0.6); return vec3(0.70, 0.68, 0.64); })();
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true;
  pet.root.updateMatrixWorld(true); mesh.applyMatrix4(bones.head.matrixWorld.clone().invert().multiply(rig.matrixWorld)); bones.head.add(mesh);
  return meshes.whiskers = mesh;
}
const OUT = new THREE.Vector3();
