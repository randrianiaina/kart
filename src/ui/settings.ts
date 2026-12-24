// Réglages : image, manettes, son et langue, jeu hors ligne. Tout se fait à la manette.
import { getLang, setLang, tr } from '../core/i18n';
import { getChoice, level, LEVELS, setChoice, type Choice } from '../core/quality';
import type { Perf } from '../core/perf';
import { ACTIONS, buttonFor, RESERVED, type ModeId } from '../input/actions';
import { Input } from '../input/input';
import { buttonName, glyph, MODEL_NAME } from '../input/model';
import { detect, sameSpec, type Profile, type Raw, type Spec } from '../input/profile';
import { load, save } from '../core/storage';

interface Deps { input: Input; perf: Perf; styles: () => { id: string; name: string; hint: string }[]; style: () => string; setStyle: (id: string) => void; qualityChanged: () => void; volume: (v: number) => void; offline: () => string }
const TABS = { image: 'Image', pads: 'Manettes', sound: 'Son et langue', offline: 'Hors ligne' } as const;
type Tab = keyof typeof TABS;
const MODES: [ModeId, string][] = [['hub', 'Ville'], ['kart', 'Course'], ['foot', 'Football'], ['fight', 'Combat'], ['platform', 'Plateformes'], ['adventure', 'Aventure']];
const chip = (attr: string, id: string, name: string, on: boolean) => `<button type="button" role="radio" aria-checked="${on}" class="${on ? 'on' : ''}" data-${attr}="${id}">${name}</button>`;

export class Settings {
  tab: Tab = 'image';
  private mode: ModeId = 'hub';
  private waiting: { action: string; until: number } | null = null;
  readonly el = document.getElementById('settings')!;
  private body = document.getElementById('settingsBody')!;
  volume = load('tr-volume', 0.7);
  constructor(private d: Deps) {
    this.el.addEventListener('click', (e) => this.click((e.target as HTMLElement).closest('button')));
    this.el.addEventListener('input', (e) => this.slide(e.target as HTMLInputElement));
    d.volume(this.volume);
  }
  render() {
    const had = this.el.contains(document.activeElement) ? { ...(document.activeElement as HTMLElement).dataset } : null, { input } = this.d;
    document.getElementById('settingsTabs')!.innerHTML = Object.entries(TABS).map(([k, n]) => `<button type="button" role="tab" aria-selected="${k === this.tab}" class="${k === this.tab ? 'on' : ''}" data-stab="${k}">${n}</button>`).join('');
    const range = (id: string, label: string, min: number, max: number, step: number, v: number, show: string) => `<label class="slider"><span>${label}</span><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" data-range="${id}"><output>${show}</output></label>`;
    let h = '';
    if (this.tab === 'image') {
      const st = this.d.styles(), cur = this.d.style(), q = getChoice();
      h = `<div class="stylebox"><p class="slabel">Style graphique</p><div class="styles" role="radiogroup" aria-label="Style graphique">${st.map((s) => chip('style', s.id, s.name, s.id === cur)).join('')}</div><p class="shint">${st.find((s) => s.id === cur)?.hint ?? ''}</p></div>` +
        `<div class="stylebox"><p class="slabel">Qualité</p><div class="styles" role="radiogroup" aria-label="Qualité">${chip('quality', 'auto', 'Auto', q === 'auto')}${Object.entries(LEVELS).map(([k, l]) => chip('quality', k, l.name, q === k)).join('')}</div><p class="shint">${q === 'auto' ? `${tr('Choisie pour cet appareil')} : ${tr(LEVELS[level()].name)}.` : 'La résolution s’ajuste aussi toute seule pour rester fluide.'}</p></div>` +
        `<label class="check"><input type="checkbox" data-fps ${this.d.perf.on ? 'checked' : ''}>Afficher les images par seconde</label>`;
    }
    if (this.tab === 'pads') {
      h = `<div class="row"><button type="button" class="btn" data-test>Tester les boutons</button><button type="button" class="btn" data-wizard>Assistant de configuration</button></div>` +
        range('dead', 'Zone morte des sticks', 0, 0.45, 0.01, input.options.dead, Math.round(input.options.dead * 100) + ' %') +
        `<label class="check"><input type="checkbox" data-rumble ${input.options.rumble ? 'checked' : ''}>Vibrations</label>` +
        `<div class="stylebox"><p class="slabel">Boutons par jeu</p><div class="styles" role="radiogroup" aria-label="Boutons par jeu">${MODES.map(([k, n]) => chip('bmode', k, n, k === this.mode)).join('')}</div></div>` +
        `<ul class="binds">${ACTIONS[this.mode].map((a) => { const b = buttonFor(input.binds, this.mode, a.id), w = this.waiting?.action === a.id, p = input.pads()[0]; return `<li><button type="button" class="${w ? 'wait' : ''}" data-bind="${a.id}"><span>${a.label}</span>${w ? '<em>Appuyez sur un bouton…</em>' : glyph(p?.model ?? 'xbox', b)}</button></li>`; }).join('')}</ul>` +
        `<button type="button" class="ibtn" data-resetbinds>Boutons par défaut</button>`;
    }
    if (this.tab === 'sound') h = range('volume', 'Volume', 0, 1, 0.05, this.volume, Math.round(this.volume * 100) + ' %') + `<div class="stylebox"><p class="slabel">Langue · Fiteny</p><div class="styles" role="radiogroup" aria-label="Langue">${chip('lang', 'fr', 'Français', getLang() === 'fr')}${chip('lang', 'mg', 'Malagasy', getLang() === 'mg')}</div></div>`;
    if (this.tab === 'offline') h = `<p class="lead" id="offlineMsg">${this.d.offline()}</p><div class="row"><button type="button" class="btn" data-dl>Tout télécharger</button><button type="button" class="btn" id="install" hidden>Installer l’application</button></div><p class="shint">Tous les décors et personnages, environ 10 Mo. Le jeu en ligne demande toujours Internet.</p>`;
    this.body.innerHTML = h;
    if (had) for (const k in had) { const n = k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), b = this.el.querySelector<HTMLElement>(`[data-${n}="${had[k]}"]`); if (b) { b.focus({ preventScroll: true }); break; } }
    dispatchEvent(new Event('settings-drawn'));
  }
  private click(b: HTMLButtonElement | null) {
    if (!b) return; const s = b.dataset, { input } = this.d;
    if (s.stab) { this.tab = s.stab as Tab; this.waiting = null; }
    else if (s.style) this.d.setStyle(s.style);
    else if (s.quality) { setChoice(s.quality as Choice); this.d.qualityChanged(); }
    else if (s.lang) { setLang(s.lang as 'fr' | 'mg'); }
    else if (s.bmode) this.mode = s.bmode as ModeId;
    else if (s.bind) { if (!input.pads().length) { this.note('Branchez une manette pour changer les boutons.'); return; } this.waiting = { action: s.bind, until: performance.now() + 6000 }; }
    else if ('resetbinds' in s) input.resetBinds(this.mode);
    else return;
    this.render();
  }
  private note(t: string) { dispatchEvent(new CustomEvent('note', { detail: t })); }
  private slide(i: HTMLInputElement) {
    const out = i.parentElement?.querySelector('output');
    if (i.dataset.range === 'dead') { this.d.input.setOptions({ dead: +i.value }); out!.textContent = Math.round(+i.value * 100) + ' %'; }
    if (i.dataset.range === 'volume') { this.volume = +i.value; save('tr-volume', this.volume); this.d.volume(this.volume); out!.textContent = Math.round(+i.value * 100) + ' %'; }
    if ('fps' in i.dataset) this.d.perf.toggle(i.checked);
    if ('rumble' in i.dataset) { this.d.input.setOptions({ rumble: i.checked }); this.d.input.rumble('any', 0.7, 200); }
  }
  /** Capture du prochain bouton pendant un remappage. Vrai si le bouton est pris. */
  intercept(_dev: string, button: number): boolean {
    if (!this.waiting) return false;
    if (!RESERVED.includes(button)) this.d.input.rebind(this.mode, this.waiting.action, button);
    this.waiting = null; this.render(); return true;
  }
  update(t: number) { if (this.waiting && t > this.waiting.until) { this.waiting = null; this.render(); } }
}

/* ---------- test des boutons ---------- */
export class PadTest {
  private body = document.getElementById('padBody')!;
  private sig = ''; private since = 0;
  constructor(private input: Input, private leave: () => void) {}
  open() { this.sig = ''; this.since = 0; }
  // B sert aussi à tester : il faut le garder appuyé une seconde pour sortir
  intercept() { return true; }
  update(t: number) {
    const pads = this.input.pads(), sig = pads.map((p) => p.dev + p.model + p.known).join();
    if (sig !== this.sig || !pads.length) {
      this.sig = sig;
      this.body.innerHTML = pads.length ? pads.map((p) => `<div class="pad" data-dev="${p.dev}"><p class="slabel" data-raw>${this.input.label(p.dev).replace(/</g, '')}</p><p class="shint">${tr('Modèle')} : ${MODEL_NAME[p.model]}${p.known ? '' : ' · ' + tr('disposition inconnue, lancez l’assistant')}</p><div class="pt"><div class="sticks"><i class="st2"><b></b></i><i class="st2"><b></b></i></div><div class="btns">${Array.from({ length: 17 }, (_, i) => `<span data-i="${i}">${glyph(p.model, i)}<u></u></span>`).join('')}</div></div></div>`).join('') : '<p class="lead">Aucune manette. Branchez-la en USB ou appairez-la en Bluetooth, puis appuyez sur un bouton.</p>';
    }
    let held = false;
    for (const p of pads) {
      const el = this.body.querySelector(`[data-dev="${p.dev}"]`); if (!el) continue;
      const [a, b] = el.querySelectorAll<HTMLElement>('.st2 b'); a!.style.transform = `translate(${p.lx * 30}px,${p.ly * 30}px)`; b!.style.transform = `translate(${p.rx * 30}px,${p.ry * 30}px)`;
      el.querySelectorAll<HTMLElement>('[data-i]').forEach((s) => { const v = p.buttons[+s.dataset.i!]!; s.classList.toggle('on', v > 0.05); s.querySelector<HTMLElement>('u')!.style.transform = `scaleX(${v})`; });
      held ||= p.buttons[1]! > 0.5;
    }
    this.since = held ? this.since || t : 0;
    if (this.since && t - this.since > 1000) { this.since = 0; this.input.hold(); this.leave(); }
  }
}

/* ---------- assistant : manette inconnue ---------- */
const BTN = ['Bouton du bas (A ou ✕)', 'Bouton de droite (B ou ○)', 'Bouton de gauche (X ou □)', 'Bouton du haut (Y ou △)', 'Gâchette haute gauche (LB, L1)', 'Gâchette haute droite (RB, R1)', 'Gâchette basse gauche (LT, L2)', 'Gâchette basse droite (RT, R2)', 'Select, Vue ou −', 'Start, Menu ou +', 'Clic du stick gauche', 'Clic du stick droit', 'Croix : haut', 'Croix : bas', 'Croix : gauche', 'Croix : droite'];
const AXES = ['Stick gauche vers la droite', 'Stick gauche vers le bas', 'Stick droit vers la droite', 'Stick droit vers le bas'];
export class Wizard {
  private pad: Gamepad | null = null; private rest: Raw | null = null; private step = 0; private free = 0;
  private out: Profile = { buttons: [], axes: [] };
  active = false;
  constructor(private input: Input, private leave: (ok: boolean) => void) {
    document.getElementById('wizSkip')!.addEventListener('click', () => this.put(null));
  }
  open(index?: number) {
    this.pad = this.input.raws().find((p) => index == null || p.index === index) ?? null; this.step = -1; this.out = { buttons: [], axes: [] }; this.rest = null; this.free = 0; this.active = true; this.draw();
  }
  stop() { this.active = false; }
  private get list() { return [...BTN, ...AXES]; }
  private draw() {
    const t = document.getElementById('wizStep')!, n = document.getElementById('wizNum')!;
    if (!this.pad) { t.textContent = 'Branchez la manette, puis appuyez sur un de ses boutons.'; n.textContent = ''; return; }
    if (this.step < 0) { t.textContent = 'Relâchez tout, sans toucher aux sticks.'; n.textContent = this.pad.id.slice(0, 40); return; }
    t.textContent = this.list[this.step]!; n.textContent = `${this.step + 1} / ${this.list.length}`;
  }
  private put(s: Spec | null) {
    if (!this.active || !this.pad || this.step < 0) return;
    if (this.step < BTN.length) this.out.buttons[this.step] = s; else this.out.axes[this.step - BTN.length] = s;
    this.step++; this.free = 0;
    if (this.step >= this.list.length) { this.active = false; this.out.buttons[16] = null; this.input.setProfile(this.pad.id, this.out); this.input.hold(); this.leave(true); return; }
    this.draw();
  }
  update(t: number) {
    if (!this.active) return;
    const g = this.input.raws().find((p) => (this.pad ? p.index === this.pad.index : true)); if (!g) { if (this.pad) { this.pad = null; this.draw(); } return; }
    if (!this.pad) { this.pad = g; this.draw(); }
    const now = Input.raw(g);
    if (this.step < 0) { // repos : rien ne bouge pendant 0,8 s
      const calm = this.rest && now.buttons.every((v) => v < 0.4) && now.axes.every((v, i) => Math.abs(v - this.rest!.axes[i]!) < 0.08);
      if (!calm) { this.rest = now; this.free = t; } else if (t - this.free > 800) { this.step = 0; this.free = 0; this.draw(); }
      return;
    }
    const d = detect(this.rest!, now);
    if (!d) { this.free = this.free || t; return; }
    if (!this.free) return; // le bouton précédent n'est pas encore relâché
    if (this.step >= BTN.length && d.k === 'b') return; // un stick est attendu
    if ([...this.out.buttons, ...this.out.axes].some((s) => sameSpec(s ?? null, d))) return; // déjà pris
    this.put(d);
  }
}
export { buttonName };
