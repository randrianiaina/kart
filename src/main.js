// Tana Rush: menus, lobbies (local split-screen or online), game loop and networking glue.
import { THREE, makeRenderer, PLAYER_COLORS, MOBILE, followSun } from './gfx.js';
import { Input, RAW_MODES } from './input.js';
import { isPS, listHTML } from './controls.js';
import { hostRoom, joinRoom, makeCode } from './net.js';
import { Host, Guest } from './sync.js';
import { askPhoto, safePhoto } from './photo.js';
import { sfx } from './sfx.js';
import { styleObject, STYLES, applyStyle, followStyle, makeComposer, pixelRatioFor, resolveStyle } from './style.js';
import { TRACKS } from './tracks.js';
import { loadReal, realData } from './real.js';
import { VEHICLES, vehicleId, vehicleReady, loadVehicles } from './vehicles.js';
import * as Prog from './progress.js';
import { VARIANTS, variantOf, variantInfo, blend, levelName } from './variants.js';
import { humansReady, loadHumans, SKINS } from './human.js';
import { natureReady, loadNature } from './nature.js';
import { solo, renderSolo, gainHtml } from './solo.js';
import { VIEWS, SLIDERS, cam as camSet, saveCam, resetCam, nextView, applyCamera } from './cameras.js';
import Kart from './modes/kart.js';
import Platform from './modes/platform.js';
import Adventure from './modes/adventure.js';
import { setUltra } from './ultra.js';
import { cullFar } from './batch.js';
import { renderMirror, U as AIR, QUALITY, quality, setQuality, stepDown, fxTier, phoneShadows } from './light.js';
import { startOffline } from './offline.js';
import { HUD } from './hud.js';
import Foot, { SIZES } from './modes/foot.js';
import Fight from './modes/fight.js';
import Tennis from './modes/tennis.js';
import Moto from './modes/moto.js';
import Bmx from './modes/bmx.js';
import { BIKES, bikeId } from './bikes.js';

const MODES = { kart: Kart, platform: Platform, adventure: Adventure, foot: Foot, fight: Fight, tennis: Tennis, moto: Moto, bmx: Bmx };
const ICON = { kart: 'i-kart', platform: 'i-run', adventure: 'i-map', foot: 'i-ball', fight: 'i-fist', tennis: 'i-racket', moto: 'i-moto', bmx: 'i-bmx' };
const RACES = ['kart', 'moto']; // run on the circuits
const BOTS = ['kart', 'moto', 'bmx', 'platform']; // the computer may fill the start line
const MATCH = ['foot', 'fight', 'tennis', 'moto', 'bmx']; // games with their own options (size, length, level)
const $ = (id) => document.getElementById(id);
const input = new Input();
const canvas = $('c');
const renderer = makeRenderer(canvas);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let modeId = 'kart';
let styleId = 'auto', trackId = 'anosy', myVeh = 'kart', driveId = 'arcade';
try { const s = localStorage.getItem('tr-style'), t = localStorage.getItem('tr-track'); if (STYLES[s]) styleId = s; if (TRACKS[t]) trackId = t; myVeh = vehicleId(localStorage.getItem('tr-veh')); driveId = localStorage.getItem('tr-drive') === 'sim' ? 'sim' : 'arcade'; } catch (e) {}
const effStyle = () => resolveStyle(styleId, renderer, MOBILE);
const skinScreens = () => { document.body.classList.toggle('ultra', effStyle() === 'ultra'); document.querySelector('meta[name=theme-color]').content = effStyle() === 'ultra' ? '#241614' : '#14213d'; };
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
const photoFields = (o) => ({ sex: o.sex === 'woman' ? 'woman' : 'man', skin: SKINS.includes(o.skin) ? o.skin : SKINS[0], veh: vehicleId(o.veh), moto: bikeId(o.moto), face: safePhoto(o.face), tone: Number.isFinite(o.tone) ? o.tone : null, car: safePhoto(o.car), carTone: Number.isFinite(o.carTone) ? o.carTone : null });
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
  skinScreens();
  $('styles').innerHTML = Object.entries(STYLES).map(([k, s]) => `<button type="button" role="radio" aria-checked="${k === styleId}" class="${k === styleId ? 'on' : ''}" data-style="${k}">${s.name}</button>`).join('');
  $('styleHint').textContent = styleId === 'auto' ? `${STYLES[effStyle()].name}, choisi pour cet appareil. La résolution s’ajuste aussi pour rester fluide.` : STYLES[styleId].hint;
  $('styles').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    styleId = b.dataset.style; try { localStorage.setItem('tr-style', styleId); } catch (e) {}
    renderStyles();
    if (game && game.attract) { game.dispose(); game = null; startAttract(); }
  }));
  $('fxq').innerHTML = Object.entries(QUALITY).map(([k, n]) => `<button type="button" role="radio" aria-checked="${k === quality()}" class="${k === quality() ? 'on' : ''}" data-fx="${k}">${n}</button>`).join('');
  $('fxq').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { setQuality(b.dataset.fx); renderStyles(); if (game && game.attract) { game.dispose(); game = null; startAttract(); } }));
}
renderStyles();
// circuit choice (kart mode only); the race behind the menu shows the chosen circuit
function trackChips(el, enabled) {
  const chip = ([k, t]) => `<button type="button" role="radio" aria-checked="${k === trackId}" class="${k === trackId ? 'on' : ''}" data-track="${k}" ${enabled ? '' : 'disabled'}>${t.name.replace(' (carte réelle)', '')}</button>`;
  const all = Object.entries(TRACKS);
  el.innerHTML = `<div class="tgroup"><small>Sur la vraie carte</small><div class="styles">${all.filter(([, t]) => t.real).map(chip).join('')}</div></div>` +
    `<div class="tgroup"><small>Inspirés des quartiers et des communes</small><div class="styles">${all.filter(([, t]) => !t.real).map(chip).join('')}</div></div>`;
  el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => pickTrack(b.dataset.track, true)));
}
function renderTracks() { trackChips($('tracks'), true); $('trackHint').textContent = TRACKS[trackId].hint; $('trackBox').hidden = !RACES.includes(modeId); }
function pickTrack(t, mine) {
  if (!TRACKS[t] || t === trackId) return;
  trackId = t; if (mine) { try { localStorage.setItem('tr-track', t); } catch (e) {} }
  renderTracks(); if (screen === 'solo') refreshSolo(); if (screen === 'room') renderRoom(); if (mine) broadcastLobby();
  if (game && game.attract) { game.dispose(); game = null; startAttract(); }
}
renderTracks();
// vehicle and handling, in the menu and in the online room
function renderGarage() {
  const chips = (list, on, attr, off) => list.map(([k, name, lock]) => `<button type="button" role="radio" aria-checked="${k === on}" class="${k === on ? 'on' : ''}" data-${attr}="${k}" ${off || lock ? 'disabled' : ''}>${name}${lock ? `<small>niveau ${lock}</small>` : ''}</button>`).join('');
  const guest = net && !net.host;
  for (const el of document.querySelectorAll('.garage')) {
    el.hidden = modeId !== 'kart';
    el.innerHTML = `<p class="slabel">Véhicule</p><div class="styles" role="radiogroup" aria-label="Véhicule">${chips(Object.entries(VEHICLES).map(([k, v]) => [k, v.name, Prog.hasVehicle(k) ? 0 : v.level]), myVeh, 'car')}</div><p class="shint">${VEHICLES[myVeh].info}</p>` +
      `<p class="slabel">Conduite</p><div class="styles" role="radiogroup" aria-label="Conduite">${chips([['arcade', 'Arcade'], ['sim', 'Simulation']], driveId, 'drive', guest)}</div><p class="shint">${driveId === 'sim' ? 'Il faut freiner avant les virages ; B est le frein à main.' : 'Conduite facile, pour jouer tout de suite.'}</p>`;
    el.querySelectorAll('[data-car]').forEach((b) => b.addEventListener('click', () => pickVehicle(b.dataset.car)));
    el.querySelectorAll('[data-drive]').forEach((b) => b.addEventListener('click', () => { pickDrive(b.dataset.drive, true); broadcastLobby(); }));
  }
}
function pickVehicle(v) {
  if (!Prog.hasVehicle(vehicleId(v))) return;
  myVeh = vehicleId(v); try { localStorage.setItem('tr-veh', myVeh); } catch (e) {}
  if (localSlots[0]) { localSlots[0].veh = myVeh; renderSlots(); }
  if (net && net.host) { roster = roster.map((p) => (p.id === 'host' ? { ...p, veh: myVeh } : p)); broadcastLobby(); }
  else if (net) net.conn.send({ t: 'veh', veh: myVeh });
  renderGarage(); if (screen === 'solo') refreshSolo();
  if (game && game.attract) { game.dispose(); game = null; startAttract(); }
}
function pickDrive(d, mine) {
  driveId = d === 'sim' ? 'sim' : 'arcade'; if (mine) { try { localStorage.setItem('tr-drive', driveId); } catch (e) {} }
  renderGarage(); if (screen === 'solo') refreshSolo();
}
renderGarage();
// camera view and settings, shown in the menu and in the pause screen
function renderCamera() {
  for (const el of document.querySelectorAll('.cambox:not(#whoBox)')) {
    el.innerHTML = `<div class="styles" role="radiogroup" aria-label="Vue">${Object.entries(VIEWS).map(([k, v]) => `<button type="button" role="radio" aria-checked="${k === camSet.view}" class="${k === camSet.view ? 'on' : ''}" data-view="${k}">${v.name}</button>`).join('')}</div>` +
      SLIDERS.map((s) => `<label class="slider"><span>${s.label}</span><input type="range" min="${s.min}" max="${s.max}" step="${s.step}" value="${camSet[s.key]}" data-cam="${s.key}"></label>`).join('') +
      '<button type="button" class="ibtn" data-camreset>Réglages par défaut</button>';
    el.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { camSet.view = b.dataset.view; saveCam(); if (game && !game.attract) game.viewIds = game.viewIds.map(() => camSet.view); renderCamera(); }));
    el.querySelectorAll('[data-cam]').forEach((r) => r.addEventListener('input', () => { camSet[r.dataset.cam] = +r.value; saveCam(); document.querySelectorAll(`[data-cam="${r.dataset.cam}"]`).forEach((o) => { if (o !== r) o.value = r.value; }); }));
    el.querySelector('[data-camreset]').addEventListener('click', () => { resetCam(); if (game && !game.attract) game.viewIds = game.viewIds.map(() => camSet.view); renderCamera(); });
  }
}
renderCamera();
$('camBtn').addEventListener('click', (e) => { e.currentTarget.blur(); if (game && !game.attract) game.views.forEach((_, i) => game.cycleView(i)); });
document.querySelectorAll('#menu .mode').forEach((b) => b.addEventListener('click', () => pickMode(b.dataset.mode)));
function pickMode(m) {
  modeId = m; renderMatch(); modeHint();
  document.querySelectorAll('.mode').forEach((b) => { const on = b.dataset.mode === m; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  const mc = document.querySelector('.ultra #menu .modes .mode.on'); if (mc && innerWidth <= 860) mc.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  $('botsWrap').hidden = !BOTS.includes(m);
  if ($('trackBox')) $('trackBox').hidden = !RACES.includes(m);
}
$('helpBtn').addEventListener('click', (e) => { const o = $('menuFoot').classList.toggle('open'); $('helpBox').open = o; e.currentTarget.setAttribute('aria-expanded', o); });
document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => show('menu')));

/* ---------- local lobby ---------- */
/* ---------- the player's own body ---------- */
function renderWho() {
  const sex = myPhotos.sex === 'woman' ? 'woman' : 'man', skin = SKINS.includes(myPhotos.skin) ? myPhotos.skin : SKINS[0];
  $('whoBox').innerHTML = `<div class="styles" role="radiogroup" aria-label="Personnage">${[['man', 'Homme'], ['woman', 'Femme']].map(([k, n]) => `<button type="button" role="radio" aria-checked="${k === sex}" class="${k === sex ? 'on' : ''}" data-who="${k}">${n}</button>`).join('')}</div>` +
    `<div class="swatches wrap" role="radiogroup" aria-label="Teint">${SKINS.map((c, i) => `<button type="button" role="radio" aria-checked="${c === skin}" aria-label="Teint ${i + 1}" class="${c === skin ? 'on' : ''}" data-skin="${c}" style="background:${hex(c)}"></button>`).join('')}</div>`;
  $('whoBox').querySelectorAll('[data-who],[data-skin]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.who) myPhotos.sex = b.dataset.who; else myPhotos.skin = +b.dataset.skin; savePhotos(); renderWho(); }));
}
renderWho();

/* ---------- football and fight options ---------- */
const match = { variants: {}, size: 5, minutes: 3, versus: false, fighters: 2, diff: 'auto', games: 3, double: false, moto: 'scrambler' };
try { const m = JSON.parse(localStorage.getItem('tr-match') || '{}'); if (SIZES[m.size]) match.size = +m.size; if ([2, 3, 5].includes(m.minutes)) match.minutes = m.minutes; if ([2, 3, 4].includes(m.fighters)) match.fighters = m.fighters; if (Prog.LEVELS[m.diff]) match.diff = m.diff; if (m.variants) for (const k in VARIANTS) match.variants[k] = variantOf(k, m.variants[k]); match.versus = !!m.versus; match.double = !!m.double; match.moto = bikeId(m.moto); if ([2, 3, 6].includes(m.games)) match.games = m.games; } catch (e) {}
function modeHint() { $('modeHint').textContent = document.querySelector(`#menu [data-mode=${modeId}] span`).textContent; }
modeHint();
function renderMatch() { drawMatch($('matchBox'), false); if ($('roomMatch')) drawMatch($('roomMatch'), true); }
function drawMatch(el, online) {
  el.hidden = online && !net; if (el.hidden) { el.innerHTML = ''; return; }
  const vr = variantOf(modeId, match.variants[modeId]), info = variantInfo(modeId, vr);
  const box = (label, key, list) => `<div class="stylebox"><p class="slabel">${label}</p><div class="styles" role="radiogroup" aria-label="${label}">${list.map(([v, n]) => `<button type="button" role="radio" aria-checked="${v === match[key]}" class="${v === match[key] ? 'on' : ''}" data-m="${key}" data-v="${v}">${n}</button>`).join('')}</div></div>`;
  const diff = box('Difficulté de l’ordinateur', 'diff', Object.entries(Prog.LEVELS)) + (match.diff === 'auto' ? `<p class="shint">Le niveau suit vos résultats. En ce moment : ${Prog.skillName(modeId)}.</p>` : '');
  const guest = online && !net.host, head = guest ? `<p class="shint">Mode de jeu : ${info[1]}. ${info[2]}</p>` : `<div class="stylebox"><p class="slabel">Mode de jeu</p><div class="styles" role="radiogroup" aria-label="Mode de jeu">${VARIANTS[modeId].map(([k, n]) => `<button type="button" role="radio" aria-checked="${k === vr}" class="${k === vr ? 'on' : ''}" data-m="variant" data-v="${k}">${n}</button>`).join('')}</div><p class="shint">${info[2]}</p></div>`;
  const moto = () => box('Moto', 'moto', Object.entries(BIKES).map(([k, b]) => [k, b.name])) + `<p class="shint">${BIKES[match.moto].info}</p>`;
  if (guest) { el.innerHTML = head + (modeId === 'moto' ? moto() : ''); } else
  el.innerHTML = head + (modeId === 'kart' || modeId === 'adventure' ? '' : modeId === 'moto' ? moto() + (online ? '' : diff) : modeId === 'bmx' ? (online ? '' : diff) : modeId === 'platform' ? online ? '' : diff + '<p class="shint">En solo, trois coureurs de l’ordinateur prennent le départ avec vous.</p>' : modeId === 'foot'
    ? box('Format', 'size', Object.entries(SIZES).map(([k, s]) => [+k, s.name])) + (vr !== 'match' ? '' : box('Durée du match', 'minutes', [[2, '2 minutes'], [3, '3 minutes'], [5, '5 minutes']])) + box(online ? 'Équipes' : 'À plusieurs sur cet écran', 'versus', [[false, 'Dans la même équipe'], [true, 'Les uns contre les autres']]) + diff
    : modeId === 'tennis' ? (vr !== 'match' ? '' : box('Longueur du match', 'games', [[2, '2 jeux gagnants'], [3, '3 jeux gagnants'], [6, 'Set de 6 jeux']])) + (vr === 'targets' ? '' : box('Format', 'double', [[false, 'Simple'], [true, 'Double']])) + box(online ? 'Équipes' : 'À plusieurs sur cet écran', 'versus', [[false, 'Dans la même équipe'], [true, 'Les uns contre les autres']]) + diff + '<p class="shint">L’ordinateur complète les équipes. À plusieurs dans la même équipe, le match se joue en double.</p>'
    : vr === 'survival' ? diff : box('Combattants', 'fighters', [[2, 'Duel'], [3, 'À 3'], [4, 'À 4']]) + diff + '<p class="shint">L’ordinateur complète les places libres.</p>');
  el.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.m, v = b.dataset.v; if (k === 'variant') match.variants[modeId] = v; else match[k] = k === 'diff' || k === 'moto' ? v : k === 'versus' || k === 'double' ? v === 'true' : +v;
    try { localStorage.setItem('tr-match', JSON.stringify(match)); } catch (e) {}
    if (k === 'variant' && net && net.host) broadcastLobby(); if (k === 'moto' && net) { if (net.host) { roster = roster.map((p) => (p.id === 'host' ? { ...p, moto: v } : p)); broadcastLobby(); } else net.conn.send({ t: 'veh', veh: myVeh, moto: v }); }
    renderMatch(); const f = el.querySelector(`[data-m="${k}"].on`); if (f) f.focus({ preventScroll: true });
  }));
}

/* ---------- solo ---------- */
function setColor(c) { myColor = c; try { localStorage.setItem('tr-color', c); } catch (e) {} if (game && game.attract) { game.dispose(); game = null; startAttract(); } }
function refreshSolo() { renderSolo({ rules: variantOf('kart', match.variants.kart), pickRules: (v) => { match.variants.kart = v; try { localStorage.setItem('tr-match', JSON.stringify(match)); } catch (e) {} renderMatch(); }, track: trackId, veh: myVeh, drive: driveId, color: myColor, pickTrack: (t) => pickTrack(t, true), pickColor: setColor, refresh: refreshSolo }); }
function openSolo() { renderGarage(); refreshSolo(); show('solo'); $('solo').querySelector('.panel').scrollTop = 0; }
$('goSolo').addEventListener('click', () => { if (modeId === 'kart') openSolo(); else startSolo('free'); });
$('soloGo').addEventListener('click', () => startSolo(solo.tab));
let lastSolo = 'race';
function startSolo(kind) {
  lastSolo = kind;
  const seed = (Math.random() * 1e9) | 0, variant = variantOf(modeId, match.variants[modeId]);
  if (variant === 'duel') { toast('Le duel se joue à plusieurs', 'Choisissez « Sur cet écran » ou « En ligne », ou un autre mode de jeu.', 3800); return; }
  const me = (veh) => [{ id: 'L0', name: myName || 'Vous', color: myColor, dev: 'any', local: true, ...photoFields({ ...myPhotos, veh, moto: match.moto }) }];
  if (kind === 'free') return startGame({ mode: modeId, track: trackId, drive: driveId, seed, players: me(myVeh), bots: modeId !== 'kart' && BOTS.includes(modeId), solo: { kind, diff: match.diff }, opt: { ...match, versus: false, variant } });
  if (kind === 'cup') {
    if (!Prog.P.cup) Prog.startCup(solo.cup, solo.diff, driveId, myVeh);
    const C = Prog.P.cup;
    return startGame({ mode: 'kart', track: Prog.CUPS[C.id].tracks[C.i], drive: C.drive, seed, players: me(C.veh), bots: true, solo: { kind, diff: C.diff, cup: C.id } });
  }
  // the time trial always uses the same seed, so that the boost pads never move
  if (kind === 'trial') return startGame({ mode: 'kart', track: trackId, drive: driveId, seed: 2026, players: me(myVeh), solo: { kind, diff: 'normal' } });
  startGame({ mode: 'kart', track: trackId, drive: driveId, seed, players: me(myVeh), bots: true, solo: { kind: 'race', diff: solo.diff }, opt: { variant: variantOf('kart', match.variants.kart) } });
}
$('goLocal').addEventListener('click', () => { localSlots = []; renderSlots(); $('touchJoin').hidden = !MOBILE; $('botsWrap').hidden = !BOTS.includes(modeId); show('local'); });
$('touchJoin').addEventListener('click', () => { input.touch.active = true; addLocal('touch'); });
function addLocal(dev) {
  if (localSlots.length >= 4 || localSlots.some((s) => s.dev === dev)) return;
  // the first player starts with this device's saved photos
  localSlots.push({ dev, name: 'J' + (localSlots.length + 1), color: PLAYER_COLORS[localSlots.length], ...(localSlots.length ? { sex: localSlots.length % 2 ? 'woman' : 'man', skin: SKINS[localSlots.length % 6] } : myPhotos), veh: myVeh });
  input.rumble(dev, 0.5, 120);
  renderSlots();
}
function renderSlots() {
  $('slots').innerHTML = [0, 1, 2, 3].map((i) => {
    const s = localSlots[i];
    return s ? `<div class="slot" style="--c:${hex(s.carTone ?? s.color)}"><div class="who"><span class="av" style="--c:${hex(s.color)}">${s.face ? `<img src="${s.face}" alt="">` : i + 1}</span><b>Joueur ${i + 1}</b></div><small>${esc(input.label(s.dev))}</small><div class="sbtns"><button type="button" class="ibtn ${s.face ? 'has' : ''}" data-ph="face" data-i="${i}"><svg><use href="#i-cam"/></svg>Visage</button><button type="button" class="ibtn ${s.car ? 'has' : ''}" data-ph="car" data-i="${i}"><svg><use href="#i-car"/></svg>Voiture</button></div>${modeId === 'kart' ? `<button type="button" class="ibtn" data-veh="${i}" aria-label="Changer de véhicule">${VEHICLES[s.veh].name} ⟳</button>` : ''}</div>`
      : `<div class="slot empty">Joueur ${i + 1}<br>appuie sur A pour rejoindre</div>`;
  }).join('');
  $('startLocal').disabled = !localSlots.length;
  $('slots').querySelectorAll('[data-veh]').forEach((b) => b.addEventListener('click', () => { const s = localSlots[+b.dataset.veh], ids = Object.keys(VEHICLES).filter(Prog.hasVehicle); s.veh = ids[(ids.indexOf(s.veh) + 1) % ids.length]; renderSlots(); }));
  $('slots').querySelectorAll('[data-ph]').forEach((b) => b.addEventListener('click', async () => { if (await takePhoto(localSlots[+b.dataset.i], b.dataset.ph)) renderSlots(); }));
}
$('startLocal').addEventListener('click', () => startLocal());
function startLocal() {
  if (!localSlots.length) return;
  const players = localSlots.map((s, i) => ({ id: 'L' + i, name: s.name, color: s.color, dev: s.dev, local: true, ...photoFields({ ...s, moto: i ? s.moto : match.moto }) }));
  const variant = variantOf(modeId, match.variants[modeId]); if (variant === 'duel' && players.length < 2) { toast('Le duel se joue à plusieurs', 'Un deuxième joueur doit appuyer sur A pour rejoindre.', 3500); return; }
  startGame({ mode: modeId, track: trackId, drive: driveId, seed: (Math.random() * 1e9) | 0, players, bots: BOTS.includes(modeId) && ($('bots').checked || (variant === 'knock' && players.length < 2)), opt: { ...match, variant, diff: modeId === 'kart' ? solo.diff : match.diff } });
}

/* ---------- online ---------- */
$('goOnline').addEventListener('click', () => {
  if (!navigator.onLine) { toast('Pas de connexion', 'Le jeu en ligne a besoin d’Internet. Jouez sur cet écran, avec manettes ou contre l’ordinateur.', 4000); return; } $('name').value = myName; renderSwatches(); renderMyPhotos(); $('netErr').textContent = ''; show('online'); });
function renderMyPhotos() { $('myFace').classList.toggle('has', !!myPhotos.face); $('myCar').classList.toggle('has', !!myPhotos.car); $('myFace').querySelector('span').textContent = myPhotos.face ? 'Visage ajouté' : 'Mon visage'; $('myCar').querySelector('span').textContent = myPhotos.car ? 'Voiture ajoutée' : 'Ma voiture'; }
$('myFace').addEventListener('click', async () => { if (await takePhoto(myPhotos, 'face')) { savePhotos(); renderMyPhotos(); } });
$('myCar').addEventListener('click', async () => { if (await takePhoto(myPhotos, 'car')) { savePhotos(); renderMyPhotos(); } });
function renderSwatches() {
  $('swatches').innerHTML = Prog.PAINTS.map((p) => p.c).filter(Prog.hasPaint).map((c) => `<button type="button" role="radio" aria-label="Couleur" aria-checked="${c === myColor}" class="${c === myColor ? 'on' : ''}" data-c="${c}" style="background:${hex(c)}"></button>`).join('');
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
    roster = [{ id: 'host', name: myName, color: myColor, ...photoFields({ ...myPhotos, veh: myVeh, moto: match.moto }) }];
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
    conn.send({ t: 'hello', name: myName, color: myColor, ...photoFields({ ...myPhotos, veh: myVeh, moto: match.moto }) });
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
  trackChips($('roomTracks'), net && net.host); $('roomTracks').hidden = !RACES.includes(modeId);
  renderGarage(); renderMatch();
}
function broadcastLobby() { if (net && net.host) { net.conn.broadcast({ t: 'lobby', mode: modeId, variant: variantOf(modeId, match.variants[modeId]), track: trackId, drive: driveId, roster }); renderRoom(); } }
$('copyLink').addEventListener('click', async () => {
  const url = location.origin + location.pathname + '?room=' + net.code + (location.search.includes('net=tabs') ? '&net=tabs' : '');
  try { await navigator.clipboard.writeText(url); toast('Lien copié', url, 2500); } catch (e) { toast('Lien d’invitation', url, 5000); }
});
$('leave').addEventListener('click', () => leaveRoom());
function leaveRoom() { if (net) { try { net.conn.close(); } catch (e) {} } net = null; roster = []; if (game) endGame(); show('menu'); }
$('startOnline').addEventListener('click', () => {
  if (!net || !net.host) return;
  launchOnline();
});
function launchOnline() {
  const msg = { t: 'start', mode: modeId, track: trackId, drive: driveId, seed: (Math.random() * 1e9) | 0, roster, opt: onlineOpt() };
  net.conn.broadcast(msg); startOnline(msg);
}
// enough footballers or fighters for everybody in the room
function onlineOpt() {
  const o = { ...match, variant: variantOf(modeId, match.variants[modeId]), level: Prog.levelFor(modeId, match.diff) }, n = roster.length; if (n < 2 && ['duel', 'knock'].includes(o.variant)) o.variant = VARIANTS[modeId][0][0]; const side = match.versus ? Math.ceil(n / 2) : n;
  while (o.size < 11 && side > o.size - 1) o.size = { 3: 5, 5: 7, 7: 11 }[o.size]; o.fighters = Math.max(o.fighters, n); return o;
}

// Host: messages from clients
function hostMsg(from, m) {
  if (m.t === 'hello') {
    if (roster.length >= 6) return;
    roster = roster.filter((p) => p.id !== from).concat({ id: from, name: String(m.name || 'Joueur').slice(0, 14), color: Prog.PAINTS.some((p) => p.c === m.color) ? m.color : PLAYER_COLORS[roster.length % 6], ...photoFields(m) });
    broadcastLobby();
    if (game && !game.attract && game.sync) net.conn.send(from, { t: 'wait' }); // these games start with everybody
    else if (game && !game.attract) net.conn.send(from, { t: 'start', mode: game.modeId, track: game.track, drive: game.drive, seed: game.seed, roster, late: true });
  } else if (m.t === 'veh') {
    roster = roster.map((p) => (p.id === from ? { ...p, veh: vehicleId(m.veh), moto: bikeId(m.moto || p.moto) } : p)); broadcastLobby();
  } else if (m.t === 's' && game && !game.attract) {
    if (game.sync) { const p = game.players.find((q) => q.id === from); if (p) game.sync.input(p, m.d); return; }
    game.applyState(from, m.d);
    net.conn.broadcast({ t: 's', id: from, d: m.d });
  } else if (m.t === 'ev' && game && !game.attract) {
    game.receiveEvent(m.ev, from);
  }
}
// Client: messages from the host
function clientMsg(m) {
  if (m.t === 'lobby') { roster = m.roster; if (MODES[m.mode]) match.variants[m.mode] = variantOf(m.mode, m.variant); pickMode(m.mode); pickTrack(m.track, false); pickDrive(m.drive, false); if (screen === 'room') renderRoom(); }
  else if (m.t === 'start') { roster = m.roster; startOnline(m); }
  else if (m.t === 'w') { if (game && !game.attract && game.sync) game.sync.receive(m); }
  else if (m.t === 'wait') toast('Partie en cours', 'Vous jouerez dès la prochaine partie.', 5000);
  else if (m.t === 's' && game && !game.attract) { if (Number.isFinite(m.k)) game.follow(m.k); if (!game.isMine(m.id)) game.applyState(m.id, m.d); }
  else if (m.t === 'ev' && game && !game.attract) game.receiveEvent(m.ev, m.from);
  else if (m.t === 'left' && game) game.removePlayer(m.id);
  else if (m.t === 'menu') { if (game) endGame(); show('room'); renderRoom(); }
}
function startOnline(m) {
  const myId = net.host ? 'host' : net.conn.id;
  const players = m.roster.map((p) => ({ id: p.id, name: p.name, color: p.color, local: p.id === myId, dev: p.id === myId ? 'any' : null, ...photoFields(p) }));
  // two players never share a colour
  players.forEach((p, i) => { const used = players.slice(0, i).map((q) => q.color); if (used.includes(p.color)) p.color = PLAYER_COLORS.find((c) => !used.includes(c) && !players.some((q) => q.color === c)) ?? p.color; });
  pickMode(m.mode); pickTrack(m.track, false); pickDrive(m.drive, false);
  startGame({ mode: m.mode, track: m.track, drive: m.drive, seed: m.seed, players, bots: false, online: true, opt: m.opt });
}

/* ---------- game ---------- */
// Real districts load their map file first (a second or two the first time, then cached).
function needsMap(cfg) { const t = RACES.includes(cfg.mode) && TRACKS[cfg.track]; return t && t.real && !realData(t.real) ? t.real : null; }
function startGame(cfg) {
  const map = needsMap(cfg);
  if (map) { toast('Chargement de la carte', TRACKS[cfg.track].name, 2000); loadReal(map).then(() => startGame(cfg)).catch(() => { toast('Carte réelle indisponible', 'Vérifiez la connexion puis réessayez.', 3500); }); return; }
  if (!cfg.noArt && !(humansReady() && natureReady())) { toast('Chargement des décors', 'Personnages, arbres et textures', 2500); Promise.all([loadHumans(), loadNature()]).then(() => startGame(cfg)).catch(() => startGame({ ...cfg, noArt: true })); return; }
  const cars = cfg.mode === 'kart' ? cfg.players.map((p) => vehicleId(p.veh)) : [];
  if (!vehicleReady(cars) && !cfg.noModel) { toast('Chargement du véhicule', VEHICLES.gt.name, 2000); loadVehicles(cars).then(() => startGame(cfg)).catch(() => startGame({ ...cfg, noModel: true })); return; }
  if (!renderer) { toast('3D indisponible', 'Ce navigateur ne peut pas afficher la 3D. Essayez Chrome, Edge ou Firefox à jour.', 5000); return; }
  if (game) game.dispose();
  game = new Game(cfg);
  show(null);
  input.layout = !cfg.attract && RAW_MODES.includes(cfg.mode) ? cfg.mode : null; input.touchR = 0; touchLabels(cfg.mode); $('touch').classList.toggle('on', MOBILE || cfg.players.some((p) => p.dev === 'touch'));
}
// what each button does, written on it
const TOUCH = { kart: ['Gaz', 'Déraper', 'Objet'], moto: ['Gaz', 'Cabrer', 'Turbo'], bmx: ['Sauter', 'Frein', 'Figure'], platform: ['Sauter', 'Courir', 'Élan'], adventure: ['Sauter', 'Courir', 'Élan'], foot: ['Passe', 'Sprint', 'Tir'], fight: ['Sauter', 'Parer', 'Frapper'], tennis: ['Lifté', 'Coupé', 'À plat'] };
// football and brawl: six buttons, in the order they are drawn
const TOUCH6 = { foot: [['L1', 'Changer'], ['N', 'Profondeur'], ['E', 'Centre, tacle'], ['R2', 'Sprint'], ['W', 'Tir'], ['S', 'Passe, presser']], fight: [['R1', 'Spécial'], ['S', 'Projeter'], ['L1', 'Coup lourd'], ['W', 'Garde'], ['E', 'Pied'], ['N', 'Poing']] };
function touchLabels(mode) { const six = TOUCH6[mode]; $('touch').classList.toggle('six', !!six); if (six) document.querySelectorAll('#touch [data-r]').forEach((b, i) => { b.dataset.r = six[i][0]; b.innerHTML = `<span>${six[i][1]}</span>`; }); const L = TOUCH[mode]; ['a', 'b', 'c'].forEach((k, i) => { const b = document.querySelector(`#touch [data-k=${k}]`); if (b && L) b.innerHTML = `<span>${L[i]}</span>`; }); }
function endGame() { input.layout = null; if (game) game.dispose(); game = null; $('hud').innerHTML = ''; $('count').classList.remove('on'); $('go').classList.remove('on'); sfx.silence(); startAttract(); }

/* ---------- attract mode: a race between computer drivers behind the menu ---------- */
let artTried = false;
function startAttract() {
  if (!renderer || game) return;
  const map = needsMap({ mode: 'kart', track: trackId });
  if (map) { loadReal(map).then(() => startAttract()).catch(() => {}); return; }
  if (!vehicleReady([myVeh])) loadVehicles([myVeh]).then(() => { if (game && game.attract) { game.dispose(); game = null; startAttract(); } }).catch(() => {});
  if (!artTried && !(humansReady() && natureReady())) { artTried = true; Promise.all([loadHumans(), loadNature()]).catch(() => {}).then(() => startAttract()); return; }
  game = new Game({ mode: 'kart', track: trackId, drive: 'arcade', seed: 7, players: [], bots: true, attract: true });
}

class Game {
  constructor(cfg) {
    this.modeId = cfg.mode; this.track = TRACKS[cfg.track] ? cfg.track : 'anosy'; this.seed = cfg.seed; this.online = !!cfg.online;
    this.isHost = !cfg.online || (net && net.host);
    this.players = cfg.players.map((p) => ({ ...p }));
    this.drive = cfg.drive === 'sim' ? 'sim' : 'arcade';
    this.solo = cfg.solo || null;
    const taken = this.players.map((p) => p.color), free = PLAYER_COLORS.filter((c) => !taken.includes(c));
    if (cfg.bots) { const n = Math.max(0, 4 - this.players.length); for (let i = 0; i < n; i++) this.players.push({ id: 'B' + i, name: ['Rado', 'Fara', 'Hery', 'Voahangy'][i], color: free[i % free.length], bot: true, local: true,
      // opponents drive the same vehicle as the first player; the demo behind the menu shows them all
      sex: i % 2 ? 'woman' : 'man', skin: SKINS[(i + 2) % 6],
      veh: cfg.attract ? [myVeh, 'formula', 'taxi', 'buggy'][i] : vehicleId(cfg.players[0] && cfg.players[0].veh) }); }
    this.attract = !!cfg.attract;
    this.views = this.players.filter((p) => p.local && !p.bot);
    this.shared = !!MODES[cfg.mode].shared; // one camera for everybody
    this.screens = this.shared ? this.views.slice(0, 1) : this.views;
    this.clock = cfg.attract ? 1 : -3.6; // seconds since the start signal
    this.lit = 0;
    this.lastSend = 0; this.done = false; this.paused = false;
    // 0 easy, 1 normal, 2 hard; the automatic level lies anywhere in between
    const asked = (this.solo && this.solo.diff) || (cfg.opt && cfg.opt.diff) || 'normal', level = cfg.opt && cfg.opt.level != null ? +cfg.opt.level || 0 : Prog.levelFor(cfg.mode, asked); this.auto = asked === 'auto' && !this.online;
    this.ctx = {
      opt: cfg.opt || {}, variant: variantOf(cfg.mode, cfg.opt && cfg.opt.variant), level, diffId: levelName(level),
      solo: !!this.solo, diff: this.solo || (cfg.opt && cfg.opt.diff && cfg.bots) ? blend(Prog.DIFFS, level) : null, trial: !!this.solo && this.solo.kind === 'trial',
      goals: this.solo && this.solo.kind === 'trial' ? (Prog.targets(this.track, this.drive, vehicleId(cfg.players[0].veh)) || []).map((g, i) => [Prog.MEDALS[3 - i], g]) : null,
      renderer, sfx, seed: this.seed, track: this.track, drive: this.drive, isHost: this.isHost, online: this.online,
      time: () => this.clock,
      running: () => this.clock >= 0 && !this.done,
      emit: (ev) => this.emit(ev),
      toast, rumble: (p, s, ms) => p && p.dev && input.rumble(p.dev, s, ms),
      // what the player holds, for the controls shown on screen
      device: (p) => (p.dev === 'kb2' ? 'kb2' : p.dev === 'kb1' ? 'kb1' : p.dev === 'touch' || (MOBILE && !input.pads().length) ? 'touch' : (p.dev || '').startsWith('gp') || input.pads().length ? 'pad' : 'kb1'),
      ps: (p) => isPS(input.padId(p.dev)),
      fps: () => this.fps || 0,
      restyle: (o) => styleObject(o, this.style),
    };
    // games decided by the host: see sync.js
    if (this.online && MODES[cfg.mode].synced) { this.sync = this.isHost ? new Host(this, net.conn) : new Guest(this, net.conn, sfx, net.conn.id); if (this.isHost) this.sync.wrap(this.ctx, sfx); else this.ctx.lag = () => this.sync.lag(); }
    this.ctx.ultra = effStyle() === 'ultra'; // the town with its balconies and its trees, in every style except the two made of blocks
    this.ctx.rich = !['lowpoly', 'voxel'].includes(effStyle()); setUltra(this.ctx.ultra, this.ctx.rich);
    document.body.dataset.mode = cfg.mode;
    this.mode = new MODES[cfg.mode](this.ctx);
    // against the computer, a solo player starts from the back of the grid
    const last = this.solo && cfg.bots ? this.players.length - 1 : 0;
    this.players.forEach((p, i) => this.mode.spawn(p, last ? last - i : i));
    if (this.mode.begin) this.mode.begin();
    if (this.ctx.trial) { const g = Prog.ghostOf(this.track, this.drive, vehicleId(cfg.players[0].veh)); if (g && Array.isArray(g.d) && g.d.length > 8) this.mode.setGhost(g); }
    this.style = effStyle();
    applyStyle(this.mode.scene, renderer, this.style);
    this.ratio = pixelRatioFor(this.style, BASE_RATIO); this.maxRatio = this.ratio; this.perf = { t: 0, n: 0 };
    renderer.setPixelRatio(this.ratio); canvas.classList.toggle('pixel', !!STYLES[this.style].pixel);
    this.cams = (this.attract ? [null] : this.screens).map(() => new THREE.PerspectiveCamera(65, 1, 0.1, 900));
    this.camFollow = 0; this.camT = 0;
    // the mode drives a hidden rig per view; the drawn camera applies the chosen view to it
    // behind the menu the race is already under way, away from the start gantry
    if (this.attract) for (let i = 0; i < 420; i++) for (const p of this.players) this.mode.local(p, null, 1 / 60);
    this.rigs = this.cams.map(() => new THREE.PerspectiveCamera(65, 1, 0.1, 900));
    this.viewIds = this.cams.map(() => camSet.view);
    document.body.classList.toggle('shared', this.shared); document.body.classList.toggle('multi', this.views.length > 1 || this.shared);
    this.layout();
    this.onResize = () => this.layout(); addEventListener('resize', this.onResize);
    this.last = performance.now(); this.acc = 0;
    this.raf = requestAnimationFrame((t) => this.loop(t));
    renderer.shadowMap.enabled = (MOBILE ? phoneShadows(renderer) && this.screens.length < 2 : this.screens.length <= 2);
    if (this.solo && this.solo.kind === 'cup') toast(Prog.CUPS[this.solo.cup].name, `Course ${Prog.P.cup.i + 1} sur ${Prog.CUPS[this.solo.cup].tracks.length} : ${TRACKS[this.track].name}`, 3200);
    else if (this.ctx.trial) toast('Contre-la-montre', this.mode.ghost ? 'Battez votre record, rejoué par la voiture transparente.' : 'Trois tours, seul en piste.', 3200);
    else if (!this.attract) { const v = this.ctx.variant, i = variantInfo(cfg.mode, v), first = v === VARIANTS[cfg.mode][0][0]; toast(first ? MODES[cfg.mode].title : i[1], first ? MODES[cfg.mode].goal : i[2], first ? 3200 : 4200); }
  }
  // before the green light only the accelerator counts, for the start boost
  early(p) { const i = this.done ? {} : input.read(p.dev); return { x: 0, y: 0, a: false, b: false, c: false, pre: !!(i.a || i.y < -0.4 || (i.gas || 0) > 0.35) }; }
  // online races share the host's clock: same start, same street traffic
  follow(k) { const d = k + 0.05 - this.clock; if (this.done) return; if (Math.abs(d) > 0.4) this.clock += d; else this.clock += d * 0.06; }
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
    const fps = (P.n * 1000) / (t - P.t0); P.t0 = t; P.n = 0; this.fps = Math.round(fps);
    if (STYLES[this.style].pixel || document.hidden) return;
    let r = this.ratio;
    if (MOBILE && fps < 32 && r < this.maxRatio * 0.72 && renderer.shadowMap.enabled && quality() !== 'high') { renderer.shadowMap.enabled = false; this.mode.scene.traverse((o) => { if (o.isDirectionalLight) o.castShadow = false; }); }
    // still slow at a reduced resolution: give up the heaviest effects first
    if (fps < 38 && r < this.maxRatio * 0.72) { this.slow = (this.slow || 0) + 1; if (this.slow > 1 && stepDown()) { this.slow = 0; r = Math.min(this.maxRatio, r * 1.3); this.ratio = r; renderer.setPixelRatio(r); this.layout(); return; } } else this.slow = 0;
    if (fps < 40) r = Math.max(0.5, r * 0.82); else if (fps > 57) r = Math.min(this.maxRatio, r * 1.1);
    if (Math.abs(r - this.ratio) < 0.02) return;
    this.ratio = r; renderer.setPixelRatio(r); renderer.setSize(innerWidth, innerHeight, false);
    if (this.comp) { this.comp.setPixelRatio(r); this.comp.setSize(innerWidth, innerHeight); }
  }
  layout() {
    const W = innerWidth, H = innerHeight, n = this.attract ? 1 : this.screens.length;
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
  loop(t, back) {
    if (!game || game !== this) return;
    if (!back) this.raf = requestAnimationFrame((tt) => this.loop(tt));
    const dt = Math.max(0, Math.min(0.05, (t - this.last) / 1000)); this.last = t;
    this.adapt(t);
    // game clock: advances with frames (paused when the game is paused locally)
    if (this.started && !(this.paused && !this.online)) this.clock += dt; this.started = true;
    if (!this.attract && !this.shared) this.views.forEach((p, i) => { if (input.pressed(p.dev, 'view')) this.cycleView(i); });
    // pause / start buttons
    if (!this.attract) for (const p of this.views) if (input.pressed(p.dev, 'start')) { this.togglePause(); break; }
    const step = 1 / 60; if (document.hidden) this.hiddenAt = t;
    // a paused game stands still, computer players included (online, the others keep playing)
    if (!(this.paused && !this.online)) this.acc += dt;
    let n = 0;
    while (this.acc >= step && n < 4) {
      if (this.mode.step) this.mode.step(step);
      for (const p of this.players) {
        if (!p.local) continue;
        const inp = p.bot ? null : (this.paused ? { x: 0, y: 0, a: false, b: false, c: false } : this.ctx.running() ? input.read(p.dev) : this.early(p));
        this.mode.local(p, inp, step);
      }
      if (this.isHost && this.sync) this.sync.step(this.players);
      if (this.isHost && this.mode.hostTick) this.mode.hostTick(step, this.players);
      this.acc -= step; n++;
    }
    if (n >= 4) this.acc = 0;
    if (this.sync && !this.isHost) { const p = this.views[0]; if (p) this.sync.controls(p, t); const k = this.sync.advance(dt); this.clock = k == null ? Math.min(this.clock, -0.1) : k; }
    this.mode.frame(this.paused && !this.online ? 0 : dt, t / 1000, this.players);
    // network: send my players (and bots/enemies when hosting) 20 times a second
    if (this.sync) { if (this.isHost) this.sync.send(t); }
    else if (this.online && t - this.lastSend > 50) {
      this.lastSend = t;
      for (const p of this.players) {
        if (!p.local) continue;
        const d = this.mode.pack(p);
        if (this.isHost) net.conn.broadcast({ t: 's', id: p.id, d, k: p === this.views[0] ? +this.clock.toFixed(3) : undefined }); else net.conn.send({ t: 's', id: p.id, d });
      }
    }
    // countdown
    const left = -this.clock;
    if (!this.attract) this.lights(left);
    const H = innerHeight;
    if (this.attract) { // cinematic chase camera that hops between the computer drivers
      this.camT += dt; if (this.camT > 9) { this.camT = 0; this.camFollow = (this.camFollow + 1) % this.players.length; }
      const p = this.players[this.camFollow], cam = this.cams[0], k = p.k, a = 1 - Math.exp(-dt * 2.5);
      const fx = Math.cos(k.yaw), fz = -Math.sin(k.yaw), U = this.ctx.ultra, side = Math.sin(this.camT * 0.35) * (U ? 3 : 9), back = U ? 8.5 : 13, up = U ? 2.7 : 7.5;
      const tx = k.x - fx * back - fz * side, tz = k.z - fz * back + fx * side;
      cam.position.x += (tx - cam.position.x) * a; cam.position.y += (up + (k.y || 0) - cam.position.y) * a; cam.position.z += (tz - cam.position.z) * a;
      if (Math.abs(cam.position.y - up - (k.y || 0)) > 25 || Math.hypot(cam.position.x - tx, cam.position.z - tz) > 80) cam.position.set(tx, up + (k.y || 0), tz); // first frame or a jump between drivers
      cam.lookAt(k.x + fx * 6, 1 + (k.y || 0), k.z + fz * 6); followSun(this.mode.scene, k.x, k.y || 0, k.z);
      followStyle(this.mode.scene, k.x, 0, k.z); this.draw(cam, 0, 0, innerWidth, H);
      if (this.players.every((q) => q.k && q.k.ft != null)) { this.dispose(); game = null; startAttract(); }
      return;
    }
    if (this.views[0] && this.views[0].k) {
      const p0 = this.views[0], k = p0.k, quiet = this.paused && !this.online;
      if (quiet) sfx.silence(); else sfx.drive({ rpm: k.rpm, gas: k.gas || 0, speed: k.speed, skid: k.skid || 0, off: Math.abs(k.lat || 0) > 8.4, size: k.V.gears > 5 ? 0.85 : k.V.top < 34 ? 1.15 : 1 });
      if (this.comp && this.comp.final) this.comp.final.uBlur.value = quiet ? 0 : Math.max(0, Math.min(0.13, (Math.abs(k.speed) - 16) * 0.0032)) * (this.ctx.ultra ? 0.5 : 1) + (k.boost > 0 ? 0.03 : 0);
    }
    // render each local viewport
    this.screens.forEach((p, i) => {
      const [x, y, w, h] = this.rects[i], cam = this.cams[i];
      // a player who is out of the game follows one who is still in it
      const who = this.mode.watch ? this.mode.watch(p) : p, rig = this.rigs[i]; this.mode.camera(who, rig, dt);
      applyCamera(cam, rig, who, this.viewIds[i], this.mode);
      // from the driver's seat, one's own driver must not block the view
      const own = (who.mesh && who.mesh.userData.hide) || [], inside = this.viewIds[i] === 'cockpit';
      own.forEach((o) => (o.visible = !inside)); if (who.tag) who.tag.visible = !inside;
      const pos = who.k || who.b; if (pos) followStyle(this.mode.scene, pos.x, pos.y || 0, pos.z);
      this.draw(cam, x, H - y - h, w, h);
      own.forEach((o) => (o.visible = true)); if (who.tag) who.tag.visible = true;
      const el = $('v' + i); if (el) { const html = this.ctx.ultra && HUD[this.modeId] ? HUD[this.modeId](this.mode, p, this.players) : this.mode.hud(p, this.players); if (el._h !== html) { el.innerHTML = html; el._h = html; } }
    });
    input.endFrame();
    // finished?
    if (!this.done && !this.attract) {
      const res = this.mode.results(this.players);
      if (res) { this.done = true; setTimeout(() => this.showResults(res), 1200); }
    }
  }
  draw(cam, x, y, w, h) {
    if (document.hidden) return;
    cullFar(this.mode.scene, cam); AIR.fxT.value = this.clock % 3600; if (this.mode.scene.userData.slope) AIR.fxMist.value.y = cam.position.y - 4; // hills: the mist follows the road
    if (this.comp && fxTier(renderer) > 1 && this.mode.scene.userData.air) renderMirror(renderer, this.mode.scene, cam); else AIR.fxMirOn.value = 0;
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
    if (this.views.length === 1) { camSet.view = this.viewIds[i]; saveCam(); renderCamera(); }
    toast('Vue ' + VIEWS[this.viewIds[i]].name, this.views.length > 1 ? this.views[i].name : '', 1200);
  }
  // football and brawl: the full list of commands, with the names of the device in hand
  commands() {
    const box = $('pauseKeys'), on = RAW_MODES.includes(this.modeId), p = this.views[0]; box.hidden = !on; document.querySelector('#pause .panel').classList.toggle('wide', on); if (!on) return;
    const d = this.ctx.device(p), now = d === 'pad' && this.ctx.ps(p) ? 'ps' : d === 'touch' && !MOBILE ? 'pad' : d;
    const draw = (dev) => { box.innerHTML = `<div class="tabs" role="tablist" aria-label="Commandes">${[...(MOBILE ? [['touch', 'Écran tactile']] : []), ['ps', 'PlayStation'], ['pad', 'Xbox'], ['kb1', 'Clavier ZQSD'], ['kb2', 'Clavier flèches']].map(([k, t]) => `<button type="button" role="tab" data-dev="${k}" aria-selected="${k === dev}" class="${k === dev ? 'on' : ''}">${t}</button>`).join('')}</div>${dev === 'kb2' ? `<p class="shint">Les chiffres sont ceux du pavé numérique.${this.modeId === 'fight' ? ' Sans pavé, combinez : garde + poing pour projeter, poing + pied pour le coup puissant.' : ''}</p>` : ''}<div class="cmdgrid">${listHTML(this.modeId, dev)}</div>`; box.querySelectorAll('[data-dev]').forEach((b) => b.addEventListener('click', () => draw(b.dataset.dev))); };
    draw(now);
  }
  togglePause() {
    this.paused = !this.paused;
    if (this.paused) { $('pauseHint').textContent = this.online ? 'La partie continue pour les autres joueurs.' : ''; $('restart').hidden = !this.solo || this.solo.kind === 'cup'; this.commands(); show('pause'); } else show(null);
  }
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
        const place = c.table.findIndex(([id]) => id === 'L0') + 1, w = Prog.cupWon(c.id, place, this.ctx.diffId);
        $('resTitle').textContent = place === 1 ? 'Championnat gagné' : `Championnat terminé, ${place}e place`;
        if (out) { out.lines.push(...w.lines); out.badges.push(...w.badges); out.unlocked.push(...w.unlocked); out.after = w.after; }
      }
      this.cupOver = c.over;
    }
    $('resExtra').innerHTML = html + gainHtml(out);
    $('again').textContent = next;
    renderGarage();
    show('results'); $('results').querySelector('.panel').scrollTop = 0;
  }
  // experience, stars, medals… for whoever plays alone on this device (solo or online)
  reward(res) {
    if (this.views.length !== 1) return null;
    const p = this.views[0], k = p.k, i = res.rows.findIndex((r) => r.id === p.id);
    if (this.auto) Prog.learn(this.modeId, this.mode.skill ? this.mode.skill(p) : i < 0 || res.rows.length < 2 ? null : 1 - (2 * i) / (res.rows.length - 1));
    const extra = { variant: this.ctx.variant, ...(this.mode.scoreOf ? this.mode.scoreOf(p) : {}) };
    if (this.mode.outcome) return Prog.record({ mode: this.modeId, kind: 'free', diff: this.ctx.diffId, ...this.mode.outcome(p), ...extra });
    const finished = this.modeId === 'adventure' ? !!(this.mode.won || this.mode.ended) : this.mode.ended ? true : (k ? k.ft : p.ft) != null;
    const race = this.modeId !== 'adventure';
    const r = { mode: this.modeId, kind: this.solo ? this.solo.kind : 'free', track: this.track, drive: this.drive, veh: k && k.veh, diff: this.ctx.diffId, place: race && i >= 0 ? i + 1 : null, of: race ? res.rows.length : 1, finished, time: k && k.ft, st: k && k.st, ...extra };
    const out = Prog.record(r);
    if (this.ctx.trial) {
      $('resTitle').textContent = !finished ? 'Chrono non terminé' : out.prev == null ? 'Premier record' : out.newBest ? 'Record battu' : 'Record conservé';
      if (out.newBest) Prog.saveGhost(this.track, this.drive, k.veh, { t: k.ft, veh: k.veh, color: p.color, laps: k.splits.map((s) => +s.toFixed(2)), d: this.mode.run });
      $('ranking').innerHTML = [['Votre temps', k.ft], ['Meilleur tour', k.bestLap], ['Votre record avant cet essai', out.prev]].filter((l) => l[1] != null).map(([t, v]) => `<li><span class="n"></span><span class="bar" style="--c:${hex(p.color)}"></span><span>${t}</span><span class="v">${Math.floor(v / 60)}:${(v % 60).toFixed(2).padStart(5, '0')}</span></li>`).join('');
    }
    return out;
  }
  dispose() {
    cancelAnimationFrame(this.raf); removeEventListener('resize', this.onResize);
    if (this.comp && this.comp.dispose) this.comp.dispose();
    this.mode.dispose && this.mode.dispose();
    this.mode.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { if (m.map && !(m.map.userData && m.map.userData.keep)) m.map.dispose(); m.dispose(); }); });
  }
}

// Browsers stop drawing a tab that is hidden. An online game goes on all the same: a small clock in
// a worker keeps the simulation and the messages going, without drawing anything.
let beat = null;
document.addEventListener('visibilitychange', () => {
  if (beat) { beat.terminate(); beat = null; }
  if (!document.hidden || !game || !game.online || game.attract) return;
  try { const u = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)'], { type: 'text/javascript' })); beat = new Worker(u); URL.revokeObjectURL(u); beat.onmessage = () => { if (game && game.online && document.hidden) game.loop(performance.now(), true); }; } catch (e) {}
});

$('resume').addEventListener('click', () => game && game.togglePause());
$('quit').addEventListener('click', () => { const s = game && game.solo && game.solo.kind !== 'free'; endGame(); if (net) leaveRoom(); else if (s) openSolo(); else show('menu'); });
$('restart').addEventListener('click', () => startSolo(lastSolo));
$('toMenu').addEventListener('click', () => { const s = game && game.solo && game.solo.kind !== 'free'; endGame(); if (s) { openSolo(); return; } if (net && net.host) { net.conn.broadcast({ t: 'menu' }); show('room'); renderRoom(); } else if (net) { show('room'); renderRoom(); } else show('menu'); });
$('again').addEventListener('click', () => {
  if (net && net.host) launchOnline();
  else if (!net && game && game.solo) { if (game.cupOver) { endGame(); openSolo(); } else startSolo(lastSolo); }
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
window.__tr = { get game() { return game; }, THREE, input }; // handy for debugging in the console
lobbyLoop();
input.bindTouch($('touch'));

/* ---------- installed app ---------- */
startOffline({ toast, playing: () => document.body.classList.contains('playing'), online: () => !!net || $('online').classList.contains('on') });
// keep the screen on while playing (a gamepad does not count as touching the screen)
let wakeLock = null, wakeWanted = false;
async function keepAwake(on) {
  wakeWanted = on;
  try {
    if (on && !wakeLock && navigator.wakeLock && !document.hidden) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); if (!wakeWanted) wakeLock.release(); }
    else if (!on && wakeLock) await wakeLock.release();
  } catch (e) { /* refused, for example when the battery is low */ }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && wakeWanted) keepAwake(true); });
new MutationObserver(() => keepAwake(document.body.classList.contains('playing'))).observe(document.body, { attributes: true, attributeFilter: ['class'] });

// Invitation links: ?room=CODE opens the join form directly.
// Shortcuts of the installed app: ?jeu=foot opens the menu on that game.
const asked = new URLSearchParams(location.search).get('jeu'); if (MODES[asked]) pickMode(asked);
const room = new URLSearchParams(location.search).get('room');
if (room) { $('goOnline').click(); $('codeIn').value = room.toUpperCase(); }
