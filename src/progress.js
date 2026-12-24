// Player progress, kept on this device only: experience, stars, medals, records, cups, daily
// challenges and badges. No drawing here, so it can be tested on its own.
import { TRACKS } from './tracks.js';
import { VEHICLES } from './vehicles.js';
import { TARGETS } from './targets.js';
import { levelIndex } from './variants.js';

const KEY = 'tr-progress', GHOSTS = 'tr-ghosts2', MAX_GHOSTS = 24;

export const DIFFS = {
  easy: { name: 'Facile', stars: 1, xp: 0.8, speed: 0.87, corner: 0.5 },
  normal: { name: 'Normal', stars: 2, xp: 1, speed: 0.97, corner: 0.58 },
  hard: { name: 'Difficile', stars: 3, xp: 1.3, speed: 1.05, corner: 0.66 },
};
// what the player may choose; "auto" follows the results
export const LEVELS = { auto: 'Automatique', easy: 'Facile', normal: 'Normal', hard: 'Difficile' };
export const levelFor = (mode, id) => (id === 'auto' ? P.skill[mode] ?? 0.7 : levelIndex(id));
export const skillName = (mode) => { const k = levelFor(mode, 'auto'); return k < 0.35 ? 'facile' : k < 0.8 ? 'assez facile' : k < 1.25 ? 'normal' : k < 1.65 ? 'assez difficile' : 'difficile'; };
// score: from -1 (last, or a heavy defeat) to 1 (first)
export function learn(mode, score) { if (score == null || !Number.isFinite(score)) return; const k = levelFor(mode, 'auto'); P.skill[mode] = Math.round(Math.max(0, Math.min(2, k + (score > 0 ? 0.2 : 0.24) * Math.max(-1, Math.min(1, score)))) * 100) / 100; save(); }
export const POINTS = [10, 7, 5, 3];
export const CUPS = {
  villes: { name: 'Coupe des Villes', tracks: ['antsirabe', 'fianarantsoa', 'toamasina'] },
  centre: { name: 'Coupe du Centre', tracks: ['anosy', 'analakely', 'masay'] },
  route: { name: 'Coupe des Grandes routes', tracks: ['rocade', 'bypass', 'iavoloha'] },
  collines: { name: 'Coupe des Collines', tracks: ['ambohimanga', 'alasora', 'ambohimangakely', 'ambohidratrimo'] },
  rizieres: { name: 'Coupe des Rizières', tracks: ['ivato', 'ambohijanaka', 'betsizaraina'] },
  carte: { name: 'Coupe de la Vraie carte', tracks: ['reel-anosy', 'reel-mahamasina', 'reel-ivato', 'reel-ambohidratrimo'] },
  ouest: { name: 'Coupe de l’Ouest', tracks: ['reel-fenoarivo', 'reel-ambohidratrimo-est', 'ambohidratrimo'] },
};
export const MEDALS = ['', 'Bronze', 'Argent', 'Or'];
const TITLES = ['Débutant', 'Pilote du quartier', 'Habitué des pavés', 'As du dérapage', 'Pilote confirmé', 'Terreur de la Rocade', 'Champion des collines', 'Maître des douze collines', 'Star de Mahamasina', 'Légende de Tana'];
export const titleOf = (level) => TITLES[Math.min(TITLES.length, level) - 1];
// paint colours; those with a level are earned
export const PAINTS = [
  { c: 0x2f7df6, name: 'Bleu' }, { c: 0xffc93c, name: 'Jaune' }, { c: 0xe0483a, name: 'Rouge' }, { c: 0x2e9e6a, name: 'Vert' }, { c: 0xf28c28, name: 'Orange' }, { c: 0x18b5c4, name: 'Turquoise' },
  { c: 0xf2f0ea, name: 'Blanc nacré', level: 2 }, { c: 0x23262d, name: 'Noir', level: 3 }, { c: 0xb5422c, name: 'Terre rouge', level: 4 }, { c: 0xb7d334, name: 'Vert rizière', level: 6 }, { c: 0x9aa3ad, name: 'Acier', level: 8 }, { c: 0xc9962e, name: 'Or', level: 10 },
];
export const BADGES = {
  first: ['Première victoire', 'Gagner une course'],
  clean: ['Sans une égratignure', 'Finir une course sans toucher un mur ni un objet'],
  hard: ['Même pas peur', 'Gagner en Difficile'],
  sim: ['Vrai pilote', 'Gagner en conduite Simulation'],
  drift: ['Roi du dérapage', 'Déraper 5 minutes au total'],
  tour: ['Tour de Tana', 'Finir une course sur tous les circuits'],
  garage: ['Tout le garage', 'Gagner avec 5 véhicules différents'],
  cup: ['Champion', 'Gagner un championnat'],
  cups: ['Grand chelem', 'Gagner tous les championnats'],
  gold: ['Chrono en or', 'Obtenir 5 médailles d’or au contre-la-montre'],
  foot: ['Buteur', 'Gagner un match de football'],
  foot11: ['Onze de Tana', 'Gagner un match à 11'],
  fight: ['Gros bras', 'Gagner une baston'],
  tennis: ['Jeu, set et match', 'Gagner un match de tennis'],
  rally: ['Mur de terre battue', 'Jouer un échange de 15 frappes'],
  moto: ['Cascadeur', 'Gagner une course de motos'],
  bmx: ['Roi des escaliers', 'Descendre Fianarantsoa en BMX sans tomber'],
  perfect: ['Intouchable', 'Gagner une manche de baston sans un coup reçu'],
  jump: ['Pieds légers', 'Terminer la course de plateformes'],
  temple: ['Explorateur', 'Ouvrir le temple de l’aventure'],
};

/* ---------- storage ---------- */
const blank = () => ({ xp: 0, stars: {}, medals: {}, best: {}, cups: {}, badges: {}, tracks: {}, vehs: {}, stats: { races: 0, wins: 0, drift: 0, km: 0 }, daily: { day: '', n: [0, 0, 0], done: [0, 0, 0] }, skill: {}, records: {}, cup: null });
export const P = blank();
export function load() {
  let d = {};
  try { d = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) {}
  const b = blank();
  for (const k in b) {
    if (k === 'xp') P.xp = Number.isFinite(d.xp) ? Math.max(0, d.xp) : 0;
    else if (k === 'cup') P.cup = d.cup && CUPS[d.cup.id] && d.cup.i < CUPS[d.cup.id].tracks.length && d.cup.pts ? d.cup : null;
    else P[k] = d[k] && typeof d[k] === 'object' ? { ...b[k], ...d[k] } : b[k];
  }
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) {} }
load();

/* ---------- levels ---------- */
const need = (level) => 75 * level * (level - 1); // total XP to reach a level: 150, 450, 900, 1500…
export function levelOf(xp = P.xp) {
  let l = 1; while (xp >= need(l + 1)) l++;
  return { level: l, into: xp - need(l), size: need(l + 1) - need(l), title: titleOf(l) };
}
export const unlockedAt = (level) => [
  ...Object.values(VEHICLES).filter((v) => v.level === level).map((v) => 'Voiture : ' + v.name),
  ...PAINTS.filter((p) => p.level === level).map((p) => 'Couleur : ' + p.name),
];
export const hasVehicle = (id) => (VEHICLES[id].level || 1) <= levelOf().level;
export const hasPaint = (c) => PAINTS.some((p) => p.c === c && (p.level || 1) <= levelOf().level);

/* ---------- stars and medals ---------- */
export const starCount = () => Object.values(P.stars).reduce((a, b) => a + b, 0);
export const maxStars = () => Object.keys(TRACKS).length * 3;
const runKey = (track, drive, veh) => `${track}|${drive}|${veh}`;
export const bestOf = (track, drive, veh) => P.best[runKey(track, drive, veh)] ?? null;
// [gold, silver, bronze] times, from a computer lap of the same circuit, vehicle and handling
export function targets(track, drive, veh) {
  const ref = ((TARGETS[track] || {})[drive] || {})[veh];
  return ref ? [ref * 1.0, ref * 1.07, ref * 1.18].map((t) => Math.round(t * 10) / 10) : null;
}
export function medalFor(track, drive, veh, time) {
  const t = targets(track, drive, veh); if (!t || time == null) return 0;
  return time <= t[0] ? 3 : time <= t[1] ? 2 : time <= t[2] ? 1 : 0;
}

/* ---------- daily challenges: the same three for a given day, no penalty for a missed day ---------- */
const POOL = [
  { text: 'Gagner une course', goal: 1, add: (r) => +(r.place === 1 && r.of > 1) },
  { text: 'Finir 3 courses', goal: 3, add: (r) => +r.finished },
  { text: 'Déraper 20 secondes au total', goal: 20, add: (r) => r.st.drift || 0 },
  { text: 'Finir une course sans toucher un mur', goal: 1, add: (r) => +(r.finished && r.st.walls === 0) },
  { text: 'Passer sur 8 accélérateurs', goal: 8, add: (r) => r.st.pads || 0 },
  { text: 'Utiliser 4 objets', goal: 4, add: (r) => r.st.items || 0 },
  { text: 'Finir une course en Simulation', goal: 1, add: (r) => +(r.finished && r.drive === 'sim') },
  { text: 'Faire un contre-la-montre', goal: 1, add: (r) => +(r.finished && r.kind === 'trial') },
  { text: 'Finir une course sur la vraie carte', goal: 1, add: (r) => +(r.finished && /^reel-/.test(r.track || '')) },
  { text: 'Parcourir 6 km', goal: 6, add: (r) => (r.st.dist || 0) / 1000 },
];
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function daily(day = today()) {
  if (P.daily.day !== day) P.daily = { day, n: [0, 0, 0], done: [0, 0, 0] };
  let h = 2166136261; for (const ch of day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const idx = POOL.map((_, i) => i), out = [];
  for (let i = 0; i < 3; i++) { h = Math.imul(h ^ (h >>> 13), 1540483477) >>> 0; out.push(POOL[idx.splice(h % idx.length, 1)[0]]); }
  return out.map((c, i) => ({ ...c, n: Math.min(c.goal, P.daily.n[i]), done: !!P.daily.done[i] }));
}

/* ---------- after a race ---------- */
// r: { mode, kind: 'race'|'cup'|'trial'|'free', track, drive, veh, diff, place, of, finished, time, st }
export function record(r) {
  r.st = r.st || {};
  const before = levelOf(), lines = [], out = { lines, before, badges: [] };
  const add = (text, xp) => { xp = Math.round(xp); if (xp > 0) lines.push([text, xp]); P.xp += Math.max(0, xp); };
  const D = DIFFS[r.diff] || DIFFS.normal, won = r.finished && r.place === 1 && r.of > 1 && r.score == null;
  const kart = r.mode === 'kart', S = P.stats;
  const match = ['foot', 'fight', 'tennis'].includes(r.mode);
  const solo = r.score != null; // a game against a score, without an opponent
  if (solo && r.finished) {
    const key = `${r.mode}|${r.variant}`, old = P.records[key] || 0; add(`${r.score.toLocaleString('fr-FR')} ${r.unit}`, Math.min(120, 20 + r.score * r.worth));
    if (r.score > old) { P.records[key] = r.score; if (old) add('Record battu', 40); } else out.record = `${old.toLocaleString('fr-FR')} ${r.unit}`;
  } else if (match && r.finished) {
    add(r.mode !== 'fight' ? 'Match terminé' : 'Combat terminé', 40);
    if (r.draw) add('Match nul', 25); else if (r.place === 1) add('Victoire', 60 * D.xp);
    if (r.aces) add(`${r.aces} ace${r.aces > 1 ? 's' : ''}`, Math.min(5, r.aces) * 8);
    if (r.goals) add(`${r.goals} but${r.goals > 1 ? 's' : ''}`, Math.min(5, r.goals) * 10);
  } else if (r.finished) add(r.mode === 'adventure' ? (r.variant === 'duel' ? 'Duel terminé' : 'Temple ouvert') : r.variant === 'knock' ? 'Élimination terminée' : 'Arrivée', kart ? 40 : 60);
  if (!solo && !match && r.finished && r.of > 1 && r.kind !== 'trial') add(`${r.place}${r.place === 1 ? 're' : 'e'} place`, ([60, 35, 15][r.place - 1] || 0) * D.xp);
  const clean = kart && r.finished && !r.st.walls && !r.st.hits;
  if (clean) add('Course propre', 20);
  if (!solo && r.st && r.finished && r.st.style) add(`${r.st.style} points de style`, Math.min(60, r.st.style / 60));
  // stars: winning against the computer, more for a higher difficulty
  if (won && kart && (r.kind === 'race' || r.kind === 'cup')) {
    const had = P.stars[r.track] || 0;
    if (D.stars > had) { P.stars[r.track] = D.stars; add(D.stars - had > 1 ? `${D.stars - had} nouvelles étoiles` : 'Nouvelle étoile', 40 * (D.stars - had)); }
    out.stars = D.stars;
  }
  if (r.kind === 'trial' && r.finished) {
    const k = runKey(r.track, r.drive, r.veh), prev = P.best[k] ?? null, m = medalFor(r.track, r.drive, r.veh, r.time);
    out.prev = prev; out.medal = m; out.newBest = prev == null || r.time < prev;
    if (out.newBest) { P.best[k] = Math.round(r.time * 1000) / 1000; if (prev != null) add('Record battu', 30); }
    const had = P.medals[r.track] || 0;
    if (m > had) { P.medals[r.track] = m; add(`Médaille : ${MEDALS[m]}`, [0, 40, 70, 120][m] - [0, 40, 70, 120][had]); }
  }
  if (kart) { S.drift += r.st.drift || 0; S.km += (r.st.dist || 0) / 1000; }
  if (kart && r.finished) { S.races++; P.tracks[r.track] = 1; if (won) { S.wins++; P.vehs[r.veh] = 1; } }
  // daily challenges count karting only
  if (kart) daily().forEach((c, i) => {
    if (P.daily.done[i]) return;
    P.daily.n[i] += c.add(r);
    if (P.daily.n[i] >= c.goal) { P.daily.done[i] = 1; add('Défi du jour : ' + c.text, 80); }
  });
  const golds = Object.values(P.medals).filter((m) => m === 3).length;
  badge(out, add, {
    first: won && kart, clean, hard: won && kart && r.diff === 'hard' && r.kind !== 'free', sim: won && kart && r.drive === 'sim',
    drift: S.drift >= 300, tour: Object.keys(TRACKS).every((t) => P.tracks[t]), garage: Object.keys(P.vehs).length >= 5,
    foot: r.mode === 'foot' && won && !r.draw, foot11: r.mode === 'foot' && won && !r.draw && r.size === 11, fight: r.mode === 'fight' && won, tennis: r.mode === 'tennis' && won, moto: r.mode === 'moto' && won, bmx: r.mode === 'bmx' && r.clean, rally: r.mode === 'tennis' && r.rally >= 15, perfect: r.mode === 'fight' && r.perfect,
    gold: golds >= 5, jump: r.mode === 'platform' && r.finished, temple: r.mode === 'adventure' && r.finished && r.variant === 'coop',
  });
  return finish(out, before);
}
function badge(out, add, tests) { for (const k in tests) if (tests[k] && !P.badges[k]) { P.badges[k] = 1; out.badges.push(BADGES[k][0]); add('Badge : ' + BADGES[k][0], 100); } }
function finish(out, before) {
  out.after = levelOf(); out.unlocked = [];
  for (let l = before.level + 1; l <= out.after.level; l++) out.unlocked.push(...unlockedAt(l));
  save(); return out;
}

/* ---------- championships ---------- */
export function startCup(id, diff, drive, veh) { P.cup = { id, i: 0, diff, drive, veh, pts: {} }; save(); }
// ids: finishing order of a race. Returns the standings [[id, points]…] and whether it was the last race.
export function cupRace(ids) {
  const C = P.cup; ids.forEach((id, i) => { C.pts[id] = (C.pts[id] || 0) + (POINTS[i] || 0); });
  const table = ids.map((id) => [id, C.pts[id]]).sort((a, b) => b[1] - a[1]); // ties: the last race decides
  C.i++; const over = C.i >= CUPS[C.id].tracks.length;
  const info = { table, over, id: C.id, done: C.i, total: CUPS[C.id].tracks.length };
  if (over) P.cup = null;
  save(); return info;
}
export function cupWon(id, place, diff) {
  const before = levelOf(), lines = [], out = { lines, before, badges: [] }, D = DIFFS[diff] || DIFFS.normal;
  const add = (text, xp) => { xp = Math.round(xp); lines.push([text, xp]); P.xp += xp; };
  add(`${CUPS[id].name}, ${place}${place === 1 ? 're' : 'e'} place`, ([200, 120, 60, 30][place - 1] || 30) * D.xp);
  const rank = Math.max(0, 4 - place); if (rank > (P.cups[id] || 0)) P.cups[id] = rank; // 3 gold, 2 silver, 1 bronze
  badge(out, add, { cup: place === 1, cups: Object.keys(CUPS).every((c) => P.cups[c] === 3) });
  return finish(out, before);
}

/* ---------- ghosts of the best runs ---------- */
export function ghostOf(track, drive, veh) {
  try { return (JSON.parse(localStorage.getItem(GHOSTS) || '{}'))[runKey(track, drive, veh)] || null; } catch (e) { return null; }
}
export function saveGhost(track, drive, veh, g) {
  let all = {}; try { all = JSON.parse(localStorage.getItem(GHOSTS) || '{}') || {}; } catch (e) {}
  const k = runKey(track, drive, veh); delete all[k]; all[k] = g; // newest last
  let keys = Object.keys(all);
  while (keys.length > MAX_GHOSTS) delete all[keys.shift()];
  for (;;) { // when the browser's storage is full, the oldest ghosts go first
    try { localStorage.setItem(GHOSTS, JSON.stringify(all)); return true; } catch (e) { keys = Object.keys(all); if (keys.length < 2) return false; delete all[keys[0]]; }
  }
}
