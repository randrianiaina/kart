// Claviers, écran tactile et manettes (USB ou Bluetooth, par l'API Gamepad du navigateur).
import { load, save } from '../core/storage';
import { ACTIONS, buttonFor, mapPad, rebind, type Binds, type ModeId, type Pad, type State } from './actions';
import { radial } from './deadzone';
import { glyph, modelOf, type Model } from './model';
import { readAxis, readSpec, type Profile, type Raw } from './profile';

const KB: Record<string, Record<string, string[]>> = {
  kb1: { left: ['KeyA', 'KeyQ'], right: ['KeyD'], up: ['KeyW', 'KeyZ'], down: ['KeyS'], a: ['Space'], b: ['ShiftLeft'], c: ['KeyE'], start: ['Escape'], camL: ['KeyJ'], camR: ['KeyL'], view: ['KeyV'], horn: ['KeyH'] },
  kb2: { left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], a: ['Enter', 'Numpad0'], b: ['ShiftRight', 'ControlRight'], c: ['Slash', 'Numpad1', 'Period'], view: ['KeyO'], start: ['Backspace'] },
};
const KEY_LABEL: Record<string, string> = { kb1: 'Clavier (ZQSD / WASD)', kb2: 'Clavier (flèches)', touch: 'Écran tactile' };
const KB2_KEYS: Record<string, string> = { Espace: 'Entrée', E: ': ou /', Maj: 'Maj droite', S: '↓', V: 'O', 'E + direction': ': + direction', 'Maj + E': 'Maj droite + :' };
const NONE = (): State => ({ x: 0, y: 0, a: false, b: false, c: false, start: false });

export interface VPad extends Pad { index: number; dev: string; id: string; model: Model; known: boolean }
export interface PadOptions { dead: number; rumble: boolean }

export class Input {
  mode: ModeId = 'hub';
  readonly down = new Set<string>();
  readonly tap = new Set<string>(); // touches enfoncées depuis la dernière image : un appui bref n'est jamais perdu
  touch = { ...NONE(), cx: 0, cy: 0, active: false };
  options = load<PadOptions>('tr-pad', { dead: 0.16, rumble: true });
  binds = load<Binds>('tr-binds', {});
  profiles = load<Record<string, Profile>>('tr-pad-profiles', {});
  lastDev = '';
  onPads: () => void = () => {};
  private prev = new Map<string, number[]>();
  private edge = new Map<string, Set<number>>();
  private blocked = new Set<string>();
  private vpads: VPad[] = [];

  constructor() {
    addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text'))) return;
      this.down.add(e.code); if (!e.repeat) this.tap.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
      this.lastDev = Object.values(KB.kb2!).flat().includes(e.code) ? 'kb2' : 'kb1';
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    addEventListener('gamepadconnected', () => { this.poll(); this.onPads(); });
    addEventListener('gamepaddisconnected', () => { this.poll(); this.onPads(); });
  }

  /* ---------- manettes ---------- */
  raws(): Gamepad[] { return Array.from(navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p && p.connected !== false); }
  static raw(p: Gamepad): Raw { return { buttons: p.buttons.map((b) => Math.max(b.value, b.pressed ? 1 : 0)), axes: [...p.axes] }; }
  private virtual(p: Gamepad): VPad {
    const raw = Input.raw(p), prof = this.profiles[p.id], base = { index: p.index, dev: 'gp' + p.index, id: p.id, model: modelOf(p.id) };
    const buttons = Array.from({ length: 17 }, (_, i) => (prof ? readSpec(prof.buttons[i], raw) : raw.buttons[i] ?? 0));
    const ax = (i: number) => (prof ? readAxis(prof.axes[i], raw) : raw.axes[i] ?? 0);
    const [lx, ly] = radial(ax(0), ax(1), this.options.dead), [rx, ry] = radial(ax(2), ax(3), this.options.dead);
    return { ...base, buttons, lx, ly, rx, ry, known: !!prof || p.mapping === 'standard' };
  }
  pads(): VPad[] { return this.vpads; }
  pad(dev: string) { return this.vpads.find((p) => p.dev === dev); }

  /** Une fois par image, avant tout le reste : lit les manettes et repère les boutons qui viennent d'être pressés. */
  poll() {
    this.vpads = this.raws().map((p) => this.virtual(p));
    this.edge.clear();
    for (const p of this.vpads) {
      const was = this.prev.get(p.dev) ?? [], set = new Set<number>();
      p.buttons.forEach((v, i) => { if (v > 0.5 && !((was[i] ?? 0) > 0.5)) set.add(i); });
      if (set.size || Math.hypot(p.lx, p.ly) > 0.5) this.lastDev = p.dev;
      if (this.blocked.has(p.dev)) { if (p.buttons.some((v) => v > 0.5)) set.clear(); else this.blocked.delete(p.dev); }
      this.edge.set(p.dev, set); this.prev.set(p.dev, p.buttons);
    }
  }
  endFrame() { this.tap.clear(); }
  /** Le bouton vient-il d'être pressé sur cette manette ? */
  hitButton(dev: string, i: number) { return this.edge.get(dev)?.has(i) ?? false; }
  eat(dev: string, i: number) { this.edge.get(dev)?.delete(i); }
  /** Ignore les boutons encore enfoncés jusqu'à ce qu'ils soient relâchés (à la fermeture d'un menu). */
  hold() { for (const p of this.vpads) if (p.buttons.some((v) => v > 0.35)) this.blocked.add(p.dev); this.tap.clear(); this.down.clear(); }

  /* ---------- lecture par appareil ---------- */
  devices(): string[] { return ['kb1', 'kb2', ...(this.touch.active ? ['touch'] : []), ...this.vpads.map((p) => p.dev)]; }
  present(dev: string) { return !dev.startsWith('gp') || !!this.pad(dev); }
  label(dev: string): string {
    const p = this.pad(dev); if (!p) return KEY_LABEL[dev] ?? 'Manette débranchée';
    return `Manette ${p.index + 1} · ${p.id.replace(/\(.*?\)/g, '').trim().slice(0, 26) || 'sans nom'}`;
  }
  read(dev: string | null): State {
    if (!dev) return NONE();
    if (dev === 'any') return this.merge();
    if (dev === 'touch') return { ...this.touch };
    const k = KB[dev];
    if (k) {
      const has = (n: string) => !!k[n]?.some((c) => this.down.has(c) || this.tap.has(c));
      return { x: +has('right') - +has('left'), y: +has('down') - +has('up'), a: has('a'), b: has('b'), c: has('c'), start: has('start'), view: has('view'), horn: has('horn'), cx: +has('camR') - +has('camL') };
    }
    const p = this.pad(dev);
    return !p || this.blocked.has(dev) ? NONE() : mapPad(this.mode, this.binds, p);
  }
  // un seul joueur : tous les appareils à la fois
  private merge(): State {
    const o: State = { ...NONE(), cx: 0, cy: 0 };
    for (const d of this.devices()) {
      const s = this.read(d); o.x += s.x; o.y += s.y; o.cx! += s.cx ?? 0; o.cy! += s.cy ?? 0;
      o.a ||= s.a; o.b ||= s.b; o.c ||= s.c; o.start ||= s.start; o.view ||= s.view; o.horn ||= s.horn; o.kick ||= s.kick; o.special ||= s.special;
      if (s.pad) { o.gas = Math.max(o.gas ?? 0, s.gas ?? 0); o.lt = Math.max(o.lt ?? 0, s.lt ?? 0); o.a0 ||= s.a0; o.b0 ||= s.b0; o.pad ||= (s.gas ?? 0) > 0.03 || (s.lt ?? 0) > 0.03 || !!s.b0 || Math.abs(s.x) > 0.05; }
    }
    o.x = Math.max(-1, Math.min(1, o.x)); o.y = Math.max(-1, Math.min(1, o.y)); return o;
  }
  /** Début (pause) ou vue : vrai une seule fois par appui. */
  hit(dev: string | null, key: 'start' | 'view'): boolean {
    if (!dev) return false;
    if (dev === 'any') return this.devices().some((d) => this.hit(d, key));
    if (dev === 'touch') { const now = !!this.touch[key], id = 'touch' + key, was = (this.prev.get(id)?.[0] ?? 0) > 0; this.prev.set(id, [now ? 1 : 0]); return now && !was; }
    if (KB[dev]) return !!KB[dev]![key]?.some((c) => this.tap.has(c));
    return this.hitButton(dev, key === 'start' ? 9 : buttonFor(this.binds, 'kart', 'view'));
  }

  /* ---------- réglages ---------- */
  setOptions(o: Partial<PadOptions>) { this.options = { ...this.options, ...o }; save('tr-pad', this.options); }
  rebind(mode: ModeId, action: string, button: number) { this.binds = rebind(this.binds, mode, action, button); save('tr-binds', this.binds); }
  resetBinds(mode: ModeId) { const { [mode]: _, ...rest } = this.binds; this.binds = rest; save('tr-binds', rest); }
  setProfile(id: string, p: Profile | null) { if (p) this.profiles[id] = p; else delete this.profiles[id]; save('tr-pad-profiles', this.profiles); }

  /* ---------- icônes ---------- */
  /** L'icône d'une action, pour l'appareil du joueur (« any » : le dernier utilisé). */
  icon(dev: string | null, action: string, mode: ModeId = this.mode): string {
    const d = dev === 'any' || !dev ? this.lastDev || (this.vpads[0]?.dev ?? 'kb1') : dev, p = this.pad(d);
    if (p) return glyph(p.model, buttonFor(this.binds, mode, action));
    const key = ACTIONS[mode].find((a) => a.id === action)?.key ?? '';
    return `<kbd class="gl key">${d === 'kb2' ? KB2_KEYS[key] ?? key : key}</kbd>`;
  }

  rumble(dev: string | null, strength = 0.6, ms = 160) {
    if (!dev || !this.options.rumble) return;
    if (dev === 'any') { this.rumble(this.lastDev, strength, ms); return; }
    if (dev === 'touch') { navigator.vibrate?.(ms); return; }
    const p = this.raws().find((q) => 'gp' + q.index === dev), act = p?.vibrationActuator;
    act?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strength), weakMagnitude: Math.min(1, strength * 0.6) }).catch(() => {});
  }

  /* ---------- tactile ---------- */
  bindTouch(root: HTMLElement) {
    const stick = root.querySelector<HTMLElement>('.stick')!, knob = stick.querySelector<HTMLElement>('i')!;
    let sid: number | null = null;
    const move = (e: PointerEvent) => {
      const r = stick.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      this.touch.x = x; this.touch.y = y; knob.style.transform = `translate(${x * 38}px,${y * 38}px)`;
    };
    stick.addEventListener('pointerdown', (e) => { sid = e.pointerId; stick.setPointerCapture(sid); this.touch.active = true; this.lastDev = 'touch'; move(e); e.preventDefault(); });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) move(e); });
    const end = (e: PointerEvent) => { if (e.pointerId !== sid) return; sid = null; this.touch.x = this.touch.y = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    root.querySelectorAll<HTMLElement>('[data-k]').forEach((b) => {
      const k = b.dataset.k as 'a' | 'b' | 'c' | 'start';
      const set = (v: boolean) => (e: Event) => { e.preventDefault(); if (v) { this.touch.active = true; this.lastDev = 'touch'; } this.touch[k] = v; };
      b.addEventListener('pointerdown', set(true)); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, set(false));
    });
  }
  /** Glisser le doigt ou la souris sur l'image tourne la caméra. */
  bindLook(canvas: HTMLElement) {
    let id: number | null = null, x = 0, y = 0;
    canvas.addEventListener('pointerdown', (e) => { id = e.pointerId; x = e.clientX; y = e.clientY; });
    addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; this.look.x += e.clientX - x; this.look.y += e.clientY - y; x = e.clientX; y = e.clientY; });
    const end = (e: PointerEvent) => { if (e.pointerId === id) id = null; };
    addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }
  readonly look = { x: 0, y: 0 };
}
