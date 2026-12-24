// Simulation à pas fixe (60 Hz) et affichage interpolé : fluide aussi sur un écran à 120 ou 144 Hz.
export const STEP = 1 / 60;

export class FixedStep {
  private acc = 0;
  constructor(private readonly max = 4) {}
  /** Avance de dt secondes ; appelle step() autant de fois que nécessaire. Renvoie alpha dans [0, 1[. */
  advance(dt: number, step: (h: number) => void): number {
    this.acc += Math.max(0, dt);
    let n = 0;
    while (this.acc >= STEP - 1e-9 && n < this.max) { step(STEP); this.acc -= STEP; n++; }
    if (n >= this.max && this.acc >= STEP) this.acc = 0; // l'appareil ne suit pas : on ralentit plutôt que d'accumuler
    this.acc = Math.max(0, this.acc);
    return Math.min(0.999, this.acc / STEP);
  }
  reset() { this.acc = 0; }
}

type Body = Record<string, unknown>;
const LINEAR = ['x', 'y', 'z', 'wheel'] as const, ANGLES = ['yaw', 'face', 'hv'] as const;
const JUMP = 3; // au-delà (téléportation, remise en jeu) on n'interpole pas

/** Montre des corps entre leurs deux derniers pas, puis remet les vraies valeurs. */
export class Interpolator {
  private prev = new Map<Body, Record<string, number>>();
  private real = new Map<Body, Record<string, number>>();
  /** À appeler juste avant chaque pas. */
  capture(bodies: Iterable<Body>) {
    for (const b of bodies) {
      const s = this.prev.get(b) ?? {};
      for (const k of [...LINEAR, ...ANGLES]) { const v = b[k]; if (typeof v === 'number') s[k] = v; else delete s[k]; }
      this.prev.set(b, s);
    }
  }
  apply(bodies: Iterable<Body>, alpha: number) {
    this.real.clear();
    for (const b of bodies) {
      const p = this.prev.get(b); if (!p) continue;
      const x = b.x as number, z = (b.z as number | undefined) ?? 0;
      if (Math.abs(x - (p.x ?? x)) + Math.abs(z - (p.z ?? z)) > JUMP) continue;
      const keep: Record<string, number> = {};
      for (const k of LINEAR) if (p[k] !== undefined && typeof b[k] === 'number') { const v = b[k] as number; keep[k] = v; b[k] = p[k]! + (v - p[k]!) * alpha; }
      for (const k of ANGLES) if (p[k] !== undefined && typeof b[k] === 'number') { const v = b[k] as number, d = v - p[k]!; keep[k] = v; b[k] = p[k]! + Math.atan2(Math.sin(d), Math.cos(d)) * alpha; }
      this.real.set(b, keep);
    }
  }
  restore() { for (const [b, k] of this.real) Object.assign(b, k); this.real.clear(); }
  clear() { this.prev.clear(); this.real.clear(); }
}
