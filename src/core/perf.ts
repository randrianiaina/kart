// Compteur d'images par seconde : moyenne, creux (1 % des images les plus lentes) et charge de dessin.
import { load, save } from './storage';

export function stats(ms: readonly number[]) {
  if (!ms.length) return { fps: 0, low: 0 };
  const total = ms.reduce((a, b) => a + b, 0), worst = [...ms].sort((a, b) => b - a).slice(0, Math.max(1, Math.round(ms.length / 100)));
  return { fps: 1000 / (total / ms.length), low: 1000 / (worst.reduce((a, b) => a + b, 0) / worst.length) };
}

export class Perf {
  on = load('tr-fps', false);
  private ms: number[] = []; private last = 0; private shown = 0;
  readonly el = Object.assign(document.createElement('div'), { id: 'fps', hidden: !this.on });
  constructor() { document.body.append(this.el); }
  toggle(on: boolean) { this.on = on; this.el.hidden = !on; save('tr-fps', on); }
  frame(t: number, info: { calls: number; triangles: number }) {
    if (this.last) { this.ms.push(t - this.last); if (this.ms.length > 300) this.ms.shift(); }
    this.last = t;
    if (!this.on || t - this.shown < 500) return;
    this.shown = t; const s = stats(this.ms);
    this.el.textContent = `${s.fps.toFixed(0)} i/s · creux ${s.low.toFixed(0)} · ${info.calls} appels · ${(info.triangles / 1000).toFixed(0)} k triangles`;
  }
  /** i/s moyen des 2 dernières secondes environ */
  recent() { return stats(this.ms.slice(-90)).fps; }
}
