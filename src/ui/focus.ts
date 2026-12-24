// Navigation dans les menus à la manette (et aux flèches du clavier) : un seul gestionnaire pour
// toutes les pages. Il déplace le focus vers l'élément le plus proche dans la direction demandée.
import type { Input } from '../input/input';

export type Dir = 'up' | 'down' | 'left' | 'right';
export interface Box { left: number; top: number; right: number; bottom: number }

/** Index de la meilleure cible dans une direction, ou -1. */
export function nearest(from: Box, boxes: Box[], dir: Dir): number {
  const cx = (from.left + from.right) / 2, cy = (from.top + from.bottom) / 2;
  let best = -1, score = Infinity;
  boxes.forEach((b, i) => {
    const bx = (b.left + b.right) / 2, by = (b.top + b.bottom) / 2, vert = dir === 'up' || dir === 'down', sign = dir === 'down' || dir === 'right' ? 1 : -1;
    const main = (vert ? by - cy : bx - cx) * sign;
    if (main < 4) return;
    // distance entre bords, et décalage nul si les deux éléments se font face
    const gap = Math.max(0, vert ? (sign > 0 ? b.top - from.bottom : from.top - b.bottom) : sign > 0 ? b.left - from.right : from.left - b.right);
    const off = vert ? Math.max(0, b.left - from.right, from.left - b.right) : Math.max(0, b.top - from.bottom, from.top - b.bottom);
    if (!vert && off > 0) return; // à gauche ou à droite : rester sur la même ligne
    const s = gap + off * 2.2 + Math.abs(vert ? bx - cx : by - cy) * 0.12 + main * 0.02;
    if (s < score) { score = s; best = i; }
  });
  return best;
}

const SEL = 'button:not([disabled]), input:not([disabled]):not([type=file]), summary, [tabindex="0"]';
const shown = (e: HTMLElement) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';

export class Focus {
  /** Donne la page active, ou null pendant une partie. */
  root: () => HTMLElement | null = () => null;
  /** Peut prendre un bouton avant la navigation (salon, assistant…). Vrai : le bouton est consommé. */
  intercept: (dev: string, button: number) => boolean = () => false;
  editText: (field: HTMLInputElement) => void = () => {};
  sound: (kind: 'move' | 'ok' | 'back') => void = () => {};
  private hold = new Map<string, { dir: Dir; at: number; n: number }>();

  constructor(private input: Input) {
    addEventListener('keydown', (e) => {
      const root = this.root(); if (!root) return;
      const t = e.target as HTMLInputElement, text = t.tagName === 'INPUT' && t.type === 'text', range = t.tagName === 'INPUT' && t.type === 'range';
      const dir = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string, Dir>)[e.key];
      if (dir && !(range && (dir === 'left' || dir === 'right')) && !(text && (dir === 'left' || dir === 'right'))) { e.preventDefault(); this.setPad(true); this.go(root, dir); }
      else if (e.key === 'Escape') { e.preventDefault(); this.back(root); this.input.tap.delete('Escape'); }
    });
    addEventListener('pointerdown', () => this.setPad(false));
  }
  private setPad(on: boolean) { document.body.dataset.nav = on ? 'pad' : 'mouse'; }
  list(root: HTMLElement) { return [...root.querySelectorAll<HTMLElement>(SEL)].filter(shown); }
  current(root: HTMLElement): HTMLElement | null { const a = document.activeElement as HTMLElement | null; return a && a !== document.body && root.contains(a) && shown(a) ? a : null; }
  focus(e: HTMLElement) { e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  /** Premier élément utile d'une page : le choix en cours, sinon le bouton principal. */
  start(root: HTMLElement) {
    const l = this.list(root), e = root.querySelector<HTMLElement>('[data-first]') ?? l.find((q) => q.classList.contains('go')) ?? l[0];
    if (e && shown(e)) this.focus(e);
  }
  go(root: HTMLElement, dir: Dir) {
    const cur = this.current(root); if (!cur) { this.start(root); return; }
    if (cur instanceof HTMLInputElement && cur.type === 'range' && (dir === 'left' || dir === 'right')) {
      if (dir === 'right') cur.stepUp(); else cur.stepDown(); cur.dispatchEvent(new Event('input', { bubbles: true })); return;
    }
    const all = this.list(root).filter((e) => e !== cur), i = nearest(cur.getBoundingClientRect(), all.map((e) => e.getBoundingClientRect()), dir);
    if (i >= 0) { this.focus(all[i]!); this.sound('move'); }
    else { const p = cur.closest<HTMLElement>('.panel'); p?.scrollBy({ top: dir === 'down' ? 120 : dir === 'up' ? -120 : 0 }); }
  }
  ok(root: HTMLElement) {
    const cur = this.current(root); if (!cur) { this.start(root); return; }
    this.sound('ok');
    if (cur instanceof HTMLInputElement && cur.type === 'text') this.editText(cur); else cur.click();
  }
  back(root: HTMLElement) { const b = [...root.querySelectorAll<HTMLElement>('[data-back]')].find(shown); if (b) { this.sound('back'); b.click(); } }
  private tab(root: HTMLElement, d: number) {
    const tabs = [...root.querySelectorAll<HTMLElement>('[role=tab]')].filter(shown); if (!tabs.length) return;
    const i = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true'), t = tabs[(i + d + tabs.length) % tabs.length]!; const name = t.textContent;
    t.click(); const again = [...root.querySelectorAll<HTMLElement>('[role=tab]')].find((q) => q.textContent === name); if (again) this.focus(again);
  }

  /** Une fois par image, après input.poll(). */
  update(t: number) {
    const root = this.root();
    for (const p of this.input.pads()) {
      const d = p.dev;
      for (let i = 0; i < 17; i++) if (this.input.hitButton(d, i) && this.intercept(d, i)) this.input.eat(d, i);
      if (!root) { this.hold.delete(d); continue; }
      const hit = (i: number) => { const h = this.input.hitButton(d, i); if (h) { this.input.eat(d, i); this.setPad(true); } return h; };
      const live = this.root(); if (live !== root) return; // la page vient de changer
      if (hit(0)) { this.ok(root); return; }
      if (hit(1)) { this.back(root); return; }
      if (hit(9)) { const s = root.querySelector<HTMLElement>('[data-start]'); if (s && shown(s) && !(s as HTMLButtonElement).disabled) s.click(); return; }
      if (hit(4)) this.tab(root, -1); if (hit(5)) this.tab(root, 1);
      if (Math.abs(p.ry) > 0.2) (this.current(root)?.closest('.panel') ?? root.querySelector('.panel'))?.scrollBy({ top: p.ry * 16 });
      const dir: Dir | null = p.buttons[12]! > 0.5 || p.ly < -0.55 ? 'up' : p.buttons[13]! > 0.5 || p.ly > 0.55 ? 'down' : p.buttons[14]! > 0.5 || p.lx < -0.55 ? 'left' : p.buttons[15]! > 0.5 || p.lx > 0.55 ? 'right' : null;
      const h = this.hold.get(d);
      if (!dir) this.hold.delete(d);
      else if (!h || h.dir !== dir) { this.setPad(true); this.go(root, dir); this.hold.set(d, { dir, at: t + 380, n: 0 }); }
      else if (++h.n > 5 && t > h.at) { this.go(root, dir); h.at = t + 110; } // jamais de répétition sur un appui bref, même si l’image rame
    }
  }
}
