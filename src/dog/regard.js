/**
 * Whose eyes he looks into. A dog reads faces: the horse's, hers, the other dog's. Whenever what he is doing leaves his
 * eyes free, standing or at a run, he looks from one to the next and ahead of him in between, and who is looked at looks back.
 */
const R = Math.random, near = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const FAR = { horse: 16, person: 10, other: 11 }, LIKES = { horse: 1, person: 1.1, other: 1.2 };

export class Regard {
  /** dog: a Dog. faces: { horse, person, other }, each (out) => out set to the middle between those eyes, or null while they are not to be seen. */
  constructor(dog, faces) { this.dog = dog; this.faces = faces; this.at = null; this.t = R() * 2; this.asked = null; this.other = null; this.met = 0; }

  /** Those eyes now, or null. */
  eyes(who, out) { return this.faces[who]?.(out) ?? null; }

  /** How far to his side they are, or null if he would have to turn round for them. */
  side(p, most = 1.75) {
    const { place, body } = this.dog, dx = p.x - place.x, dz = p.z - place.z, a = near(Math.atan2(dx, dz) - body.yaw);
    return Math.abs(a) < most ? a : null;
  }

  /** The other one has just looked at him. */
  ask(who) { if (!this.at && R() < 0.8) { this.asked = who; this.t = Math.min(this.t, 0.12 + R() * 0.3); } else if (this.at === who) this.t = Math.max(this.t, 0.9 + R()); }

  pick(out) {
    const { dog } = this, fast = dog.speed > 3; let sum = 0, got = null;
    if (this.asked) { const who = this.asked; this.asked = null; const p = this.eyes(who, out); if (p && this.side(p) !== null) return who; }
    for (const who of ['horse', 'person', 'other']) {
      const p = this.eyes(who, out); if (!p) continue;
      const far = Math.hypot(p.x - dog.place.x, p.z - dog.place.z), a = this.side(p, fast ? 1.6 : 1.75); if (far > FAR[who] || far < 0.25 || a === null) continue;
      const w = LIKES[who] * (1.3 - Math.abs(a) / 1.75) * (1 - 0.6 * far / FAR[who]) * (who === this.last ? 0.45 : 1); sum += w; if (R() * sum < w) got = who;
    }
    return got;
  }

  update(dt) {
    const { dog } = this, b = dog.body, fast = dog.speed > 3;
    // his eyes are taken: something else has them, his nose is down, or he is off his feet
    if (b.look || b.nose !== null || b.pose === 'belly' || b.shake > 0.05 || b.grip || b.squint > 0.6 || dog.slept > 6 || dog.clock < dog.gaze) { this.at = null; this.t = Math.max(this.t, 0.3); return; }
    this.t -= dt;
    if (this.t < 0) {
      this.at = this.at && !this.asked ? null : this.pick(dog.eyed);
      this.t = this.at ? (fast ? 0.8 + R() * 1.1 : 1.6 + R() * 2.4) : (fast ? 0.7 + R() * 1.3 : 0.5 + R() * 1.8); // at a run he glances, and minds his way in between
      if (this.at) { this.last = this.at; if (this.at === 'other') this.other?.ask('other'); }
    }
    if (!this.at) return;
    const p = this.eyes(this.at, dog.eyed);
    if (!p || this.side(p, 2) === null) { this.at = null; this.t = 0.3; return; }
    b.look = p;
  }
}
