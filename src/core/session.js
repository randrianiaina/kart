// Une partie en cours, quel que soit le mode : boucle, écran partagé, pause, réseau et résultats.
import { THREE, PLAYER_COLORS, followSun } from '../render/gfx.js';
import { sfx } from '../audio/sfx.js';
import { styleObject, STYLES, applyStyle, followStyle, makeComposer, pixelRatioFor } from '../render/style.js';
import { TRACKS } from '../modes/shared/tracks.js';
import { VEHICLES, vehicleId } from '../render/vehicles.js';
import * as Prog from './progress.js';
import { SKINS } from '../render/human.js';
import { gainHtml } from '../ui/solo.js';
import { VIEWS, cam as camSet, saveCam, nextView, applyCamera } from '../render/cameras.js';
import { FixedStep, Interpolator } from './loop';
import { quality, watch } from './quality';
import { ACTIONS } from '../input/actions';

const $ = (id) => document.getElementById(id);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class Game {
  // d : { input, renderer, canvas, toast, net(), screen(p), showPause(game), showResults(game, res), refreshCamera() }
  constructor(cfg, Mode, d) {
    this.d = d; this.cfg = cfg; this.Mode = Mode; const { input, renderer, toast } = d; input.mode = cfg.mode;
    this.modeId = cfg.mode; this.track = TRACKS[cfg.track] ? cfg.track : 'anosy'; this.seed = cfg.seed; this.online = !!cfg.online;
    this.isHost = !cfg.online || (d.net() && d.net().host);
    this.players = cfg.players.map((p) => ({ ...p }));
    this.drive = cfg.drive === 'sim' ? 'sim' : 'arcade';
    this.solo = cfg.solo || null;
    const taken = this.players.map((p) => p.color), free = PLAYER_COLORS.filter((c) => !taken.includes(c));
    if (cfg.bots) { const n = Math.max(0, 4 - this.players.length); for (let i = 0; i < n; i++) this.players.push({ id: 'B' + i, name: ['Rado', 'Fara', 'Hery', 'Voahangy'][i], color: free[i % free.length], bot: true, local: true,
      // opponents drive the same vehicle as the first player
      sex: i % 2 ? 'woman' : 'man', skin: SKINS[(i + 2) % 6],
      veh: vehicleId(cfg.players[0] && cfg.players[0].veh) }); }
    this.views = this.players.filter((p) => p.local && !p.bot);
    this.shared = !!Mode.shared; // one camera for everybody
    this.screens = this.shared ? this.views.slice(0, 1) : this.views;
    this.clock = -3.6; // seconds since the start signal
    this.lit = 0;
    this.lastSend = 0; this.done = false; this.paused = false;
    this.ctx = {
      opt: cfg.opt || {}, diffId: (this.solo && this.solo.diff) || (cfg.opt && cfg.opt.diff) || 'normal',
      solo: !!this.solo, diff: this.solo ? Prog.DIFFS[this.solo.diff] : null, trial: !!this.solo && this.solo.kind === 'trial',
      goals: this.solo && this.solo.kind === 'trial' ? (Prog.targets(this.track, this.drive, vehicleId(cfg.players[0].veh)) || []).map((g, i) => [Prog.MEDALS[3 - i], g]) : null,
      renderer, sfx, seed: this.seed, track: this.track, drive: this.drive, isHost: this.isHost, online: this.online,
      time: () => this.clock,
      running: () => this.clock >= 0 && !this.done,
      emit: (ev) => this.emit(ev),
      toast, rumble: (p, s, ms) => p && p.dev && input.rumble(p.dev, s, ms),
      glyph: (p, action) => input.icon(p && p.dev, action, cfg.mode),
      restyle: (o) => styleObject(o, this.style),
    };
    this.mode = new Mode(this.ctx);
    // against the computer, a solo player starts from the back of the grid
    const last = this.solo && cfg.bots ? this.players.length - 1 : 0;
    this.players.forEach((p, i) => this.mode.spawn(p, last ? last - i : i));
    if (this.mode.begin) this.mode.begin();
    if (this.ctx.trial) { const g = Prog.ghostOf(this.track, this.drive, vehicleId(cfg.players[0].veh)); if (g && Array.isArray(g.d) && g.d.length > 8) this.mode.setGhost(g); }
    this.style = cfg.style;
    applyStyle(this.mode.scene, renderer, this.style);
    const Q = quality(); this.ratio = pixelRatioFor(this.style, Math.min(devicePixelRatio, Q.ratio)); this.maxRatio = this.ratio; this.perf = { t: 0, n: 0 };
    renderer.setPixelRatio(this.ratio); d.canvas.classList.toggle('pixel', !!STYLES[this.style].pixel);
    this.cams = this.screens.map(() => new THREE.PerspectiveCamera(65, 1, 0.1, 900));
    // the mode drives a hidden rig per view; the drawn camera applies the chosen view to it
    this.rigs = this.cams.map(() => new THREE.PerspectiveCamera(65, 1, 0.1, 900));
    this.viewIds = this.cams.map(() => camSet.view);
    document.body.dataset.mode = cfg.mode; document.body.classList.toggle('shared', this.shared); document.body.classList.toggle('multi', this.screens.length > 1);
    this.layout();
    this.onResize = () => this.layout(); addEventListener('resize', this.onResize);
    this.fixed = new FixedStep(); this.lerp = new Interpolator(); this.lost = [];
    renderer.shadowMap.enabled = Q.shadows && this.screens.length <= 2;
    if (this.solo && this.solo.kind === 'cup') toast(Prog.CUPS[this.solo.cup].name, `Course ${Prog.P.cup.i + 1} sur ${Prog.CUPS[this.solo.cup].tracks.length} : ${TRACKS[this.track].name}`, 3200);
    else if (this.ctx.trial) toast('Contre-la-montre', this.mode.ghost ? 'Battez votre record, rejoué par la voiture transparente.' : 'Trois tours, seul en piste.', 3200);
    else toast(Mode.title, Mode.goal, 3200);
    this.hints();
  }
  isMine(id) { const p = this.players.find((q) => q.id === id); return p && p.local; }
  applyState(id, d) { const p = this.players.find((q) => q.id === id); if (p && !p.local) this.mode.remote(p, d); }
  removePlayer(id) { const i = this.players.findIndex((p) => p.id === id); if (i < 0) return; this.mode.remove && this.mode.remove(this.players[i]); this.players.splice(i, 1); }
  emit(ev) {
    if (!this.online) { this.mode.event(ev, null); return; }
    if (this.isHost) { this.receiveEvent(ev, 'host'); }
    else this.d.net().conn.send({ t: 'ev', ev });
  }
  receiveEvent(ev, from) {
    if (this.online && this.isHost) {
      // requests are decided by the host only; everything else is relayed to all
      if (!ev.req) this.d.net().conn.broadcast({ t: 'ev', ev, from });
      this.mode.event(ev, from);
    } else this.mode.event(ev, from);
  }
  // l'aide des boutons, avec les icônes de la manette de chacun, pendant les premières secondes
  hints() {
    const { input } = this.d, m = this.modeId, dev = this.views[0] && this.views[0].dev;
    $('hints').innerHTML = this.views.length ? ACTIONS[m].map((a) => `<span>${input.icon(dev, a.id, m)}${a.label}</span>`).join('') : '';
  }
  // ce que l'interpolation doit lisser : voitures, personnages, footballeurs, ballon, combattants
  *bodies() {
    for (const p of this.players) if (p.local) { if (p.k) yield p.k; if (p.b) yield p.b; }
    if (this.mode.men) yield* this.mode.men; if (this.mode.ball) yield this.mode.ball; if (this.mode.all) yield* this.mode.all;
  }
  // dynamic resolution: draw fewer pixels when frames are slow, more when there is headroom
  adapt(t) {
    const P = this.perf;
    if (!P.t0) { P.t0 = t; P.n = 0; return; }
    P.n++;
    if (t - P.t0 < 2000) return;
    const fps = (P.n * 1000) / (t - P.t0); P.t0 = t; P.n = 0;
    if (watch(fps, 2)) { this.maxRatio = Math.min(this.maxRatio, quality().ratio); if (!quality().shadows) this.d.renderer.shadowMap.enabled = false; }
    if (STYLES[this.style].pixel || document.hidden) return;
    let r = this.ratio;
    if (fps < 40) r = Math.max(0.5, r * 0.82); else if (fps > 57) r = Math.min(this.maxRatio, r * 1.1);
    if (Math.abs(r - this.ratio) < 0.02) return;
    const { renderer } = this.d; this.ratio = r; renderer.setPixelRatio(r); renderer.setSize(innerWidth, innerHeight, false);
    if (this.comp) { this.comp.setPixelRatio(r); this.comp.setSize(innerWidth, innerHeight); }
  }
  layout() {
    const { renderer } = this.d, W = innerWidth, H = innerHeight, n = this.screens.length;
    renderer.setSize(W, H, false);
    let rects;
    if (n <= 1) rects = [[0, 0, W, H]];
    else if (n === 2) rects = W >= H ? [[0, 0, W / 2, H], [W / 2, 0, W / 2, H]] : [[0, 0, W, H / 2], [0, H / 2, W, H / 2]];
    else rects = [[0, 0, W / 2, H / 2], [W / 2, 0, W / 2, H / 2], [0, H / 2, W / 2, H / 2], [W / 2, H / 2, W / 2, H / 2]];
    this.rects = rects.slice(0, Math.max(1, n));
    $('hud').innerHTML = this.rects.map(([x, y, w, h], i) => `<div class="view ${n > 1 ? 'split' : ''}" id="v${i}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px"></div>`).join('');
    this.cams.forEach((c, i) => { const r = this.rects[i]; c.aspect = r[2] / r[3]; c.updateProjectionMatrix(); });
    // bloom, ambient occlusion and anti-aliasing only for a single full-screen view
    if (this.comp) { this.comp.dispose && this.comp.dispose(); this.comp = null; }
    if (this.rects.length === 1 && quality().post) this.comp = makeComposer(renderer, this.mode.scene, this.cams[0], this.style, W, H);
  }
  // appelée une fois par image par l'application
  loop(t, dt) {
    const { input } = this.d;
    this.adapt(t);
    this.checkPads();
    // game clock: advances with frames (paused when the game is paused locally)
    const halted = this.paused && !this.online;
    if (this.started && !halted) this.clock += dt; this.started = true;
    if (!this.shared) this.views.forEach((p, i) => { if (this.modeId === 'kart' && input.hit(p.dev, 'view')) this.cycleView(i); });
    // pause / start buttons
    if (!this.paused && !this.done) for (const p of this.views) if (input.hit(p.dev, 'start')) { this.togglePause(); break; }
    const alpha = this.fixed.advance(halted ? 0 : dt, (step) => {
      this.lerp.capture(this.bodies());
      if (this.mode.step) this.mode.step(step);
      for (const p of this.players) {
        if (!p.local) continue;
        const inp = p.bot ? null : (this.paused || !this.ctx.running() ? { x: 0, y: 0, a: false, b: false, c: false } : input.read(p.dev));
        this.mode.local(p, inp, step);
      }
      if (this.isHost && this.mode.hostTick) this.mode.hostTick(step, this.players);
    });
    this.lerp.apply(this.bodies(), alpha);
    this.mode.frame(halted ? 0 : dt, t / 1000, this.players);
    const net = this.d.net();
    // network: send my players (and bots/enemies when hosting) 20 times a second
    if (this.online && t - this.lastSend > 50) {
      this.lastSend = t;
      for (const p of this.players) {
        if (!p.local) continue;
        const d = this.mode.pack(p);
        if (this.isHost) net.conn.broadcast({ t: 's', id: p.id, d }); else net.conn.send({ t: 's', id: p.id, d });
      }
    }
    // countdown
    const left = -this.clock;
    this.lights(left); $('hints').classList.toggle('on', !this.paused && !this.done && (this.clock < 7 || (this.views.length === 1 && this.modeId !== 'kart')));
    const H = innerHeight;
    if (this.views[0] && this.views[0].k) {
      const p0 = this.views[0], k = p0.k, quiet = this.paused && !this.online;
      if (quiet) sfx.silence(); else sfx.drive({ rpm: k.rpm, gas: k.gas || 0, speed: k.speed, skid: k.skid || 0, off: Math.abs(k.lat || 0) > 8.4, size: k.V.gears > 5 ? 0.85 : k.V.top < 34 ? 1.15 : 1 });
      if (this.comp && this.comp.final) this.comp.final.uBlur.value = quiet ? 0 : Math.max(0, Math.min(0.13, (Math.abs(k.speed) - 16) * 0.0032)) + (k.boost > 0 ? 0.03 : 0);
    }
    // render each local viewport
    this.screens.forEach((p, i) => {
      const [x, y, w, h] = this.rects[i], cam = this.cams[i];
      const rig = this.rigs[i]; this.mode.camera(p, rig, dt);
      applyCamera(cam, rig, p, this.viewIds[i], this.mode);
      // from the driver's seat, one's own driver must not block the view
      const own = (p.mesh && p.mesh.userData.hide) || [], inside = this.viewIds[i] === 'cockpit';
      own.forEach((o) => (o.visible = !inside)); if (p.tag) p.tag.visible = !inside;
      const pos = p.k || p.b; if (pos) followStyle(this.mode.scene, pos.x, pos.y || 0, pos.z);
      this.draw(cam, x, H - y - h, w, h);
      own.forEach((o) => (o.visible = true)); if (p.tag) p.tag.visible = true;
      const el = $('v' + i); if (el) { const html = this.mode.hud(p, this.players); if (el._h !== html) { el.innerHTML = html; el._h = html; } }
    });
    this.lerp.restore();
    // finished?
    if (!this.done) {
      const res = this.mode.results(this.players);
      if (res) { this.done = true; this.end = setTimeout(() => this.showResults(res), 1200); }
    }
  }
  draw(cam, x, y, w, h) {
    const { renderer } = this.d;
    if (this.comp) { renderer.setScissorTest(false); renderer.setViewport(0, 0, innerWidth, innerHeight); this.comp.render(); renderer.setScissorTest(true); return; }
    renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.render(this.mode.scene, cam);
  }
  // three red lights, then green: the race starts
  lights(left) {
    const c = $('count'), go = $('go');
    const reds = left > 0 ? (left < 3 ? 1 : 0) + (left < 2 ? 1 : 0) + (left < 1 ? 1 : 0) : 3;
    if (reds !== this.lit) { this.lit = reds; if (left > 0 && reds) sfx.light(); else if (left <= 0) sfx.go(); }
    c.classList.toggle('on', left > -0.9);
    c.classList.toggle('green', left <= 0);
    c.querySelectorAll('i').forEach((el, i) => el.classList.toggle('red', left > 0 && i < reds));
    go.textContent = 'Partez !'; go.classList.toggle('on', left <= 0 && left > -0.9);
  }
  cycleView(i = 0) {
    this.viewIds[i] = nextView(this.viewIds[i]);
    if (this.views.length === 1) { camSet.view = this.viewIds[i]; saveCam(); this.d.refreshCamera(); }
    this.d.toast('Vue ' + VIEWS[this.viewIds[i]].name, this.views.length > 1 ? this.views[i].name : '', 1200);
  }
  togglePause() { this.paused = !this.paused; if (!this.paused) { this.replaceLost(); this.d.input.hold(); } this.d.showPause(this, this.paused); }
  // reprise sans la manette perdue : le joueur passe sur un clavier libre
  replaceLost() {
    for (const p of this.lost) { if (p.dev === 'any') { p.solo = null; continue; } const kb = ['kb1', 'kb2'].find((k) => !this.views.some((v) => v.dev === k)); if (kb) p.dev = kb; }
    this.lost = []; this.hints();
  }
  // une manette débranchée met la partie en pause ; la même, ou une autre, peut reprendre la place
  checkPads() {
    const { input } = this.d;
    for (const p of this.views) {
      if (p.dev === 'any') { const d = input.lastDev; if (d.startsWith('gp') && input.present(d)) p.solo = d; else if (p.solo && !input.present(p.solo) && !this.lost.includes(p)) { this.lost.push(p); this.lostChanged(); } continue; }
      if (!input.present(p.dev) && !this.lost.includes(p)) { this.lost.push(p); this.lostChanged(); }
    }
    let back = false;
    for (const p of this.lost.slice()) {
      const free = input.pads().filter((g) => !this.views.some((v) => v !== p && v.dev === g.dev && !this.lost.includes(v)));
      const same = free.find((g) => g.dev === (p.solo || p.dev)), other = free.find((g) => g.buttons.some((v) => v > 0.5));
      const g = same || other; if (!g) continue;
      if (p.dev === 'any') p.solo = g.dev; else p.dev = g.dev;
      this.lost.splice(this.lost.indexOf(p), 1); back = true; input.rumble(g.dev, 0.6, 150);
    }
    if (back) { input.hold(); this.lostChanged(); this.hints(); }
  }
  lostChanged() { if (this.done) return; if (this.lost.length && !this.paused) this.togglePause(); else this.d.showPause(this, this.paused); }
  showResults(res) {
    $('resTitle').textContent = res.title;
    sfx.silence(); sfx.finish();
    $('ranking').innerHTML = res.rows.map((r, i) => `<li><span class="n">${i + 1}</span><span class="bar" style="--c:${hex(r.color)}"></span><span>${esc(r.name)}</span><span class="v">${esc(r.value)}</span></li>`).join('');
    $('again').hidden = this.online && !this.isHost;
    let next = 'Rejouer', html = '';
    const out = this.reward(res);
    if (this.solo && this.solo.kind === 'cup') {
      const c = Prog.cupRace(res.rows.map((r) => r.id)), who = (id) => this.players.find((p) => p.id === id);
      html = `<p class="slabel">${Prog.CUPS[c.id].name}, ${c.over ? 'classement final' : `après ${c.done} course${c.done > 1 ? 's' : ''} sur ${c.total}`}</p><ol class="ranking pts">${c.table.map(([id, n], i) => `<li class="${id === 'L0' ? 'me' : ''}"><span class="n">${i + 1}</span><span class="bar" style="--c:${hex(who(id).color)}"></span><span>${esc(who(id).name)}</span><span class="v">${n} points</span></li>`).join('')}</ol>`;
      next = c.over ? 'Choisir un autre championnat' : 'Course suivante';
      if (c.over) {
        const place = c.table.findIndex(([id]) => id === 'L0') + 1, w = Prog.cupWon(c.id, place, this.solo.diff);
        $('resTitle').textContent = place === 1 ? 'Championnat gagné' : `Championnat terminé, ${place}e place`;
        if (out) { out.lines.push(...w.lines); out.badges.push(...w.badges); out.unlocked.push(...w.unlocked); out.after = w.after; }
      }
      this.cupOver = c.over;
    }
    $('resExtra').innerHTML = html + gainHtml(out);
    $('again').textContent = next;
    this.d.showResults(this);
  }
  // experience, stars, medals… for whoever plays alone on this device (solo or online)
  reward(res) {
    if (this.views.length !== 1) return null;
    const p = this.views[0], k = p.k, i = res.rows.findIndex((r) => r.id === p.id);
    if (this.mode.outcome) return Prog.record({ mode: this.modeId, kind: 'free', diff: this.ctx.diffId, ...this.mode.outcome(p) });
    const finished = this.modeId === 'adventure' ? !!this.mode.won : (k ? k.ft : p.ft) != null;
    const race = this.modeId !== 'adventure';
    const r = { mode: this.modeId, kind: this.solo ? this.solo.kind : 'free', track: this.track, drive: this.drive, veh: k && k.veh, diff: this.solo && this.solo.diff, place: race && i >= 0 ? i + 1 : null, of: race ? res.rows.length : 1, finished, time: k && k.ft, st: k && k.st };
    const out = Prog.record(r);
    if (this.ctx.trial) {
      $('resTitle').textContent = !finished ? 'Chrono non terminé' : out.prev == null ? 'Premier record' : out.newBest ? 'Record battu' : 'Record conservé';
      if (out.newBest) Prog.saveGhost(this.track, this.drive, k.veh, { t: k.ft, veh: k.veh, color: p.color, laps: k.splits.map((s) => +s.toFixed(2)), d: this.mode.run });
      $('ranking').innerHTML = [['Votre temps', k.ft], ['Meilleur tour', k.bestLap], ['Votre record avant cet essai', out.prev]].filter((l) => l[1] != null).map(([t, v]) => `<li><span class="n"></span><span class="bar" style="--c:${hex(p.color)}"></span><span>${t}</span><span class="v">${Math.floor(v / 60)}:${(v % 60).toFixed(2).padStart(5, '0')}</span></li>`).join('');
    }
    return out;
  }
  dispose() {
    clearTimeout(this.end); document.body.dataset.mode = 'hub'; document.body.classList.remove('multi', 'shared'); removeEventListener('resize', this.onResize); $('hints').classList.remove('on'); $('hud').innerHTML = ''; $('count').classList.remove('on'); $('go').classList.remove('on'); sfx.silence();
    if (this.comp && this.comp.dispose) this.comp.dispose();
    this.mode.dispose && this.mode.dispose();
    this.mode.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map && !(m.map.userData && m.map.userData.keep)) m.map.dispose(); m.dispose(); }); });
  }
}
