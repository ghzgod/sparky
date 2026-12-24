/**
 * The range cattle built by tools/build_cattle.py: reads public/models/cattle.bin and skins them on the GPU.
 *
 * cattle.bin: u32 n, n bytes of JSON, then binary blocks (every offset in the JSON counts from the end of the JSON).
 *   bones[40] names, parents[40] (-1 the root; a parent always comes before its children)
 *   lods[3] near, middle, far: { vertices, triangles, index u16[triangles*3], uv u16 (/65535, v 0 at the top of the
 *     picture), joints u8[v*4], weights u8[v*4] (/255), kinds: { cow|calf|bull: { position i16[v*3] (/8000 m),
 *     normal i8[v*3] (/127) } } }  the three builds share triangles, uv and weights
 *   kinds.cow|calf|bull: { joints [40][x,y,z] rest places, frames, poses i16[frames*40*7], withers, height,
 *     nose (z of the muzzle), tail (z of the switch), width, clips: { name: { start, frames, duration s, loop,
 *     speed m/s, stride m a cycle, turn rad a cycle (+ to her left), duty, at: phase of each hoof's touchdown } } }
 *   A pose is per bone [qx qy qz qw (/32767) turn against the parent, sx sy sz (/8000 m) slide against the rest offset].
 *
 * Meters, +y up, she faces +z, +x her left, hooves on y 0, her origin half way between fore and hind feet. Clips stay
 * in place: move the animal by `speed` m/s along its heading (turns: yaw it by `turn` per cycle about its origin) and
 * advance u = t / duration; then a hoof on the ground holds its place. Scale an animal and scale its speed with it.
 * Clips: walk trot lope turnL turnR grazestep (walking, muzzle in the grass) stand swish (flies; once) alert graze
 * liedown (once) rest (lying, chewing the cud) getup (once). stand, swish, alert and graze keep the same four
 * footfalls, so they can be crossfaded freely. liedown starts as stand 0 and ends as rest 0; getup the reverse.
 */
import * as THREE from 'three/webgpu';
import { Fn, attribute, cross, dot, float, int, ivec2, mix, normalGeometry, normalLocal, positionGeometry, select, texture, textureLoad, uv, vec3, vec4 } from 'three/tsl';

export async function loadCattle(url = 'models/cattle.bin') {
  return readCattle(await (await fetch(url)).arrayBuffer());
}

export function readCattle(buffer) {
  const n = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n))), base = 4 + n;
  const view = (T, at, count) => new T(buffer.slice(base + at, base + at + count * T.BYTES_PER_ELEMENT));
  return new CattleModel(head, view);
}

export class CattleModel {
  constructor(head, view) {
    this.head = head; this.view = view;
    this.bones = head.bones; this.kinds = head.kinds;
    this.lods = head.lods;
  }

  /** The mesh of one build at one distance (0 near, 1 middle, 2 far), at rest. One per pair; share it. */
  geometry(kind, lod) {
    const L = this.lods[lod], V = L.vertices, K = L.kinds[kind], g = new THREE.BufferGeometry();
    const floats = (a, size, k) => new THREE.BufferAttribute(Float32Array.from(a, (x) => x * k), size);
    g.setAttribute('position', floats(this.view(Int16Array, K.position, V * 3), 3, 1 / 8000));
    g.setAttribute('normal', floats(this.view(Int8Array, K.normal, V * 3), 3, 1 / 127));
    g.setAttribute('uv', floats(this.view(Uint16Array, L.uv, V * 2), 2, 1 / 65535));
    g.setAttribute('skinIndex', floats(this.view(Uint8Array, L.joints, V * 4), 4, 1));
    g.setAttribute('skinWeight', floats(this.view(Uint8Array, L.weights, V * 4), 4, 1 / 255));
    g.setIndex(new THREE.BufferAttribute(this.view(Uint16Array, L.index, L.triangles * 3), 1));
    return g;
  }

  /**
   * Every frame of one build as dual quaternions: a row a frame, two texels a bone (turn, then the dual part).
   * Also kept in .rows (Float32Array) for reading where a bone is.
   */
  poses(kind) {
    const K = this.kinds[kind], nb = this.bones.length, raw = this.view(Int16Array, K.poses, K.frames * nb * 7), out = new Float32Array(K.frames * nb * 8);
    const q = this.bones.map(() => new THREE.Quaternion()), p = this.bones.map(() => new THREE.Vector3()), J = K.joints.map((j) => new THREE.Vector3(...j));
    const local = new THREE.Quaternion(), v = new THREE.Vector3(), t = new THREE.Quaternion();
    for (let f = 0; f < K.frames; f++) {
      for (let i = 0; i < nb; i++) {
        const at = (f * nb + i) * 7, up = this.head.parents[i];
        local.set(raw[at], raw[at + 1], raw[at + 2], raw[at + 3]).normalize();
        v.set(raw[at + 4], raw[at + 5], raw[at + 6]).divideScalar(8000);
        if (up < 0) { q[i].copy(local); p[i].copy(J[i]).add(v); } else { q[i].multiplyQuaternions(q[up], local); p[i].copy(J[i]).sub(J[up]).add(v).applyQuaternion(q[up]).add(p[up]); }
        v.copy(J[i]).applyQuaternion(q[i]).negate().add(p[i]); // the skin's own shift
        t.set(v.x, v.y, v.z, 0).multiply(q[i]);
        const o = (f * nb + i) * 8;
        out[o] = q[i].x; out[o + 1] = q[i].y; out[o + 2] = q[i].z; out[o + 3] = q[i].w;
        out[o + 4] = t.x / 2; out[o + 5] = t.y / 2; out[o + 6] = t.z / 2; out[o + 7] = t.w / 2;
      }
    }
    const map = new THREE.DataTexture(out, nb * 2, K.frames, THREE.RGBAFormat, THREE.FloatType);
    map.needsUpdate = true;
    map.rows = out; map.kind = kind;
    return map;
  }

  /** Fills `out` (a Vector4) with the two frames of a clip round cycle point u and how far between them. w is put to 0:
   *  set A.w after this to crossfade toward B. */
  frame(kind, name, u, out) {
    const c = this.kinds[kind].clips[name];
    const at = c.loop ? (u - Math.floor(u)) * c.frames : Math.min(1, Math.max(0, u)) * (c.frames - 1), i = Math.min(c.frames - 1, Math.floor(at));
    out.x = c.start + i; out.y = c.start + (c.loop ? (i + 1) % c.frames : Math.min(c.frames - 1, i + 1)); out.z = at - i; out.w = 0; // a new Vector4 has w 1, which would read all B
    return out;
  }

  /** Where a bone's joint is in frame `row`, in the animal's own space (the head, a hoof: for sounds, dust, ground). */
  place(map, row, bone, out) {
    const i = this.bones.indexOf(bone), o = (row * this.bones.length + i) * 8, r = map.rows, j = this.kinds[map.kind].joints[i];
    const x = r[o], y = r[o + 1], z = r[o + 2], w = r[o + 3], a = r[o + 4], b = r[o + 5], c = r[o + 6], d = r[o + 7];
    out.set(j[0], j[1], j[2]).applyQuaternion(TURN.set(x, y, z, w));
    out.x += 2 * (w * a - d * x + y * c - z * b); out.y += 2 * (w * b - d * y + z * a - x * c); out.z += 2 * (w * c - d * z + x * b - y * a);
    return out;
  }
}
const TURN = new THREE.Quaternion();

/**
 * The vertex shader's skinning, to build a positionNode from (it starts from positionGeometry, so on an InstancedMesh
 * it replaces the instance matrix, as in herd.js: add each one's place and heading yourself). A and B are vec4 nodes per instance, filled with
 * model.frame(): the pose is A's, crossfaded toward B's by A.w. Returns the posed point in the animal's own space and
 * leaves the turned normal in normalLocal, so turn both by the heading together. `cheap` (for the far bodies) takes
 * the nearer frame of A only: 8 texture reads a point against 32.
 */
export const cattleSkin = (poses, A, B, cheap = false) => Fn(() => {
  const ids = attribute('skinIndex', 'vec4'), weights = attribute('skinWeight', 'vec4');
  const real = vec4(0).toVar(), dual = vec4(0).toVar();
  const add = (i, row, weight) => {
    const x = int(i).mul(2), q = textureLoad(poses, ivec2(x, int(row))), d = textureLoad(poses, ivec2(x.add(1), int(row)));
    const w = select(dot(q, real).lessThan(0), weight.negate(), weight).toVar(); // the short way round, judged once
    real.addAssign(q.mul(w));
    dual.addAssign(d.mul(w));
  };
  for (const c of ['x', 'y', 'z', 'w']) {
    const i = ids[c], w = weights[c];
    if (cheap) add(i, select(A.z.lessThan(0.5), A.x, A.y), w);
    else {
      add(i, A.x, w.mul(float(1).sub(A.z)).mul(float(1).sub(A.w)));
      add(i, A.y, w.mul(A.z).mul(float(1).sub(A.w)));
      add(i, B.x, w.mul(float(1).sub(B.z)).mul(A.w));
      add(i, B.y, w.mul(B.z).mul(A.w));
    }
  }
  const len = real.length(), r = real.div(len).toVar(), d = dual.div(len).toVar(), u = r.xyz;
  const turned = (v) => v.add(cross(u, cross(u, v).add(v.mul(r.w))).mul(2));
  normalLocal.assign(turned(normalGeometry).normalize());
  return turned(positionGeometry).add(u.mul(d.w.negate()).add(d.xyz.mul(r.w)).add(cross(u, d.xyz)).mul(2));
})();

// coats: 0 red and white (Hereford), 1 black and white (black baldy), 2 solid black (Angus), 3 tan and cream, 4 brindle
export const COATS = ['hereford', 'baldy', 'angus', 'tan', 'brindle'];

/** The two pictures every coat is made from. */
export function cattleMaps(loader = new THREE.TextureLoader()) {
  const get = (name, srgb) => { const t = loader.load(`textures/${name}.webp`); t.flipY = false; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { color: get('cattle', true), mask: get('cattle_mask', false) };
}

/** A colorNode (vec3) and roughnessNode for coat number `coat` (an int or float node, usually per instance). */
export function cattleCoat({ color, mask }, coat) {
  const c = texture(color, uv()), m = texture(mask, uv());
  const colorNode = Fn(() => {
    const out = c.rgb.toVar(), red = m.r, white = m.g;
    const k = float(coat).add(0.5).floor().toVar();
    const only = (n) => float(1).sub(k.sub(n).abs().min(1)); // 1 when this is the coat
    const grain = dot(c.rgb, vec3(0.3, 0.6, 0.1)).div(0.055); // the red hair's own light and dark
    const black = vec3(0.016, 0.013, 0.012).mul(grain), tan = vec3(0.36, 0.2, 0.085).mul(grain);
    out.assign(mix(out, black, red.mul(only(1).add(only(2)))));
    out.assign(mix(out, black.mul(dot(c.rgb, vec3(0.333)).mul(0.6).add(0.7)), white.mul(only(2))));
    out.assign(mix(out, tan, red.mul(only(3))));
    out.assign(mix(out, mix(vec3(0.17, 0.07, 0.03), vec3(0.022, 0.014, 0.01), m.b).mul(grain), red.mul(only(4))));
    return out;
  })();
  // wet nose and eyes, dry hair
  const roughnessNode = Fn(() => mix(float(0.86), float(0.28), m.b.mul(float(1).sub(m.r.add(m.g)).saturate())))();
  return { colorNode, roughnessNode };
}
