// Manettes dont le navigateur ne connaît pas la disposition : un profil dit où se trouve chaque bouton.
export type Spec = { k: 'b'; i: number } | { k: 'a'; i: number; rest: number; dir: 1 | -1 } | { k: 'h'; i: number; v: number };
/** buttons : les 17 boutons standard ; axes : gauche x, gauche y, droit x, droit y (sens positif = droite, bas) */
export interface Profile { buttons: (Spec | null)[]; axes: (Spec | null)[] }
export interface Raw { buttons: number[]; axes: number[] }

export function readSpec(s: Spec | null | undefined, r: Raw): number {
  if (!s) return 0;
  if (s.k === 'b') return r.buttons[s.i] ?? 0;
  const v = r.axes[s.i] ?? 0;
  if (s.k === 'h') return Math.abs(v - s.v) < 0.12 ? 1 : 0; // croix directionnelle codée sur un seul axe
  const span = s.dir > 0 ? 1 - s.rest : 1 + s.rest;
  return Math.max(0, Math.min(1, ((v - s.rest) * s.dir) / Math.max(0.2, span)));
}
/** axe signé, pour un stick */
export function readAxis(s: Spec | null | undefined, r: Raw): number {
  if (!s || s.k !== 'a') return readSpec(s, r);
  return Math.max(-1, Math.min(1, ((r.axes[s.i] ?? 0) - s.rest) * s.dir));
}
/** Ce qui a bougé entre le repos et maintenant, ou null. */
export function detect(rest: Raw, now: Raw): Spec | null {
  for (let i = 0; i < now.buttons.length; i++) if (now.buttons[i]! > 0.6 && (rest.buttons[i] ?? 0) < 0.4) return { k: 'b', i };
  let best: Spec | null = null, far = 0.55;
  for (let i = 0; i < now.axes.length; i++) {
    const a = rest.axes[i] ?? 0, b = now.axes[i]!, d = Math.abs(b - a);
    if (d <= far) continue;
    far = d; best = Math.abs(a) > 1.05 ? { k: 'h', i, v: b } : { k: 'a', i, rest: a, dir: b > a ? 1 : -1 };
  }
  return best;
}
export const sameSpec = (a: Spec | null, b: Spec | null) => !!a && !!b && a.k === b.k && a.i === b.i && (a.k !== 'a' || a.dir === (b as typeof a).dir) && (a.k !== 'h' || Math.abs(a.v - (b as typeof a).v) < 0.12);
