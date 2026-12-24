/** A name tag without its collar: long hair hides the strap, and what shows is the tag, hung at the throat and lying on the chest hair by its own weight. */
import * as THREE from 'three/webgpu';
import { normalize, positionLocal } from 'three/tsl';
import { eyeAt } from '../horse/materials.js';

const V = () => new THREE.Vector3(), a = V(), b = V(), c = V(), d = V(), x = V(), y = V(), z = V(), back = new THREE.Quaternion(), m = new THREE.Matrix4(), G = 9.81;

/** Two lobes and a point, `r` from the middle to the side. */
function heart(r) {
  const s = new THREE.Shape(); s.moveTo(0, -1.02 * r); s.bezierCurveTo(-0.45 * r, -0.72 * r, -1.02 * r, -0.30 * r, -1.0 * r, 0.22 * r); s.bezierCurveTo(-0.98 * r, 0.86 * r, -0.24 * r, 0.96 * r, 0, 0.50 * r);
  s.bezierCurveTo(0.24 * r, 0.96 * r, 0.98 * r, 0.86 * r, 1.0 * r, 0.22 * r); s.bezierCurveTo(1.02 * r, -0.30 * r, 0.45 * r, -0.72 * r, 0, -1.02 * r);
  return s;
}

export class Tag {
  /** coat: his skin, at rest. from, to: the heights the throat and chest reach over. at: the height it hangs from. deep: how far the hair stands off the skin there. r: half as wide as it is. */
  constructor(coat, { from, to, at, deep, r, color, size = 1 }) {
    Object.assign(this, { deep, r, size, bob: r * 1.75 });
    // the line down the middle of his throat, a point every centimeter or two
    const P = coat.geometry.attributes.position, I = coat.geometry.attributes.skinIndex, W = coat.geometry.attributes.skinWeight, n = 9, best = Array(n).fill(-1);
    for (let i = 0; i < P.count; i++) {
      if (Math.abs(P.getX(i)) > 0.012) continue;
      const k = Math.round((P.getY(i) - from) / (to - from) * (n - 1));
      if (k >= 0 && k < n && (best[k] < 0 || P.getZ(i) > P.getZ(best[k]))) best[k] = i;
    }
    this.line = best.filter((i) => i >= 0).map((i) => ({ rest: V().set(0, P.getY(i), P.getZ(i)), on: [0, 1, 2, 3].map((k) => [coat.skeleton.bones[I.getComponent(i, k)].name, W.getComponent(i, k)]).filter((w) => w[1] > 0.01), p: V() }));
    this.k = this.line.reduce((k, l, i, all) => (Math.abs(l.rest.y - at) < Math.abs(all[k].rest.y - at) ? i : k), 0);
    this.group = new THREE.Group(); this.ball = V(); this.old = V(); this.was = V(); this.fresh = true;
    const steel = new THREE.MeshStandardNodeMaterial({ color: 0xc9ccd0, roughness: 0.3, metalness: 0.9 }), paint = new THREE.MeshStandardNodeMaterial({ color, roughness: 0.7 });
    for (const mat of [steel, paint]) mat.positionNode = positionLocal.add(normalize(eyeAt().sub(positionLocal)).mul(deep * 0.42)); // it lies in the hair, and the loose ends in front of it part
    const put = (g, mat) => { const o = new THREE.Mesh(g, mat); o.frustumCulled = false; o.receiveShadow = true; this.group.add(o); return o; }, how = (t) => ({ depth: t, bevelSize: r * 0.05, bevelThickness: r * 0.05, bevelSegments: 2, curveSegments: 14 });
    put(new THREE.ExtrudeGeometry(heart(r), how(r * 0.07)).translate(0, -this.bob, 0), steel);
    this.band = put(new THREE.ExtrudeGeometry(heart(r * 0.86), how(r * 0.05)).translate(0, -this.bob, r * 0.06), paint); this.band.castShadow = true;
    put(new THREE.TorusGeometry(r * 0.30, r * 0.055, 8, 20).rotateY(1.1).translate(0, -r * 0.95, r * 0.05), steel);
  }

  shift(dx, dz) { for (const p of [this.ball, this.old, this.was]) { p.x += dx; p.z += dz; } }

  update(dt, body) {
    const { line, ball, old, bob, deep } = this, root = body.root;
    for (const l of line) { l.p.set(0, 0, 0); let w = 0; for (const [n, f] of l.on) { if (!body.q[n]) continue; l.p.addScaledVector(a.copy(l.rest).sub(body.rest[n]).applyQuaternion(body.q[n]).add(body.p[n]), f); w += f; } l.p.divideScalar(w || 1); }
    // out from the throat, square to its line: the lie of the whole chest, since the hair evens out the folds under it
    const out = (i, to) => { const lo = line[Math.max(0, Math.min(i, this.k) - 3)].p, hi = line[Math.min(line.length - 1, i + 1, this.k + 1)].p; x.set(1, 0, 0).applyQuaternion(body.q.chest); return to.crossVectors(x, a.copy(hi).sub(lo)).normalize(); };
    const hook = this.hook ??= V(); hook.copy(line[this.k].p).addScaledVector(out(this.k, z), deep * 0.8);
    const world = (this.w ??= V()).copy(hook).applyQuaternion(root.quaternion).add(root.position);
    if (body.fresh || this.fresh || this.was.distanceTo(world) > 1) { ball.copy(world); ball.y -= bob; old.copy(ball); this.was.copy(world); this.fresh = false; }
    const n = Math.max(1, Math.ceil(dt / 0.006)), h = dt / n; back.copy(root.quaternion).invert();
    for (let s = 1; s <= n && dt > 0; s++) {
      d.copy(this.was).lerp(world, s / n);
      c.copy(ball).sub(old).multiplyScalar(0.985); old.copy(ball); ball.add(c); ball.y -= G / this.size * h * h;
      for (let r = 0; r < 2; r++) {
        ball.sub(d).setLength(bob).add(d);
        b.copy(ball).sub(root.position).applyQuaternion(back); let near = 0, least = 9;
        for (let i = 0; i < line.length; i++) { const e = line[i].p.distanceToSquared(b); if (e < least) { least = e; near = i; } }
        const under = b.sub(line[near].p).dot(out(near, c)) - deep; if (under < 0) ball.addScaledVector(c.applyQuaternion(root.quaternion), -under); // the hair holds it up
        ball.y = Math.max(ball.y, body.ground(ball.x, ball.z) + this.r * 0.3);
      }
    }
    this.was.copy(world);
    y.copy(world).sub(ball).applyQuaternion(back).normalize(); x.set(1, 0, 0).applyQuaternion(body.q.chest); x.addScaledVector(y, -x.dot(y)).normalize(); z.crossVectors(x, y); // flat to his chest, whichever way his throat points
    this.group.position.copy(hook); this.group.quaternion.setFromRotationMatrix(m.makeBasis(x, y, z));
  }
}
