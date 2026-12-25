// Solo screen: single race, championships, time trial, and the player's progress.
import * as G from './progress.js';
import { TRACKS } from './tracks.js';
import { VARIANTS, variantInfo, levelName } from './variants.js';
import { VEHICLES } from './vehicles.js';

const $ = (id) => document.getElementById(id);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
export const fmtT = (s) => (s == null ? '—' : `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`);
const short = (t) => TRACKS[t].name.replace(' (carte réelle)', '');
const label = (t) => (TRACKS[t].real ? short(t) + ', vraie carte' : short(t));
const stars = (n) => `<i class="st" aria-label="${n} étoile${n > 1 ? 's' : ''} sur 3">${'★'.repeat(n)}<s>${'★'.repeat(3 - n)}</s></i>`;
const medal = (m) => `<i class="md m${m}" title="${G.MEDALS[m] || 'Pas encore de médaille'}"></i>`;
const TABS = { race: 'Course', cup: 'Championnat', trial: 'Contre-la-montre', me: 'Progression' };

export const solo = { tab: 'race', diff: 'auto', cup: 'centre' };
try { const s = JSON.parse(localStorage.getItem('tr-solo') || '{}'); if (TABS[s.tab]) solo.tab = s.tab; if (G.LEVELS[s.diff]) solo.diff = s.diff; if (G.CUPS[s.cup]) solo.cup = s.cup; } catch (e) {}
const keep = () => { try { localStorage.setItem('tr-solo', JSON.stringify(solo)); } catch (e) {} };

const chips = (list, on, attr) => `<div class="styles" role="radiogroup">${list.map(([k, html, off]) => `<button type="button" role="radio" aria-checked="${k === on}" class="${k === on ? 'on' : ''}" data-${attr}="${k}" ${off ? 'disabled' : ''}>${html}</button>`).join('')}</div>`;
const bar = (n, goal) => `<div class="pbar" role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${Math.floor(n)}"><i style="width:${Math.min(100, (n / goal) * 100)}%"></i></div>`;

export function levelCard() {
  const L = G.levelOf(), next = G.unlockedAt(L.level + 1);
  return `<div class="lvl"><b class="lvn">${L.level}</b><div class="lvi"><div class="lvt"><b>${L.title}</b><span>${Math.round(L.into)} / ${L.size} XP</span></div>${bar(L.into, L.size)}` +
    `<small>${next.length ? `Au niveau ${L.level + 1} : ${next.join(', ')}` : `Niveau ${L.level + 1} à atteindre`}</small></div><div class="lvs"><b>${G.starCount()}</b><span>étoiles sur ${G.maxStars()}</span></div></div>`;
}
const diffBox = () => { const n = G.DIFFS[levelName(G.levelFor('kart', solo.diff))].stars; return `<div class="stylebox"><p class="slabel">Difficulté</p>${chips(Object.entries(G.LEVELS), solo.diff, 'diff')}<p class="shint">${solo.diff === 'auto' ? `Le niveau suit vos résultats. En ce moment : ${G.skillName('kart')}. ` : ''}Une victoire vaut ${n} étoile${n > 1 ? 's' : ''} sur le circuit.</p></div>`; };
const rulesBox = (cur) => `<div class="stylebox"><p class="slabel">Mode de jeu</p>${chips(VARIANTS.kart.map(([k, n]) => [k, n]), cur, 'rules')}<p class="shint">${variantInfo('kart', cur)[2]}</p></div>`;
const trackBox = (cur, mark) => `<div class="stylebox"><p class="slabel">Circuit</p>${chips(Object.keys(TRACKS).map((t) => [t, `<span class="nm">${label(t)} ${mark(t)}</span>`]), cur, 'strack').replace(/data-strack="([\w-]+)"/g, '$& style="--img:url(assets/shots/t-$1.webp)"')}<p class="shint">${TRACKS[cur].hint}</p></div>`;

// h: { track, veh, drive, color, pickTrack, pickColor, garage, start }
export function renderSolo(h) {
  const focus = document.activeElement && document.activeElement.closest('#solo') ? { ...document.activeElement.dataset } : null;
  const C = G.P.cup, t = solo.tab;
  $('soloLevel').innerHTML = levelCard();
  $('soloTabs').innerHTML = Object.entries(TABS).map(([k, n]) => `<button type="button" role="tab" aria-selected="${k === t}" class="${k === t ? 'on' : ''}" data-tab="${k}">${n}</button>`).join('');
  let html = '', go = 'Lancer la course';
  if (t === 'race') html = trackBox(h.track, (k) => stars(G.P.stars[k] || 0)) + rulesBox(h.rules) + diffBox();
  if (t === 'cup') {
    if (C) {
      go = `Reprendre, course ${C.i + 1} sur ${G.CUPS[C.id].tracks.length}`;
      html = `<div class="stylebox"><p class="slabel">${G.CUPS[C.id].name}, en cours</p><p class="lead">Prochain circuit : ${label(G.CUPS[C.id].tracks[C.i])}. Vous avez ${C.pts.L0 || 0} points, difficulté ${(G.LEVELS[C.diff] || 'Normal').toLowerCase()}, avec ${VEHICLES[C.veh].name}.</p><button type="button" class="ibtn" data-dropcup="1" style="align-self:flex-start">Abandonner ce championnat</button></div>`;
    } else {
      go = 'Commencer le championnat';
      html = `<div class="cups" role="radiogroup" aria-label="Championnat">${Object.entries(G.CUPS).map(([k, c]) => `<button type="button" role="radio" aria-checked="${k === solo.cup}" class="cup ${k === solo.cup ? 'on' : ''}" data-cup="${k}">${medal(G.P.cups[k] || 0)}<b>${c.name}</b><span>${c.tracks.map(short).join(', ')}</span></button>`).join('')}</div>` + diffBox();
    }
  }
  if (t === 'trial') {
    go = 'Lancer le chrono';
    const T = G.targets(h.track, h.drive, h.veh), best = G.bestOf(h.track, h.drive, h.veh);
    html = trackBox(h.track, (k) => medal(G.P.medals[k] || 0)) +
      `<div class="times"><div><span>Votre record</span><b>${fmtT(best)}</b></div>${T ? [3, 2, 1].map((m, i) => `<div>${medal(m)}<span>${G.MEDALS[m]}</span><b>${fmtT(T[i])}</b></div>`).join('') : ''}</div>` +
      `<p class="shint">Trois tours, sans objets ni adversaires. ${best != null ? 'La voiture transparente rejoue votre record.' : 'Votre meilleur essai deviendra un fantôme à battre.'} Les temps dépendent du véhicule et de la conduite.</p>`;
  }
  if (t === 'me') {
    const S = G.P.stats;
    html = `<div class="stylebox"><p class="slabel">Défis du jour</p><ul class="goals">${G.daily().map((c) => `<li class="${c.done ? 'ok' : ''}"><span>${c.text}</span><b>${c.done ? 'Réussi' : `${Math.floor(c.n)} / ${c.goal}`}</b>${bar(c.done ? c.goal : c.n, c.goal)}</li>`).join('')}</ul></div>` +
      `<div class="stylebox"><p class="slabel">Voitures à débloquer</p><ul class="unl">${Object.entries(VEHICLES).filter(([, v]) => v.level).map(([k, v]) => `<li class="${G.hasVehicle(k) ? 'ok' : ''}"><b>${v.name}</b><span>${G.hasVehicle(k) ? 'Débloquée' : 'Niveau ' + v.level}</span></li>`).join('')}</ul></div>` +
      `<div class="stylebox"><p class="slabel">Badges, ${Object.keys(G.P.badges).length} sur ${Object.keys(G.BADGES).length}</p><ul class="badges">${Object.entries(G.BADGES).map(([k, [n, d]]) => `<li class="${G.P.badges[k] ? 'ok' : ''}"><b>${n}</b><span>${d}</span></li>`).join('')}</ul></div>` +
      `<p class="shint">${S.races} courses terminées, ${S.wins} victoires, ${S.km.toFixed(1)} km parcourus. La progression est gardée sur cet appareil.</p>`;
  }
  const paint = `<div class="stylebox"><p class="slabel">Couleur</p><div class="swatches wrap" role="radiogroup" aria-label="Couleur">${G.PAINTS.map((p) => { const ok = G.hasPaint(p.c); return `<button type="button" role="radio" aria-checked="${p.c === h.color}" aria-label="${p.name}${ok ? '' : `, niveau ${p.level}`}" title="${p.name}${ok ? '' : `, niveau ${p.level}`}" class="${p.c === h.color ? 'on' : ''}" data-paint="${p.c}" style="background:${hex(p.c)}" ${ok ? '' : 'disabled'}>${ok ? '' : p.level}</button>`; }).join('')}</div></div>`;
  $('soloBody').innerHTML = html;
  const cars = t !== 'me' && !(t === 'cup' && C);
  $('soloGarage').hidden = !cars; $('soloPaint').innerHTML = cars ? paint : '';
  $('soloGo').hidden = t === 'me'; $('soloGo').querySelector('span').textContent = go;
  const on = (sel, fn) => $('solo').querySelectorAll(`[data-${sel}]`).forEach((b) => b.addEventListener('click', () => { fn(b.dataset[sel]); keep(); h.refresh(); }));
  on('tab', (v) => { solo.tab = v; }); on('diff', (v) => { solo.diff = v; }); on('cup', (v) => { solo.cup = v; });
  on('rules', (v) => h.pickRules(v)); on('strack', (v) => h.pickTrack(v)); on('paint', (v) => h.pickColor(+v)); on('dropcup', () => { G.P.cup = null; G.save(); });
  // the buttons were redrawn: give the keyboard focus back to the same one
  if (focus) for (const k in focus) { const b = $('solo').querySelector(`[data-${k}="${focus[k]}"]`); if (b) { b.focus({ preventScroll: true }); break; } }
}

// What the race brought, under the ranking.
export function gainHtml(out) {
  if (!out) return '';
  const up = out.after.level > out.before.level;
  return `<div class="gain">${out.stars ? `<p class="big">${stars(out.stars)}</p>` : ''}${out.medal ? `<p class="big">${medal(out.medal)} Médaille : ${G.MEDALS[out.medal]}</p>` : ''}` +
    (out.record ? `<p class="big">Votre record : ${out.record}</p>` : '') + `<ul>${out.lines.map(([t, n]) => `<li><span>${t}</span><b>+${n} XP</b></li>`).join('')}</ul>` +
    (up ? `<p class="up">Niveau ${out.after.level} : ${out.after.title}${out.unlocked.length ? `<span>Débloqué. ${out.unlocked.join(', ')}</span>` : ''}</p>` : '') + levelCard() + '</div>';
}
