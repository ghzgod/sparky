/**
 * A dog's tongue: one soft strap, not a chain of parts. It lies in his lower jaw; as he pants it slides out over his front
 * teeth and his lip, grows broad at its end, and from there on it hangs by its own weight and swings with his head.
 * It is as wide and as long where it leaves the mouth as everywhere else, whatever way it goes.
 */
import * as THREE from 'three/webgpu';

const { clamp, lerp } = THREE.MathUtils, PI = Math.PI, SEC = 22, SEG = 14;
const soft = (x, a, b) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const V = () => new THREE.Vector3();

export class Tongue {
  /** bones: the skeleton by name, at rest. was: the mesh he was built with, which gives root, width and material. coat, teeth: what it has to get over. */
  constructor(bones, was, coat, teeth) {
    const jaw = bones.jaw, at = jaw.getWorldPosition(V()), box = new THREE.Box3().setFromBufferAttribute(was.geometry.getAttribute('position'));
    was.visible = false;
    this.root = V().set(0, (box.min.y + box.max.y) / 2, box.min.z).sub(at); this.half = (box.max.x - box.min.x) * 0.60; this.thick = Math.max(0.0026, (box.max.y - box.min.y) * 0.24); this.long = box.max.z - box.min.z;
    // the front of his lower jaw: how far out it comes, and how high its lip and its teeth stand
    let front = -9, crest = -9; const own = (mesh, use) => { const g = mesh.geometry, P = g.getAttribute('position'), I = g.getAttribute('skinIndex'), W = g.getAttribute('skinWeight'), n = mesh.skeleton.bones.findIndex((b) => b.name === 'jaw'); for (let i = 0; i < P.count; i++) { let w = 0; for (let c = 0; c < 4; c++) if (I.getComponent(i, c) === n) w += W.getComponent(i, c); if (w > 0.5 && Math.abs(P.getX(i)) < 0.010) use(P.getY(i) - at.y, P.getZ(i) - at.z); } };
    own(coat, (y, z) => { front = Math.max(front, z); });
    own(coat, (y, z) => { if (z > front - 0.010) crest = Math.max(crest, y); });
    if (teeth) own(teeth, (y, z) => { if (z > front - 0.035) crest = Math.max(crest, y); });
    this.lip = V().set(0, crest + this.thick + 0.0015, front - 0.003);
    this.way = Math.hypot(this.lip.y - this.root.y, this.lip.z - this.root.z); this.out = 0; this.side = 0.2; this.lean = 0; this.fall = 0;
    // the strap
    const n = SEC * SEG, uv = new Float32Array(n * 2), index = [];
    for (let i = 0; i < SEC; i++) for (let j = 0; j < SEG; j++) { uv.set([j / SEG, i / (SEC - 1)], (i * SEG + j) * 2); const k = (j + 1) % SEG; if (i < SEC - 1) index.push(i * SEG + j, i * SEG + k, (i + 1) * SEG + j, i * SEG + k, (i + 1) * SEG + k, (i + 1) * SEG + j); }
    for (let j = 1; j < SEG - 1; j++) index.push(0, j + 1, j, (SEC - 1) * SEG, (SEC - 1) * SEG + j, (SEC - 1) * SEG + j + 1);
    const g = new THREE.BufferGeometry(); this.P = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage); this.N = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.P); g.setAttribute('normal', this.N); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(index);
    this.mesh = new THREE.Mesh(g, was.material); this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.name = 'tongue'; jaw.add(this.mesh);
    this.down = V(); this.lay(0, 0, 0, 0, 0);
  }

  /**
   * open: his mouth, 0 to 1. out: how far his tongue is out. lap: into the water. down: which way is down, in his jaw's own frame.
   * nod, sway: how his head's moving swings it, radians. puff: -1 to 1 with each breath.
   */
  update(dt, { open, out, lap = 0, lick = 0, down, nod = 0, sway = 0, puff = 0 }) {
    this.mesh.visible = open > 0.03;
    this.out += (clamp(out, 0, 1) * soft(open, 0.12, 0.45) - this.out) * (1 - Math.exp(-dt * 14));
    if (!this.mesh.visible) return;
    if (this.out < 0.03 && Math.random() < 0.02) this.side = (Math.random() < 0.5 ? -1 : 1) * (0.12 + Math.random() * 0.22); // to one side or the other, as it happens to fall
    const hang = clamp(Math.atan2(-down.y, down.z), 0.35, 1.75), o = this.out;
    this.fall = lerp(clamp(hang + nod * 0.7, 0.3, 1.9), -0.75, lick); // licking, its end goes up over his lip instead
    this.lean = this.side * o + clamp(down.x, -0.6, 0.6) * 0.8 + sway * 0.8;
    this.lay(o, this.fall, this.lean, lap, puff);
  }

  lay(o, fall, lean, lap, puff) {
    const { root, lip, half, thick, way, P, N } = this, over = Math.max(o, lap), free = this.half * lerp(3.3, 3.8, lap) * over * (1 + 0.07 * puff * o), L = lerp(this.long, way + free, over), bend = half * 0.55;
    const rise = Math.atan2(lip.y - root.y, lip.z - root.z), flat = lerp(0.07, rise, over); // along the floor of his mouth, or up over his teeth
    let x = 0, y = root.y, z = root.z, s = 0; const ds = L / (SEC - 1);
    for (let i = 0; i < SEC; i++) {
      const u = i / (SEC - 1), past = soft(s, way - bend * 0.9, way + bend * 1.3) * over, tip = Math.max(0, (s - way) / Math.max(free, 0.01));
      const pitch = lerp(-flat - 0.16 * over * Math.cos(PI * clamp(s / way, 0, 1)), fall, past) + (lap * 1.1 - 0.30 * o) * soft(tip, 0.45, 1) * past, yaw = lean * past;
      const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), T = [sy * cp, -sp, cy * cp], U = [sy * sp, cp, cy * sp], X = [cy, 0, -sy]; // along it, up from it, across it
      const wide = half * lerp(0.92, 1.16, soft(u, 0.35, 0.8) * o) * Math.sqrt(Math.max(1 - Math.max(0, (u - 0.80) / 0.202) ** 2, 0.004)), deep = thick * Math.sqrt(Math.max(1 - Math.max(0, (u - 0.86) / 0.142) ** 2, 0.03)), cup = wide * (0.10 + 0.16 * o * (1 - past)), groove = thick * 0.55 * (1 - soft(u, 0.8, 0.98));
      for (let j = 0; j < SEG; j++) {
        const a = (j / SEG) * 2 * PI, ca = Math.cos(a), sa = Math.sin(a), g = Math.exp(-((ca / 0.24) ** 2)), across = wide * ca, up = deep * sa + cup * ca * ca - (sa > 0 ? groove * g : 0), k = (i * SEG + j) * 3;
        P.array[k] = x + X[0] * across + U[0] * up; P.array[k + 1] = y + X[1] * across + U[1] * up; P.array[k + 2] = z + X[2] * across + U[2] * up;
        // it faces up or down but for its thin edges, tipped in toward the groove and the cup
        const nu = sa / Math.max(deep, 1e-4), na = ca / Math.max(wide, 1e-4) - (sa > 0 ? 1 : -1) * (2 * cup * ca) / Math.max(wide * deep, 1e-6) * Math.abs(sa) + (sa > 0 ? -(groove * 2 * ca * g) / (0.0576 * wide * deep) * sa : 0), nt = Math.max(0, (u - 0.86) / 0.14) ** 3 / Math.max(deep, 1e-4), n = 1 / Math.hypot(nu, na, nt);
        for (let c = 0; c < 3; c++) N.array[k + c] = (U[c] * nu + X[c] * na + T[c] * nt) * n;
      }
      x += T[0] * ds; y += T[1] * ds; z += T[2] * ds; s += ds;
    }
    P.needsUpdate = N.needsUpdate = true;
  }
}
