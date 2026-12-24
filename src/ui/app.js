// L'application : ville, menus, salons (local et en ligne) et parties.
import { THREE, makeRenderer, PLAYER_COLORS, MOBILE } from '../render/gfx.js';
import { Input } from '../input/input';
import { ACTIONS } from '../input/actions';
import { Focus } from './focus';
import { keyboardOpen, openKeyboard } from './keyboard';
import { PadTest, Settings, Wizard } from './settings';
import { getLang, setLang, tr, watchPage } from '../core/i18n';
import { detect, quality, watch } from '../core/quality';
import { Perf } from '../core/perf';
import { Game, esc } from '../core/session.js';
import { Hub } from '../hub/hub';
import { POINTS } from '../hub/points';
import { MODES } from '../modes/registry';
import { hostRoom, joinRoom, makeCode } from '../net/net.js';
import { askPhoto, safePhoto } from './photo.js';
import { sfx, setVolume, soundBlocked } from '../audio/sfx.js';
import { STYLES, resolveStyle, needsArt } from '../render/style.js';
import { TRACKS } from '../modes/shared/tracks.js';
import { loadReal, realData } from '../modes/shared/real.js';
import { VEHICLES, vehicleId } from '../render/vehicles.js';
import * as Prog from '../core/progress.js';
import { loadMatieres, matieresLoaded, useMatieres } from '../render/matieres';
import { humansLoaded, loadHumans, useHumans, SKINS } from '../render/human.js';
import { natureLoaded, loadNature, useNature } from '../render/nature.js';
import { solo, renderSolo } from './solo.js';
import { VIEWS, SLIDERS, cam as camSet, saveCam, resetCam } from '../render/cameras.js';

const $ = (id) => document.getElementById(id);
const SIZES = { 5: { name: 'À 5' }, 7: { name: 'À 7' }, 11: { name: 'À 11' } };
const LOCAL_ONLY = Object.keys(MODES).filter((k) => MODES[k].localOnly);
const input = new Input(), canvas = $('c'), hex = (c) => '#' + c.toString(16).padStart(6, '0');
{ // le niveau de qualité dépend de la carte graphique : on la lit avant de créer le moteur 3D
  let gpu = ''; try { const gl = document.createElement('canvas').getContext('webgl2'), ext = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch (e) {}
  detect({ gpu, mobile: MOBILE, cores: navigator.hardwareConcurrency || 4, memory: navigator.deviceMemory || 4 });
}
const renderer = makeRenderer(canvas), perf = new Perf(), focus = new Focus(input);

let modeId = 'kart';
let styleId = null, trackId = 'anosy', myVeh = 'kart', driveId = 'arcade';
try { const s = localStorage.getItem('tr-style'), t = localStorage.getItem('tr-track'); if (STYLES[s]) styleId = s; if (TRACKS[t]) trackId = t; myVeh = vehicleId(localStorage.getItem('tr-veh')); driveId = localStorage.getItem('tr-drive') === 'sim' ? 'sim' : 'arcade'; } catch (e) {}
let screen = 'loading';
let game = null;          // partie en cours
let hub = null, hubLoading = null, hubBroken = false;
let menuFrom = 'title';   // d'où l'on vient : écran titre ou ville
let busy = false;         // un chargement est en cours
let net = null;           // { host: bool, conn, code }
let roster = [];          // online lobby: [{ id, name, color }]
let localSlots = [];      // local lobby: [{ dev, name, color }]
let myName = '', myColor = PLAYER_COLORS[0], myPhotos = {};
try { myName = localStorage.getItem('tr-name') || ''; myColor = +localStorage.getItem('tr-color') || PLAYER_COLORS[0]; myPhotos = JSON.parse(localStorage.getItem('tr-photos') || '{}'); } catch (e) {}
const savePhotos = () => { try { localStorage.setItem('tr-photos', JSON.stringify(myPhotos)); } catch (e) {} };
// photo fields carried by a player: face, tone (skin), car, carTone (paint)
const photoFields = (o) => ({ sex: o.sex === 'woman' ? 'woman' : 'man', skin: SKINS.includes(o.skin) ? o.skin : SKINS[0], veh: vehicleId(o.veh), face: safePhoto(o.face), tone: Number.isFinite(o.tone) ? o.tone : null, car: safePhoto(o.car), carTone: Number.isFinite(o.carTone) ? o.carTone : null });
async function takePhoto(target, kind) {
  const res = await askPhoto(kind, kind === 'face' ? target.face : target.car);
  if (res === undefined) return false;
  if (kind === 'face') { target.face = res ? res.data : null; target.tone = res ? res.tone : null; }
  else { target.car = res ? res.data : null; target.carTone = res ? res.tone : null; }
  return true;
}


/* ---------- pages ---------- */
function show(id) {
  const was = screen; screen = id;
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('on', s.id === id));
  document.body.classList.toggle('playing', !id && !!game); document.body.classList.toggle('walking', !id && !game);
  $('touch').classList.toggle('on', !id && (MOBILE || input.touch.active));
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  if (!id) { input.hold(); return; }
  if (id !== was && !MOBILE) focus.start($(id));
}
function toast(title, sub = '', ms = 2200) {
  const t = $('toast'); t.querySelector('b').textContent = title; t.querySelector('span').textContent = sub;
  t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), ms);
}
addEventListener('note', (e) => toast(e.detail, '', 3000));
function padsLine() {
  const pads = input.pads();
  $('pads').textContent = pads.length ? `${tr(pads.length > 1 ? 'Manettes prêtes' : 'Manette prête')} : ${pads.map((p) => p.id.replace(/\(.*?\)/g, '').trim().slice(0, 30) || '?').join(', ')}` : 'Aucune manette détectée. Appairez-la, puis appuyez sur un de ses boutons.';
}
const asked = new Set();
input.onPads = () => {
  padsLine(); if (screen === 'local') renderSlots(); if (screen === 'settings') settings.render();
  // disposition inconnue : on propose l'assistant une fois, hors partie
  const odd = input.pads().find((p) => !p.known && !asked.has(p.id));
  if (odd && !game && screen !== 'wizard' && screen !== 'loading') { asked.add(odd.id); openWizard(odd.index); }
};
addEventListener('langue', padsLine);

/* ---------- réglages ---------- */
let settingsFrom = 'title', wizardFrom = 'title';
const settings = new Settings({
  input, perf, styles: () => Object.entries(STYLES).map(([id, s]) => ({ id, name: s.name, hint: s.hint })), style: () => resolveStyle(styleId), setStyle,
  qualityChanged: () => rebuildHub(), volume: setVolume, offline: () => offlineText(),
});
function openSettings() { settingsFrom = screen; settings.render(); show('settings'); }
$('settingsBack').addEventListener('click', () => { if (settingsFrom === 'pause') input.mode = game ? game.modeId : 'hub'; show(settingsFrom); });
$('pauseSettings').addEventListener('click', openSettings); $('goSettings').addEventListener('click', openSettings);
function setStyle(id) {
  styleId = resolveStyle(id); try { localStorage.setItem('tr-style', styleId); } catch (e) {}
  if (game) toast('Style changé', 'Il s’appliquera à la prochaine partie.', 2500); rebuildHub();
}
const padTest = new PadTest(input, () => show('settings'));
$('settings').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if ('test' in b.dataset) { padTest.open(); show('padtest'); } else if ('wizard' in b.dataset) openWizard();
});
$('padBack').addEventListener('click', () => show('settings'));
const wizard = new Wizard(input, (ok) => { show(wizardFrom); if (ok) { padsLine(); toast('Manette configurée', 'Vous pouvez refaire l’assistant dans les réglages.', 3500); } });
function openWizard(index) { wizardFrom = screen || 'title'; show('wizard'); wizard.open(index); }
$('wizBack').addEventListener('click', () => { wizard.stop(); show(wizardFrom); });

/* ---------- navigation à la manette ---------- */
focus.root = () => { const k = keyboardOpen(); if (k) return k; if ($('photo').classList.contains('on')) return $('photo'); return screen && screen !== 'loading' ? $(screen) : null; };
focus.sound = (k) => sfx[k]();
focus.editText = (f) => openKeyboard(f, () => {});
focus.intercept = (dev, b) => {
  if (keyboardOpen()) return false;
  if (screen === 'padtest') return padTest.intercept();
  if (screen === 'wizard') return b !== undefined && wizard.active;
  if (screen === 'settings') return settings.intercept(dev, b);
  if (screen === 'local') {
    const i = localSlots.findIndex((s) => s.dev === dev);
    if (i < 0 && (b === 0 || b === 9) && localSlots.length < 4) { addLocal(dev); return true; }
    if (i >= 0 && b === 1) { if (localSlots.length > 1) { localSlots.splice(i, 1); renderSlots(); return true; } }
  }
  return false;
};

// circuit choice (kart mode only); the race behind the menu shows the chosen circuit
function trackChips(el, enabled) {
  const chip = ([k, t]) => `<button type="button" role="radio" aria-checked="${k === trackId}" class="${k === trackId ? 'on' : ''}" data-track="${k}" ${enabled ? '' : 'disabled'}>${t.name.replace(' (carte réelle)', '')}</button>`;
  const all = Object.entries(TRACKS);
  el.innerHTML = `<div class="tgroup"><small>Sur la vraie carte</small><div class="styles">${all.filter(([, t]) => t.real).map(chip).join('')}</div></div>` +
    `<div class="tgroup"><small>Inspirés des quartiers et des communes</small><div class="styles">${all.filter(([, t]) => !t.real).map(chip).join('')}</div></div>`;
  el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => pickTrack(b.dataset.track, true)));
}
function renderTracks() { trackChips($('tracks'), true); $('trackHint').textContent = TRACKS[trackId].hint; $('trackBox').hidden = modeId !== 'kart'; }
function pickTrack(t, mine) {
  if (!TRACKS[t] || t === trackId) return;
  trackId = t; if (mine) { try { localStorage.setItem('tr-track', t); } catch (e) {} }
  renderTracks(); if (screen === 'solo') refreshSolo(); if (screen === 'room') renderRoom(); if (mine) broadcastLobby();
}
renderTracks();
// vehicle and handling, in the menu and in the online room
function renderGarage() {
  const chips = (list, on, attr, off) => list.map(([k, name, lock]) => `<button type="button" role="radio" aria-checked="${k === on}" class="${k === on ? 'on' : ''}" data-${attr}="${k}" ${off || lock ? 'disabled' : ''}>${name}${lock ? `<small>niveau ${lock}</small>` : ''}</button>`).join('');
  const guest = net && !net.host;
  for (const el of document.querySelectorAll('.garage')) {
    el.hidden = modeId !== 'kart';
    el.innerHTML = `<p class="slabel">Véhicule</p><div class="styles" role="radiogroup" aria-label="Véhicule">${chips(Object.entries(VEHICLES).map(([k, v]) => [k, v.name, Prog.hasVehicle(k) ? 0 : v.level]), myVeh, 'car')}</div><p class="shint">${VEHICLES[myVeh].info}</p>` +
      `<p class="slabel">Conduite</p><div class="styles" role="radiogroup" aria-label="Conduite">${chips([['arcade', 'Arcade'], ['sim', 'Simulation']], driveId, 'drive', guest)}</div><p class="shint">${driveId === 'sim' ? 'Il faut freiner avant les virages.' : 'Conduite facile, pour jouer tout de suite.'}</p>`;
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
    el.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { camSet.view = b.dataset.view; saveCam(); if (game) game.viewIds = game.viewIds.map(() => camSet.view); renderCamera(); }));
    el.querySelectorAll('[data-cam]').forEach((r) => r.addEventListener('input', () => { camSet[r.dataset.cam] = +r.value; saveCam(); document.querySelectorAll(`[data-cam="${r.dataset.cam}"]`).forEach((o) => { if (o !== r) o.value = r.value; }); }));
    el.querySelector('[data-camreset]').addEventListener('click', () => { resetCam(); if (game) game.viewIds = game.viewIds.map(() => camSet.view); renderCamera(); });
  }
}
renderCamera();
$('camBtn').addEventListener('click', (e) => { e.currentTarget.blur(); if (game) game.views.forEach((_, i) => game.cycleView(i)); });
function renderModes() {
  $('modes').innerHTML = Object.entries(MODES).map(([k, m]) => `<button class="mode ${k === modeId ? 'on' : ''}" type="button" role="radio" aria-checked="${k === modeId}" data-mode="${k}"><svg><use href="#${m.icon}"/></svg><b>${m.title}</b></button>`).join('');
  $('modes').querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => { pickMode(b.dataset.mode); }));
}
const commands = (m, dev = 'any') => ACTIONS[m].map((a) => `<li>${input.icon(dev, a.id, m)}<span>${a.label}</span></li>`).join('');
function pickMode(m) {
  modeId = MODES[m] ? m : 'kart'; renderMatch(); $('modeHint').textContent = MODES[modeId].hint; $('cmds').innerHTML = commands(modeId);
  document.querySelectorAll('.mode').forEach((b) => { const on = b.dataset.mode === modeId; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
  document.querySelectorAll('.garage').forEach((g) => { g.hidden = modeId !== 'kart'; });
  $('trackBox').hidden = modeId !== 'kart';
}
document.querySelectorAll('#solo [data-back], #local [data-back], #online [data-back]').forEach((b) => b.addEventListener('click', () => show('menu')));
$('menuBack').addEventListener('click', () => { if (menuFrom === 'hub') walk(); else show('title'); });
$('goGames').addEventListener('click', () => { menuFrom = 'title'; openMenu(); });
function openMenu() { pickMode(modeId); show('menu'); $('menu').querySelector('.panel').scrollTop = 0; const on = $('modes').querySelector('.on'); if (on && !MOBILE) focus.focus(on); }

/* ---------- the player's own body ---------- */
function renderWho() {
  const sex = myPhotos.sex === 'woman' ? 'woman' : 'man', skin = SKINS.includes(myPhotos.skin) ? myPhotos.skin : SKINS[0];
  $('whoBox').innerHTML = `<div class="styles" role="radiogroup" aria-label="Personnage">${[['man', 'Homme'], ['woman', 'Femme']].map(([k, n]) => `<button type="button" role="radio" aria-checked="${k === sex}" class="${k === sex ? 'on' : ''}" data-who="${k}">${n}</button>`).join('')}</div>` +
    `<div class="swatches wrap" role="radiogroup" aria-label="Teint">${SKINS.map((c, i) => `<button type="button" role="radio" aria-checked="${c === skin}" aria-label="Teint ${i + 1}" class="${c === skin ? 'on' : ''}" data-skin="${c}" style="background:${hex(c)}"></button>`).join('')}</div>`;
  $('whoBox').querySelectorAll('[data-who],[data-skin]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.who) myPhotos.sex = b.dataset.who; else myPhotos.skin = +b.dataset.skin; savePhotos(); renderWho(); lookChanged = true; }));
}
renderWho();

/* ---------- football and fight options ---------- */
const match = { size: 5, minutes: 3, versus: false, fighters: 2, diff: 'normal' };
try { const m = JSON.parse(localStorage.getItem('tr-match') || '{}'); if (SIZES[m.size]) match.size = +m.size; if ([2, 3, 5].includes(m.minutes)) match.minutes = m.minutes; if ([2, 3, 4].includes(m.fighters)) match.fighters = m.fighters; if (Prog.DIFFS[m.diff]) match.diff = m.diff; match.versus = !!m.versus; } catch (e) {}
function renderMatch() {
  const el = $('matchBox'); el.hidden = !LOCAL_ONLY.includes(modeId); if (el.hidden) { el.innerHTML = ''; return; }
  const box = (label, key, list) => `<div class="stylebox"><p class="slabel">${label}</p><div class="styles" role="radiogroup" aria-label="${label}">${list.map(([v, n]) => `<button type="button" role="radio" aria-checked="${v === match[key]}" class="${v === match[key] ? 'on' : ''}" data-m="${key}" data-v="${v}">${n}</button>`).join('')}</div></div>`;
  const diff = box('Difficulté de l’ordinateur', 'diff', Object.entries(Prog.DIFFS).map(([k, d]) => [k, d.name]));
  el.innerHTML = modeId === 'foot'
    ? box('Format', 'size', Object.entries(SIZES).map(([k, s]) => [+k, s.name])) + box('Durée du match', 'minutes', [[2, '2 minutes'], [3, '3 minutes'], [5, '5 minutes']]) + box('À plusieurs sur cet écran', 'versus', [[false, 'Dans la même équipe'], [true, 'Les uns contre les autres']]) + diff
    : box('Combattants', 'fighters', [[2, 'Duel'], [3, 'À 3'], [4, 'À 4']]) + diff + '<p class="shint">L’ordinateur complète les places libres. Le premier à gagner 2 manches l’emporte.</p>';
  el.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.m, v = b.dataset.v; match[k] = k === 'diff' ? v : k === 'versus' ? v === 'true' : +v;
    try { localStorage.setItem('tr-match', JSON.stringify(match)); } catch (e) {}
    renderMatch(); const f = el.querySelector(`[data-m="${k}"].on`); if (f) f.focus({ preventScroll: true });
  }));
}

/* ---------- solo ---------- */
let lookChanged = false;
function setColor(c) { myColor = c; try { localStorage.setItem('tr-color', c); } catch (e) {} lookChanged = true; }
function refreshSolo() { renderSolo({ track: trackId, veh: myVeh, drive: driveId, color: myColor, pickTrack: (t) => pickTrack(t, true), pickColor: setColor, refresh: refreshSolo }); }
function openSolo() { renderGarage(); refreshSolo(); show('solo'); $('solo').querySelector('.panel').scrollTop = 0; }
$('goSolo').addEventListener('click', () => { if (modeId === 'kart') openSolo(); else startSolo('free'); });
$('soloGo').addEventListener('click', () => startSolo(solo.tab));
let lastSolo = 'race';
function startSolo(kind) {
  lastSolo = kind;
  const seed = (Math.random() * 1e9) | 0;
  const me = (veh) => [{ id: 'L0', name: myName || 'Vous', color: myColor, dev: 'any', local: true, ...photoFields({ ...myPhotos, veh }) }];
  if (kind === 'free') return startGame({ mode: modeId, track: trackId, drive: driveId, seed, players: me(myVeh), solo: { kind, diff: LOCAL_ONLY.includes(modeId) ? match.diff : undefined }, opt: { ...match, versus: false } });
  if (kind === 'cup') {
    if (!Prog.P.cup) Prog.startCup(solo.cup, solo.diff, driveId, myVeh);
    const C = Prog.P.cup;
    return startGame({ mode: 'kart', track: Prog.CUPS[C.id].tracks[C.i], drive: C.drive, seed, players: me(C.veh), bots: true, solo: { kind, diff: C.diff, cup: C.id } });
  }
  // the time trial always uses the same seed, so that the boost pads never move
  if (kind === 'trial') return startGame({ mode: 'kart', track: trackId, drive: driveId, seed: 2026, players: me(myVeh), solo: { kind, diff: 'normal' } });
  startGame({ mode: 'kart', track: trackId, drive: driveId, seed, players: me(myVeh), bots: true, solo: { kind: 'race', diff: solo.diff } });
}
$('goLocal').addEventListener('click', () => { localSlots = []; renderSlots(); $('touchJoin').hidden = !MOBILE; $('botsWrap').hidden = modeId !== 'kart'; show('local'); if (input.lastDev.startsWith('gp')) addLocal(input.lastDev); });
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
      : `<div class="slot empty">${tr('Joueur')} ${i + 1}<br>${tr('Appuie sur un bouton pour rejoindre')}</div>`;
  }).join('');
  $('startLocal').disabled = !localSlots.length;
  $('slots').querySelectorAll('[data-veh]').forEach((b) => b.addEventListener('click', () => { const s = localSlots[+b.dataset.veh], ids = Object.keys(VEHICLES).filter(Prog.hasVehicle); s.veh = ids[(ids.indexOf(s.veh) + 1) % ids.length]; renderSlots(); }));
  $('slots').querySelectorAll('[data-ph]').forEach((b) => b.addEventListener('click', async () => { if (await takePhoto(localSlots[+b.dataset.i], b.dataset.ph)) renderSlots(); }));
}
$('startLocal').addEventListener('click', () => startLocal());
function startLocal() {
  if (!localSlots.length) return;
  const players = localSlots.map((s, i) => ({ id: 'L' + i, name: s.name, color: s.color, dev: s.dev, local: true, ...photoFields(s) }));
  startGame({ mode: modeId, track: trackId, drive: driveId, seed: (Math.random() * 1e9) | 0, players, bots: modeId === 'kart' && $('bots').checked, opt: { ...match } });
}

/* ---------- online ---------- */
$('goOnline').addEventListener('click', () => {
  if (LOCAL_ONLY.includes(modeId)) { toast(tr(MODES[modeId].title) + ' : ' + tr('pas encore en ligne'), 'Jouez en solo ou à plusieurs sur cet écran. La course, les plateformes et l’aventure se jouent en ligne.', 4500); return; }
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
    roster = [{ id: 'host', name: myName, color: myColor, ...photoFields({ ...myPhotos, veh: myVeh }) }];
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
    conn.send({ t: 'hello', name: myName, color: myColor, ...photoFields({ ...myPhotos, veh: myVeh }) });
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
  $('roomModes').innerHTML = Object.entries(MODES).filter(([k]) => !LOCAL_ONLY.includes(k)).map(([k, M]) => `<button class="mode ${k === modeId ? 'on' : ''}" type="button" role="radio" aria-checked="${k === modeId}" data-mode="${k}" ${net && net.host ? '' : 'disabled'}><svg><use href="#${M.icon}"/></svg><b>${M.title}</b></button>`).join('');
  $('roomModes').querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => { pickMode(b.dataset.mode); broadcastLobby(); renderRoom(); }));
  trackChips($('roomTracks'), net && net.host); $('roomTracks').hidden = modeId !== 'kart';
  renderGarage();
}
function broadcastLobby() { if (net && net.host) { net.conn.broadcast({ t: 'lobby', mode: modeId, track: trackId, drive: driveId, roster }); renderRoom(); } }
$('copyLink').addEventListener('click', async () => {
  const url = location.origin + location.pathname + '?room=' + net.code + (location.search.includes('net=tabs') ? '&net=tabs' : '');
  try { await navigator.clipboard.writeText(url); toast('Lien copié', url, 2500); } catch (e) { toast('Lien d’invitation', url, 5000); }
});
$('leave').addEventListener('click', () => leaveRoom());
function leaveRoom() { if (net) { try { net.conn.close(); } catch (e) {} } net = null; roster = []; endGame(); openMenu(); }
$('startOnline').addEventListener('click', () => {
  if (!net || !net.host) return;
  const msg = { t: 'start', mode: modeId, track: trackId, drive: driveId, seed: (Math.random() * 1e9) | 0, roster };
  net.conn.broadcast(msg);
  startOnline(msg);
});

// Host: messages from clients
function hostMsg(from, m) {
  if (m.t === 'hello') {
    if (roster.length >= 6) return;
    roster = roster.filter((p) => p.id !== from).concat({ id: from, name: String(m.name || 'Joueur').slice(0, 14), color: Prog.PAINTS.some((p) => p.c === m.color) ? m.color : PLAYER_COLORS[roster.length % 6], ...photoFields(m) });
    broadcastLobby();
    if (game) net.conn.send(from, { t: 'start', mode: game.modeId, track: game.track, drive: game.drive, seed: game.seed, roster, late: true });
  } else if (m.t === 'veh') {
    roster = roster.map((p) => (p.id === from ? { ...p, veh: vehicleId(m.veh) } : p)); broadcastLobby();
  } else if (m.t === 's' && game) {
    game.applyState(from, m.d);
    net.conn.broadcast({ t: 's', id: from, d: m.d });
  } else if (m.t === 'ev' && game) {
    game.receiveEvent(m.ev, from);
  }
}
// Client: messages from the host
function clientMsg(m) {
  if (m.t === 'lobby') { roster = m.roster; pickMode(m.mode); pickTrack(m.track, false); pickDrive(m.drive, false); if (screen === 'room') renderRoom(); }
  else if (m.t === 'start') { roster = m.roster; startOnline(m); }
  else if (m.t === 's' && game) { if (!game.isMine(m.id)) game.applyState(m.id, m.d); }
  else if (m.t === 'ev' && game) game.receiveEvent(m.ev, m.from);
  else if (m.t === 'left' && game) game.removePlayer(m.id);
  else if (m.t === 'menu') { endGame(); show('room'); renderRoom(); }
}
function startOnline(m) {
  const myId = net.host ? 'host' : net.conn.id;
  const players = m.roster.map((p) => ({ id: p.id, name: p.name, color: p.color, local: p.id === myId, dev: p.id === myId ? 'any' : null, ...photoFields(p) }));
  pickMode(m.mode); pickTrack(m.track, false); pickDrive(m.drive, false);
  startGame({ mode: m.mode, track: m.track, drive: m.drive, seed: m.seed, players, bots: false, online: true });
}

/* ---------- parties ---------- */
const mapOf = (cfg) => { const t = cfg.mode === 'kart' && TRACKS[cfg.track]; return t && t.real && !realData(t.real) ? t.real : null; };
let ticket = 0, hubStale = false;
async function startGame(cfg) {
  if (!renderer) { toast('3D indisponible', 'Ce navigateur ne peut pas afficher la 3D. Essayez Chrome, Edge ou Firefox à jour.', 5000); return; }
  const mine = ++ticket, style = resolveStyle(styleId), art = needsArt(style), map = mapOf(cfg);
  busy = true;
  const slow = setTimeout(() => toast('Chargement', map ? TRACKS[cfg.track].name : MODES[cfg.mode].title, 8000), 250);
  try {
    const [Mode] = await Promise.all([
      MODES[cfg.mode].load(),
      map ? loadReal(map) : null,
      // les styles réalistes ont besoin de modèles et de textures en plus ; s'ils manquent, le jeu s'en passe
      art && !(humansLoaded() && natureLoaded() && matieresLoaded()) ? Promise.all([loadHumans(), loadNature(), loadMatieres()]).catch(() => toast('Décors réalistes indisponibles', 'Le jeu continue avec les décors simples.', 3500)) : null,
    ]);
    if (mine !== ticket) return;
    useHumans(art); useNature(art); useMatieres(art);
    if (game) game.dispose(); game = null;
    game = new Game({ ...cfg, style }, Mode, gameEnv); show(null);
  } catch (e) { console.error(e); if (mine === ticket) toast('Chargement impossible', 'Vérifiez la connexion puis réessayez.', 4000); }
  finally { clearTimeout(slow); if (mine === ticket) { busy = false; clearTimeout(toast.k); } }
}
const gameEnv = {
  input, renderer, canvas, toast, net: () => net, refreshCamera: () => renderCamera(),
  showPause(g, on) {
    if (!on) { show(null); return; }
    const lost = g.lost.length;
    $('pauseTitle').textContent = lost ? 'Manette débranchée' : 'Pause';
    $('pauseHint').textContent = lost ? `${g.lost.map((p) => p.name).join(', ')} : ${tr('rebranchez la manette, ou appuyez sur un bouton d’une autre.')}` : g.online ? 'La partie continue pour les autres joueurs.' : '';
    $('restart').hidden = !g.solo || g.solo.kind === 'cup'; $('pauseCam').hidden = g.modeId !== 'kart'; $('pauseCmds').innerHTML = commands(g.modeId, g.views[0] && g.views[0].dev);
    if (screen !== 'pause') show('pause');
  },
  showResults() { renderGarage(); show('results'); $('results').querySelector('.panel').scrollTop = 0; },
};
function endGame() { ticket++; if (game) game.dispose(); game = null; input.mode = 'hub'; if (hub) { useHumans(needsArt(hub.style)); useNature(needsArt(hub.style)); useMatieres(needsArt(hub.style)); fitHub(); if (hubStale) rebuildHub(); } }
// après une partie lancée depuis la ville, on ressort au même endroit
function leaveGame() { const s = game && game.solo && game.solo.kind !== 'free'; endGame(); if (s) openSolo(); else if (menuFrom === 'hub') walk(); else openMenu(); }

/* ---------- ville ---------- */
const hubDeps = { renderer, input, hud: $('hud'), enter: (p) => { modeId = p.mode; menuFrom = 'hub'; hub.goTo(p); openMenu(); }, pause: () => { show('title'); } };
function fitHub() { if (!hub || !renderer) return; const q = Math.min(devicePixelRatio, qualityRatio()); renderer.setPixelRatio(STYLES[resolveStyle(styleId)].pixel || q); renderer.shadowMap.enabled = quality().shadows; canvas.classList.toggle('pixel', !!STYLES[resolveStyle(styleId)].pixel); hub.resize(); }
const qualityRatio = () => quality().ratio;
async function buildHub(at) {
  if (!renderer) return; const h = new Hub(hubDeps), style = resolveStyle(styleId);
  renderer.shadowMap.enabled = quality().shadows;
  await h.load(style, { color: myColor, skin: SKINS.includes(myPhotos.skin) ? myPhotos.skin : SKINS[0], woman: myPhotos.sex === 'woman', face: myPhotos.face, tone: myPhotos.tone }, at);
  const old = hub; hub = h; if (old) old.dispose(); if (!game) fitHub();
}
function rebuildHub() {
  if (game) { hubStale = true; return; } // reconstruite au retour en ville
  hubStale = false;
  if (!hub) return; const w = hub.where; lookChanged = false;
  hubLoading = (hubLoading || Promise.resolve()).then(() => buildHub({ x: w.x, z: w.z })).catch((e) => console.error(e));
}
// les icônes suivent l'appareil : elles changent si on passe du clavier à la manette
let hintDev = '';
function hubHints() { hintDev = input.lastDev; $('hints').innerHTML = ACTIONS.hub.map((a) => `<span>${input.icon('any', a.id, 'hub')}${a.label}</span>`).join(''); }
function walk() { if (!hub) { toast('Ville indisponible', 'Choisissez un jeu dans le menu.', 3000); openMenu(); return; } if (lookChanged) rebuildHub(); input.mode = 'hub'; show(null); hubHints(); }
$('goHub').addEventListener('click', walk);

$('resume').addEventListener('click', () => { if (game && game.paused) game.togglePause(); });
$('quit').addEventListener('click', () => { if (net) leaveRoom(); else leaveGame(); });
$('restart').addEventListener('click', () => startSolo(lastSolo));
$('toMenu').addEventListener('click', () => { if (net) { if (net.host) net.conn.broadcast({ t: 'menu' }); endGame(); show('room'); renderRoom(); } else leaveGame(); });
$('again').addEventListener('click', () => {
  if (net && net.host) { const msg = { t: 'start', mode: modeId, track: trackId, drive: driveId, seed: (Math.random() * 1e9) | 0, roster }; net.conn.broadcast(msg); startOnline(msg); }
  else if (!net && game && game.solo) { if (game.cupOver) { endGame(); openSolo(); } else startSolo(lastSolo); }
  else if (!net) startLocal();
});

/* ---------- la boucle : une seule pour la ville, les menus et les parties ---------- */
let last = 0, frames = 0, padCount = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, Math.max(0, (t - (last || t)) / 1000)); last = t;
  input.poll(); if (input.pads().length !== padCount) { padCount = input.pads().length; input.onPads(); }
  focus.update(t);
  if (screen === 'settings') settings.update(t); if (screen === 'padtest') padTest.update(t); if (screen === 'wizard') wizard.update(t);
  if (screen === 'local') { // les claviers rejoignent aussi
    for (const [dev, key] of [['kb1', 'Space'], ['kb2', 'Enter']]) if (input.tap.has(key) && !localSlots.some((s) => s.dev === dev)) addLocal(dev);
  }
  if (renderer) { renderer.info.autoReset = false; renderer.info.reset(); }
  if (game) { game.loop(t, dt); input.look.x = input.look.y = 0; }
  else if (hub) { hub.frame(dt, !screen && !busy); $('hints').classList.toggle('on', !screen); if (!screen && hintDev !== input.lastDev) hubHints(); if (watch(perf.recent() || 60, dt) ) rebuildHub(); }
  if (renderer) perf.frame(t, renderer.info.render);
  if (++frames % 60 === 0) $('soundHint').hidden = !soundBlocked();
  input.endFrame();
}
addEventListener('resize', () => { if (hub && !game) hub.resize(); });
// dans le salon, Espace et Entrée servent à rejoindre : ils ne doivent pas cliquer sur le bouton sélectionné
addEventListener('keydown', (e) => { if (screen !== 'local') return; const dev = e.code === 'Space' ? 'kb1' : e.code === 'Enter' ? 'kb2' : null; if (dev && !localSlots.some((s) => s.dev === dev) && localSlots.length < 4) e.preventDefault(); }, true);

/* ---------- jeu hors ligne ---------- */
let off = 'wait', dl = '';
function offlineText() {
  if (!('serviceWorker' in navigator)) return 'Ce navigateur ne garde pas le jeu hors ligne.';
  if (dl) return dl; if (!navigator.onLine) return 'Hors ligne : partie sur cet écran uniquement.';
  return off === 'ready' ? 'La ville et les menus marchent sans Internet. Les autres décors sont gardés après la première partie.' : 'Préparation du jeu hors ligne…';
}
const offlineLine = () => { const e = $('offlineMsg'); if (e) e.textContent = offlineText(); $('goOnline').classList.toggle('off', !navigator.onLine); };
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { off = 'ready'; offlineLine(); }).catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { const m = e.data; if (!m || !m.dl) return; dl = m.dl < m.of ? `${tr('Téléchargement')} : ${m.dl} / ${m.of}` : m.bad ? 'Téléchargement incomplet, réessayez.' : 'Tout est prêt : le jeu marche entièrement sans Internet.'; offlineLine(); });
}
addEventListener('online', offlineLine); addEventListener('offline', offlineLine);
$('settings').addEventListener('click', (e) => { const b = e.target.closest('[data-dl]'); if (!b) return; const w = navigator.serviceWorker && navigator.serviceWorker.controller; if (w) { dl = 'Téléchargement…'; w.postMessage('all'); } else toast('Rechargez la page', 'Le mode hors ligne démarre au deuxième chargement.', 3000); offlineLine(); });

/* ---------- application installée ---------- */
let installPrompt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; });
addEventListener('settings-drawn', () => { const b = $('install'); if (!b) return; b.hidden = !installPrompt; b.addEventListener('click', async () => { if (!installPrompt) return; installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; b.hidden = true; }); });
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


/* ---------- démarrage ---------- */
$('goLang').addEventListener('click', () => { setLang(getLang() === 'fr' ? 'mg' : 'fr'); langLabel(); });
const langLabel = () => { $('goLang').textContent = getLang() === 'fr' ? 'Malagasy' : 'Français'; };
addEventListener('langue', () => { langLabel(); if (screen === 'settings') settings.render(); });
langLabel(); for (const id of ['ui', 'toast', 'hud', 'hints', 'go', 'photo', 'touch']) watchPage($(id));
renderModes(); pickMode(modeId); padsLine(); input.bindTouch($('touch')); input.bindLook(canvas);
window.__tr = { get game() { return game; }, get hub() { return hub; }, get screen() { return screen; }, input, renderer, THREE };
requestAnimationFrame(frame);
hubLoading = buildHub().catch((e) => { console.error(e); hubBroken = true; }).then(() => {
  document.body.classList.toggle('nohub', hubBroken || !renderer);
  const room = new URLSearchParams(location.search).get('room'); // lien d'invitation : ?room=CODE
  show('title'); if (!renderer) toast('3D indisponible', 'Ce navigateur ne peut pas afficher la 3D. Essayez Chrome, Edge ou Firefox à jour.', 8000);
  if (room) { menuFrom = 'title'; $('goOnline').click(); $('codeIn').value = room.toUpperCase(); }
});
