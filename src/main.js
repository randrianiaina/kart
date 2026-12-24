// Tana Rush: menus, lobbies (local split-screen or online), game loop and networking glue.
import { THREE, makeRenderer, PLAYER_COLORS, MOBILE, followSun } from './gfx.js';
import { Input } from './input.js';
import { hostRoom, joinRoom, makeCode } from './net.js';
import { askPhoto, safePhoto } from './photo.js';
import { sfx } from './sfx.js';
import { styleObject, STYLES, applyStyle, followStyle, makeComposer, pixelRatioFor, resolveStyle } from './style.js';
import { TRACKS } from './tracks.js';
import { loadReal, realData } from './real.js';
import Kart from './modes/kart.js';
import Platform from './modes/platform.js';
import Adventure from './modes/adventure.js';

const MODES = { kart: Kart, platform: Platform, adventure: Adventure };
const ICON = { kart: 'i-kart', platform: 'i-run', adventure: 'i-map' };
const $ = (id) => document.getElementById(id);
const input = new Input();
const canvas = $('c');
const renderer = makeRenderer(canvas);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let modeId = 'kart';
let styleId = 'auto', trackId = 'anosy';
try { const s = localStorage.getItem('tr-style'), t = localStorage.getItem('tr-track'); if (STYLES[s]) styleId = s; if (TRACKS[t]) trackId = t; } catch (e) {}
const effStyle = () => resolveStyle(styleId, renderer, MOBILE);
const BASE_RATIO = renderer ? renderer.getPixelRatio() : 1;
let screen = 'menu';
let game = null;          // running game
let net = null;           // { host: bool, conn, code }
let roster = [];          // online lobby: [{ id, name, color }]
let localSlots = [];      // local lobby: [{ dev, name, color }]
let myName = '', myColor = PLAYER_COLORS[0], myPhotos = {};
try { myName = localStorage.getItem('tr-name') || ''; myColor = +localStorage.getItem('tr-color') || PLAYER_COLORS[0]; myPhotos = JSON.parse(localStorage.getItem('tr-photos') || '{}'); } catch (e) {}
const savePhotos = () => { try { localStorage.setItem('tr-photos', JSON.stringify(myPhotos)); } catch (e) {} };
// photo fields carried by a player: face, tone (skin), car, carTone (paint)
const photoFields = (o) => ({ face: safePhoto(o.face), tone: Number.isFinite(o.tone) ? o.tone : null, car: safePhoto(o.car), carTone: Number.isFinite(o.carTone) ? o.carTone : null });
async function takePhoto(target, kind) {
  const res = await askPhoto(kind, kind === 'face' ? target.face : target.car);
  if (res === undefined) return false;
  if (kind === 'face') { target.face = res ? res.data : null; target.tone = res ? res.tone : null; }
  else { target.car = res ? res.data : null; target.carTone = res ? res.tone : null; }
  return true;
}

/* ---------- screens ---------- */
function show(id) {
  screen = id;
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === id));
  document.body.classList.toggle('playing', !id);
  // In the local lobby Space/Enter are join keys, so nothing keeps the focus there.
  if (id === 'local' || !id) { document.activeElement && document.activeElement.blur && document.activeElement.blur(); return; }
  const first = $(id).querySelector('button:not([disabled]):not([hidden]), input');
  if (first && !MOBILE) first.focus({ preventScroll: true });
}
function toast(title, sub = '', ms = 2200) {
  const t = $('toast'); t.querySelector('b').textContent = title; t.querySelector('span').textContent = sub;
  t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), ms);
}
function padsLine() {
  const pads = input.pads();
  $('pads').textContent = pads.length ? (pads.length > 1 ? pads.length + ' manettes prêtes : ' : 'Manette prête : ') + pads.map((p) => p.id.replace(/\(.*?\)/g, '').trim().slice(0, 30)).join(', ') : 'Aucune manette détectée. Appairez-la, puis appuyez sur un de ses boutons.';
}
input.onPads = () => { padsLine(); if (screen === 'local') renderSlots(); };
padsLine();

function renderStyles() {
  $('styles').innerHTML = Object.entries(STYLES).map(([k, s]) => `<button type="button" role="radio" aria-checked="${k === styleId}" class="${k === styleId ? 'on' : ''}" data-style="${k}">${s.name}</button>`).join('');
  $('styleHint').textContent = styleId === 'auto' ? `${STYLES[effStyle()].name}, choisi pour cet appareil. La résolution s’ajuste aussi pour rester fluide.` : STYLES[styleId].hint;
  $('styles').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    styleId = b.dataset.style; try { localStorage.setItem('tr-style', styleId); } catch (e) {}
    renderStyles();
    if (game && game.attract) { game.dispose(); game = null; startAttract(); }
  }));
}
renderStyles();
// circuit choice (kart mode only); the race behind the menu shows the chosen circuit
function trackChips(el, enabled) {
  el.innerHTML = Object.entries(TRACKS).map(([k, t]) => `<button type="button" role="radio" aria-checked="${k === trackId}" class="${k === trackId ? 'on' : ''}" data-track="${k}" ${enabled ? '' : 'disabled'}>${t.name}</button>`).join('');
  el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => pickTrack(b.dataset.track, true)));
}
function renderTracks() { trackChips($('tracks'), true); $('trackHint').textContent = TRACKS[trackId].hint; $('trackBox').hidden = modeId !== 'kart'; }
function pickTrack(t, mine) {
  if (!TRACKS[t] || t === trackId) return;
  trackId = t; if (mine) { try { localStorage.setItem('tr-track', t); } catch (e) {} }
  renderTracks(); if (screen === 'room') renderRoom(); if (mine) broadcastLobby();
  if (game && game.attract) { game.dispose(); game = null; startAttract(); }
}
renderTracks();
document.querySelectorAll('#menu .mode').forEach((b) => b.addEventListener('click', () => pickMode(b.dataset.mode)));
function pickMode(m) {
  modeId = m;
  document.querySelectorAll('.mode').forEach((b) => { const on = b.dataset.mode === m; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  $('botsWrap').hidden = m !== 'kart';
  if ($('trackBox')) $('trackBox').hidden = m !== 'kart';
}
document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => show('menu')));

/* ---------- local lobby ---------- */
$('goLocal').addEventListener('click', () => { localSlots = []; renderSlots(); $('touchJoin').hidden = !MOBILE; $('botsWrap').hidden = modeId !== 'kart'; show('local'); });
$('touchJoin').addEventListener('click', () => { input.touch.active = true; addLocal('touch'); });
function addLocal(dev) {
  if (localSlots.length >= 4 || localSlots.some((s) => s.dev === dev)) return;
  // the first player starts with this device's saved photos
  localSlots.push({ dev, name: 'J' + (localSlots.length + 1), color: PLAYER_COLORS[localSlots.length], ...(localSlots.length ? {} : myPhotos) });
  input.rumble(dev, 0.5, 120);
  renderSlots();
}
function renderSlots() {
  $('slots').innerHTML = [0, 1, 2, 3].map((i) => {
    const s = localSlots[i];
    return s ? `<div class="slot" style="--c:${hex(s.carTone ?? s.color)}"><div class="who"><span class="av" style="--c:${hex(s.color)}">${s.face ? `<img src="${s.face}" alt="">` : i + 1}</span><b>Joueur ${i + 1}</b></div><small>${esc(input.label(s.dev))}</small><div class="sbtns"><button type="button" class="ibtn ${s.face ? 'has' : ''}" data-ph="face" data-i="${i}"><svg><use href="#i-cam"/></svg>Visage</button><button type="button" class="ibtn ${s.car ? 'has' : ''}" data-ph="car" data-i="${i}"><svg><use href="#i-car"/></svg>Voiture</button></div></div>`
      : `<div class="slot empty">Joueur ${i + 1}<br>appuie sur A pour rejoindre</div>`;
  }).join('');
  $('startLocal').disabled = !localSlots.length;
  $('slots').querySelectorAll('[data-ph]').forEach((b) => b.addEventListener('click', async () => { if (await takePhoto(localSlots[+b.dataset.i], b.dataset.ph)) renderSlots(); }));
}
$('startLocal').addEventListener('click', () => startLocal());
function startLocal() {
  if (!localSlots.length) return;
  const players = localSlots.map((s, i) => ({ id: 'L' + i, name: s.name, color: s.color, dev: s.dev, local: true, ...photoFields(s) }));
  startGame({ mode: modeId, track: trackId, seed: (Math.random() * 1e9) | 0, players, bots: modeId === 'kart' && $('bots').checked });
}

/* ---------- online ---------- */
$('goOnline').addEventListener('click', () => {
  if (!navigator.onLine) { toast('Pas de connexion', 'Le jeu en ligne a besoin d’Internet. Jouez sur cet écran, avec manettes ou contre l’ordinateur.', 4000); return; } $('name').value = myName; renderSwatches(); renderMyPhotos(); $('netErr').textContent = ''; show('online'); });
function renderMyPhotos() { $('myFace').classList.toggle('has', !!myPhotos.face); $('myCar').classList.toggle('has', !!myPhotos.car); $('myFace').querySelector('span').textContent = myPhotos.face ? 'Visage ajouté' : 'Mon visage'; $('myCar').querySelector('span').textContent = myPhotos.car ? 'Voiture ajoutée' : 'Ma voiture'; }
$('myFace').addEventListener('click', async () => { if (await takePhoto(myPhotos, 'face')) { savePhotos(); renderMyPhotos(); } });
$('myCar').addEventListener('click', async () => { if (await takePhoto(myPhotos, 'car')) { savePhotos(); renderMyPhotos(); } });
function renderSwatches() {
  $('swatches').innerHTML = PLAYER_COLORS.map((c) => `<button type="button" role="radio" aria-label="Couleur" aria-checked="${c === myColor}" class="${c === myColor ? 'on' : ''}" data-c="${c}" style="background:${hex(c)}"></button>`).join('');
  $('swatches').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { myColor = +b.dataset.c; renderSwatches(); }));
}
function saveMe() {
  myName = ($('name').value.trim() || 'Joueur').slice(0, 14);
  try { localStorage.setItem('tr-name', myName); localStorage.setItem('tr-color', myColor); } catch (e) {}
}
$('create').addEventListener('click', async () => {
  saveMe(); $('netErr').textContent = 'Création de la salle…';
  const code = makeCode();
  try {
    const conn = await hostRoom(code, {
      join: () => {},
      leave: (id) => { roster = roster.filter((p) => p.id !== id); broadcastLobby(); if (game) { game.removePlayer(id); conn.broadcast({ t: 'left', id }); } },
      msg: (from, m) => hostMsg(from, m),
    });
    net = { host: true, conn, code };
    roster = [{ id: 'host', name: myName, color: myColor, ...photoFields(myPhotos) }];
    enterRoom();
  } catch (e) { $('netErr').textContent = e.message; }
});
$('join').addEventListener('click', () => joinCode($('codeIn').value));
$('codeIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') joinCode($('codeIn').value); });
async function joinCode(raw) {
  saveMe();
  const code = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  if (code.length !== 5) { $('netErr').textContent = 'Le code fait 5 caractères.'; return; }
  $('netErr').textContent = 'Connexion…';
  try {
    const conn = await joinRoom(code, { msg: (m) => clientMsg(m), closed: () => { toast('Déconnecté', 'L’hôte a quitté la salle.', 3000); leaveRoom(); } });
    net = { host: false, conn, code };
    conn.send({ t: 'hello', name: myName, color: myColor, ...photoFields(myPhotos) });
    roster = [];
    enterRoom();
  } catch (e) { $('netErr').textContent = e.message; }
}
function enterRoom() {
  $('roomCode').textContent = net.code;
  $('startOnline').hidden = !net.host;
  $('roomHint').textContent = net.host ? 'Partagez le code ou le lien. Choisissez le mode puis lancez quand tout le monde est là (jusqu’à 6 joueurs).' : 'Vous êtes dans la salle. L’hôte choisit le mode et lance la partie.';
  renderRoom(); show('room');
}
function renderRoom() {
  $('roster').innerHTML = roster.map((p) => `<li><span class="av" style="--c:${hex(p.carTone ?? p.color)}">${p.face ? `<img src="${p.face}" alt="">` : esc(p.name.slice(0, 1).toUpperCase())}</span>${esc(p.name)}${p.id === 'host' ? ' <em>hôte</em>' : ''}</li>`).join('') || '<li>Connexion à l’hôte…</li>';
  $('roomModes').innerHTML = Object.entries(MODES).map(([k, M]) => `<button class="mode ${k === modeId ? 'on' : ''}" type="button" role="radio" aria-checked="${k === modeId}" data-mode="${k}" ${net && net.host ? '' : 'disabled'}><svg><use href="#${ICON[k]}"/></svg><b>${M.title}</b></button>`).join('');
  $('roomModes').querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => { pickMode(b.dataset.mode); broadcastLobby(); renderRoom(); }));
  trackChips($('roomTracks'), net && net.host); $('roomTracks').hidden = modeId !== 'kart';
}
function broadcastLobby() { if (net && net.host) { net.conn.broadcast({ t: 'lobby', mode: modeId, track: trackId, roster }); renderRoom(); } }
$('copyLink').addEventListener('click', async () => {
  const url = location.origin + location.pathname + '?room=' + net.code + (location.search.includes('net=tabs') ? '&net=tabs' : '');
  try { await navigator.clipboard.writeText(url); toast('Lien copié', url, 2500); } catch (e) { toast('Lien d’invitation', url, 5000); }
});
$('leave').addEventListener('click', () => leaveRoom());
function leaveRoom() { if (net) { try { net.conn.close(); } catch (e) {} } net = null; roster = []; if (game) endGame(); show('menu'); }
$('startOnline').addEventListener('click', () => {
  if (!net || !net.host) return;
  const msg = { t: 'start', mode: modeId, track: trackId, seed: (Math.random() * 1e9) | 0, roster };
  net.conn.broadcast(msg);
  startOnline(msg);
});

// Host: messages from clients
function hostMsg(from, m) {
  if (m.t === 'hello') {
    if (roster.length >= 6) return;
    roster = roster.filter((p) => p.id !== from).concat({ id: from, name: String(m.name || 'Joueur').slice(0, 14), color: PLAYER_COLORS.includes(m.color) ? m.color : PLAYER_COLORS[roster.length % 6], ...photoFields(m) });
    broadcastLobby();
    if (game && !game.attract) net.conn.send(from, { t: 'start', mode: game.modeId, track: game.track, seed: game.seed, roster, late: true });
  } else if (m.t === 's' && game && !game.attract) {
    game.applyState(from, m.d);
    net.conn.broadcast({ t: 's', id: from, d: m.d });
  } else if (m.t === 'ev' && game && !game.attract) {
    game.receiveEvent(m.ev, from);
  }
}
// Client: messages from the host
function clientMsg(m) {
  if (m.t === 'lobby') { roster = m.roster; pickMode(m.mode); pickTrack(m.track, false); if (screen === 'room') renderRoom(); }
  else if (m.t === 'start') { roster = m.roster; startOnline(m); }
  else if (m.t === 's' && game && !game.attract) { if (!game.isMine(m.id)) game.applyState(m.id, m.d); }
  else if (m.t === 'ev' && game && !game.attract) game.receiveEvent(m.ev, m.from);
  else if (m.t === 'left' && game) game.removePlayer(m.id);
  else if (m.t === 'menu') { if (game) endGame(); show('room'); renderRoom(); }
}
function startOnline(m) {
  const myId = net.host ? 'host' : net.conn.id;
  const players = m.roster.map((p) => ({ id: p.id, name: p.name, color: p.color, local: p.id === myId, dev: p.id === myId ? 'any' : null, ...photoFields(p) }));
  pickMode(m.mode); pickTrack(m.track, false);
  startGame({ mode: m.mode, track: m.track, seed: m.seed, players, bots: false, online: true });
}

/* ---------- game ---------- */
// Real districts load their map file first (a second or two the first time, then cached).
function needsMap(cfg) { const t = cfg.mode === 'kart' && TRACKS[cfg.track]; return t && t.real && !realData(t.real) ? t.real : null; }
function startGame(cfg) {
  const map = needsMap(cfg);
  if (map) { toast('Chargement de la carte', TRACKS[cfg.track].name, 2000); loadReal(map).then(() => startGame(cfg)).catch(() => { toast('Carte réelle indisponible', 'Vérifiez la connexion puis réessayez.', 3500); }); return; }
  if (!renderer) { toast('3D indisponible', 'Ce navigateur ne peut pas afficher la 3D. Essayez Chrome, Edge ou Firefox à jour.', 5000); return; }
  if (game) game.dispose();
  game = new Game(cfg);
  show(null);
  $('touch').classList.toggle('on', MOBILE || cfg.players.some((p) => p.dev === 'touch'));
}
function endGame() { if (game) game.dispose(); game = null; $('hud').innerHTML = ''; $('count').classList.remove('on'); $('go').classList.remove('on'); sfx.silence(); startAttract(); }

/* ---------- attract mode: a race between computer drivers behind the menu ---------- */
function startAttract() {
  if (!renderer || game) return;
  const map = needsMap({ mode: 'kart', track: trackId });
  if (map) { loadReal(map).then(() => startAttract()).catch(() => {}); return; }
  game = new Game({ mode: 'kart', track: trackId, seed: 7, players: [], bots: true, attract: true });
}

class Game {
  constructor(cfg) {
    this.modeId = cfg.mode; this.track = TRACKS[cfg.track] ? cfg.track : 'anosy'; this.seed = cfg.seed; this.online = !!cfg.online;
    this.isHost = !cfg.online || (net && net.host);
    this.players = cfg.players.map((p) => ({ ...p }));
    if (cfg.bots) { const n = Math.max(0, 4 - this.players.length); for (let i = 0; i < n; i++) this.players.push({ id: 'B' + i, name: ['Rado', 'Fara', 'Hery', 'Voahangy'][i], color: PLAYER_COLORS[(this.players.length) % 6], bot: true, local: true }); }
    this.attract = !!cfg.attract;
    this.views = this.players.filter((p) => p.local && !p.bot);
    this.clock = cfg.attract ? 1 : -3.6; // seconds since the start signal
    this.lit = 0;
    this.lastSend = 0; this.done = false; this.paused = false;
    this.ctx = {
      renderer, sfx, seed: this.seed, track: this.track, isHost: this.isHost, online: this.online,
      time: () => this.clock,
      running: () => this.clock >= 0 && !this.done,
      emit: (ev) => this.emit(ev),
      toast, rumble: (p, s, ms) => p && p.dev && input.rumble(p.dev, s, ms),
      restyle: (o) => styleObject(o, this.style),
    };
    this.mode = new MODES[cfg.mode](this.ctx);
    this.players.forEach((p, i) => this.mode.spawn(p, i));
    this.style = effStyle();
    applyStyle(this.mode.scene, renderer, this.style);
    this.ratio = pixelRatioFor(this.style, BASE_RATIO); this.maxRatio = this.ratio; this.perf = { t: 0, n: 0 };
    renderer.setPixelRatio(this.ratio); canvas.classList.toggle('pixel', !!STYLES[this.style].pixel);
    this.cams = (this.attract ? [null] : this.views).map(() => new THREE.PerspectiveCamera(65, 1, 0.1, 900));
    this.camFollow = 0; this.camT = 0;
    this.layout();
    this.onResize = () => this.layout(); addEventListener('resize', this.onResize);
    this.last = performance.now(); this.acc = 0;
    this.raf = requestAnimationFrame((t) => this.loop(t));
    renderer.shadowMap.enabled = !MOBILE && this.views.length <= 2;
    if (!this.attract) toast(MODES[cfg.mode].title, MODES[cfg.mode].goal, 3200);
  }
  isMine(id) { const p = this.players.find((q) => q.id === id); return p && p.local; }
  applyState(id, d) { const p = this.players.find((q) => q.id === id); if (p && !p.local) this.mode.remote(p, d); }
  removePlayer(id) { const i = this.players.findIndex((p) => p.id === id); if (i < 0) return; this.mode.remove && this.mode.remove(this.players[i]); this.players.splice(i, 1); }
  emit(ev) {
    if (!this.online) { this.mode.event(ev, null); return; }
    if (this.isHost) { this.receiveEvent(ev, 'host'); }
    else net.conn.send({ t: 'ev', ev });
  }
  receiveEvent(ev, from) {
    if (this.online && this.isHost) {
      // requests are decided by the host only; everything else is relayed to all
      if (!ev.req) net.conn.broadcast({ t: 'ev', ev, from });
      this.mode.event(ev, from);
    } else this.mode.event(ev, from);
  }
  // dynamic resolution: draw fewer pixels when frames are slow, more when there is headroom
  adapt(t) {
    const P = this.perf;
    if (!P.t0) { P.t0 = t; P.n = 0; return; }
    P.n++;
    if (t - P.t0 < 2000) return;
    const fps = (P.n * 1000) / (t - P.t0); P.t0 = t; P.n = 0;
    if (STYLES[this.style].pixel || document.hidden) return;
    let r = this.ratio;
    if (fps < 40) r = Math.max(0.5, r * 0.82); else if (fps > 57) r = Math.min(this.maxRatio, r * 1.1);
    if (Math.abs(r - this.ratio) < 0.02) return;
    this.ratio = r; renderer.setPixelRatio(r); renderer.setSize(innerWidth, innerHeight, false);
    if (this.comp) { this.comp.setPixelRatio(r); this.comp.setSize(innerWidth, innerHeight); }
  }
  layout() {
    const W = innerWidth, H = innerHeight, n = this.attract ? 1 : this.views.length;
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
    if (this.rects.length === 1) this.comp = makeComposer(renderer, this.mode.scene, this.cams[0], this.style, W, H);
  }
  loop(t) {
    if (!game || game !== this) return;
    this.raf = requestAnimationFrame((tt) => this.loop(tt));
    const dt = Math.min(0.05, (t - this.last) / 1000); this.last = t;
    this.adapt(t);
    // game clock: advances with frames (paused when the game is paused locally)
    if (this.started && !(this.paused && !this.online)) this.clock += dt; this.started = true;
    // pause / start buttons
    if (!this.attract) for (const p of this.views) if (input.pressed(p.dev, 'start')) { this.togglePause(); break; }
    const step = 1 / 60;
    this.acc += dt;
    let n = 0;
    while (this.acc >= step && n < 4) {
      if (this.mode.step) this.mode.step(step);
      for (const p of this.players) {
        if (!p.local) continue;
        const inp = p.bot ? null : (this.paused || !this.ctx.running() ? { x: 0, y: 0, a: false, b: false, c: false } : input.read(p.dev));
        this.mode.local(p, inp, step);
      }
      if (this.isHost && this.mode.hostTick) this.mode.hostTick(step, this.players);
      this.acc -= step; n++;
    }
    if (n >= 4) this.acc = 0;
    this.mode.frame(dt, t / 1000, this.players);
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
    if (!this.attract) this.lights(left);
    const H = innerHeight;
    if (this.attract) { // cinematic chase camera that hops between the computer drivers
      this.camT += dt; if (this.camT > 9) { this.camT = 0; this.camFollow = (this.camFollow + 1) % this.players.length; }
      const p = this.players[this.camFollow], cam = this.cams[0], k = p.k, a = 1 - Math.exp(-dt * 2.5);
      const fx = Math.cos(k.yaw), fz = -Math.sin(k.yaw), side = Math.sin(this.camT * 0.35) * 9;
      const tx = k.x - fx * 13 - fz * side, tz = k.z - fz * 13 + fx * side;
      cam.position.x += (tx - cam.position.x) * a; cam.position.y += (7.5 + (k.y || 0) - cam.position.y) * a; cam.position.z += (tz - cam.position.z) * a;
      if (Math.abs(cam.position.y - 7.5 - (k.y || 0)) > 25 || Math.hypot(cam.position.x - tx, cam.position.z - tz) > 80) cam.position.set(tx, 7.5 + (k.y || 0), tz); // first frame or a jump between drivers
      cam.lookAt(k.x + fx * 6, 1 + (k.y || 0), k.z + fz * 6); followSun(this.mode.scene, k.x, k.y || 0, k.z);
      followStyle(this.mode.scene, k.x, 0, k.z); this.draw(cam, 0, 0, innerWidth, H);
      if (this.players.every((q) => q.k && q.k.ft != null)) { this.dispose(); game = null; startAttract(); }
      return;
    }
    if (this.views[0] && this.views[0].k) sfx.engine(this.views[0].k.speed);
    // render each local viewport
    this.views.forEach((p, i) => {
      const [x, y, w, h] = this.rects[i], cam = this.cams[i];
      this.mode.camera(p, cam, dt);
      const pos = p.k || p.b; if (pos) followStyle(this.mode.scene, pos.x, pos.y || 0, pos.z);
      this.draw(cam, x, H - y - h, w, h);
      const el = $('v' + i); if (el) { const html = this.mode.hud(p, this.players); if (el._h !== html) { el.innerHTML = html; el._h = html; } }
    });
    input.endFrame();
    // finished?
    if (!this.done && !this.attract) {
      const res = this.mode.results(this.players);
      if (res) { this.done = true; setTimeout(() => this.showResults(res), 1200); }
    }
  }
  draw(cam, x, y, w, h) {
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
  togglePause() {
    this.paused = !this.paused;
    if (this.paused) { $('pauseHint').textContent = this.online ? 'La partie continue pour les autres joueurs.' : ''; show('pause'); } else show(null);
  }
  showResults(res) {
    $('resTitle').textContent = res.title;
    sfx.silence(); sfx.finish();
    $('ranking').innerHTML = res.rows.map((r, i) => `<li><span class="n">${i + 1}</span><span class="bar" style="--c:${hex(r.color)}"></span><span>${esc(r.name)}</span><span class="v">${esc(r.value)}</span></li>`).join('');
    $('again').hidden = this.online && !this.isHost;
    show('results');
  }
  dispose() {
    cancelAnimationFrame(this.raf); removeEventListener('resize', this.onResize);
    if (this.comp && this.comp.dispose) this.comp.dispose();
    this.mode.dispose && this.mode.dispose();
    this.mode.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.map && m.map.dispose(); m.dispose(); }); });
  }
}

$('resume').addEventListener('click', () => game && game.togglePause());
$('quit').addEventListener('click', () => { endGame(); if (net) leaveRoom(); else show('menu'); });
$('toMenu').addEventListener('click', () => { endGame(); if (net && net.host) { net.conn.broadcast({ t: 'menu' }); show('room'); renderRoom(); } else if (net) { show('room'); renderRoom(); } else show('menu'); });
$('again').addEventListener('click', () => {
  if (net && net.host) { const msg = { t: 'start', mode: modeId, seed: (Math.random() * 1e9) | 0, roster }; net.conn.broadcast(msg); startOnline(msg); }
  else if (!net) startLocal();
});

/* ---------- lobby polling: join with any device, start with Start ---------- */
function lobbyLoop() {
  requestAnimationFrame(lobbyLoop);
  if (screen === 'local') {
    const d = input.joinPress();
    if (d) {
      const s = localSlots.find((q) => q.dev === d);
      if (s && localSlots.length && input.read(d).start) startLocal(); else addLocal(d);
    }
  } else if (screen === 'pause' && game) {
    for (const p of game.views) if (input.pressed(p.dev, 'start')) { game.togglePause(); break; }
  } else if (!game) input.joinPress(); // keep edge state fresh
  if (!game || screen) input.endFrame();
}
startAttract();
window.__tr = { get game() { return game; } }; // handy for debugging in the console
lobbyLoop();
input.bindTouch($('touch'));

/* ---------- offline play ---------- */
// A service worker keeps the game in the browser so local play works without a connection.
function offlineLine(state) {
  const msg = ({ ready: 'Disponible hors ligne : la partie sur cet écran marche sans Internet.', off: 'Hors ligne : partie sur cet écran uniquement.', none: 'Ce navigateur ne garde pas le jeu hors ligne.', wait: 'Préparation du jeu hors ligne…' })[state];
  $('offlineMsg').textContent = !navigator.onLine && state !== 'none' ? 'Hors ligne : partie sur cet écran uniquement.' : msg;
  $('goOnline').classList.toggle('off', !navigator.onLine);
}
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  offlineLine(navigator.serviceWorker.controller ? 'ready' : 'wait');
  navigator.serviceWorker.register('sw.js').then((reg) => navigator.serviceWorker.ready).then((reg) => {
    // hand over every file the page loaded from the CDN (three.js modules, fonts) so they are cached too
    const warm = () => reg.active && reg.active.postMessage({ warm: performance.getEntriesByType('resource').map((e) => e.name) });
    navigator.serviceWorker.addEventListener('message', (e) => { if (e.data && e.data.ready) offlineLine('ready'); });
    if (document.readyState === 'complete') setTimeout(warm, 1500); else addEventListener('load', () => setTimeout(warm, 1500));
  }).catch(() => offlineLine('none'));
} else offlineLine('none');
addEventListener('online', () => offlineLine('ready'));
addEventListener('offline', () => offlineLine('off'));

// Invitation links: ?room=CODE opens the join form directly.
const room = new URLSearchParams(location.search).get('room');
if (room) { $('goOnline').click(); $('codeIn').value = room.toUpperCase(); }
