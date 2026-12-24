// On-screen display of the "Ultra réaliste" style: dark panels in the corners, one framed panel in
// the middle, and the controls of the device in use at the bottom. Every value comes from the game.
import { ITEMS } from './karting.js';
import { pensDots, pensHint } from './pens.js';
const hx = (c) => '#' + c.toString(16).padStart(6, '0');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clock = (s) => { s = Math.max(0, s); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(2).padStart(5, '0')}`; };
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const nth = (n) => `${n}${n === 1 ? 'er' : 'e'}`;
const ROAD = { pave: 'Pavés', asphalt: 'Asphalte' }, SIDE = { walk: 'Trottoir', grass: 'Herbe', laterite: 'Latérite', asphalt: 'Gravier' };
// items and notices come from the race itself

const KEYS = {
  kart: { pad: [['Stick G', 'Diriger'], ['A', 'Accélérer'], ['B', 'Déraper, figure en l’air'], ['X', 'Objet'], ['LT / RT', 'Frein / Gaz']], kb1: [['Q D', 'Diriger'], ['Espace', 'Accélérer'], ['S', 'Freiner'], ['Maj', 'Déraper'], ['E', 'Objet'], ['V', 'Vue']], kb2: [['← →', 'Diriger'], ['↑ ↓', 'Gaz et frein'], ['Maj', 'Déraper'], ['/', 'Objet'], ['O', 'Vue']] },
  platform: { pad: [['Stick G', 'Avancer'], ['A', 'Sauter, deux fois en l’air'], ['B', 'Courir'], ['X', 'Élan']], kb1: [['Q D', 'Avancer'], ['Espace', 'Sauter, deux fois en l’air'], ['Maj', 'Courir'], ['E', 'Élan']], kb2: [['← →', 'Avancer'], ['Entrée', 'Sauter, deux fois en l’air'], ['Maj', 'Courir'], ['/', 'Élan']] },
  adventure: { pad: [['Stick G', 'Marcher'], ['Stick D', 'Caméra'], ['A', 'Sauter'], ['B', 'Courir'], ['X', 'Élan']], kb1: [['Z Q S D', 'Marcher'], ['J L', 'Caméra'], ['Espace', 'Sauter'], ['Maj', 'Courir'], ['E', 'Élan']], kb2: [['Flèches', 'Marcher'], ['Entrée', 'Sauter'], ['Maj', 'Courir'], ['/', 'Élan']] },
  foot: { pad: [['Stick G', 'Courir'], ['A', 'Passe, long : profondeur'], ['X', 'Tir ou tacle'], ['B', 'Sprint, deux fois : feinte']], kb1: [['Z Q S D', 'Courir'], ['Espace', 'Passe, long : profondeur'], ['E', 'Tir ou tacle'], ['Maj', 'Sprint, deux fois : feinte']], kb2: [['Flèches', 'Courir'], ['Entrée', 'Passe, long : profondeur'], ['/', 'Tir ou tacle'], ['Maj', 'Sprint, deux fois : feinte']] },
  moto: { pad: [['Stick G', 'Diriger, équilibre'], ['A', 'Gaz'], ['B', 'Roue arrière, figure en l’air'], ['X', 'Turbo']], kb1: [['Q D', 'Diriger'], ['Espace', 'Gaz'], ['Maj', 'Roue arrière, figure en l’air'], ['Z S', 'Équilibre, frein'], ['E', 'Turbo']], kb2: [['← →', 'Diriger'], ['Entrée', 'Gaz'], ['Maj', 'Roue arrière, figure en l’air'], ['↑ ↓', 'Équilibre, frein'], ['/', 'Turbo']] },
  bmx: { pad: [['Stick G', 'Diriger, tourner en l’air'], ['A', 'Tenir puis relâcher : saut'], ['X', 'Superman'], ['B', 'Frein, barspin en l’air']], kb1: [['Q D', 'Diriger, 360'], ['Z S', 'Saltos'], ['Espace', 'Tenir puis relâcher : saut'], ['E', 'Superman'], ['Maj', 'Frein, barspin']], kb2: [['← →', 'Diriger, 360'], ['↑ ↓', 'Saltos'], ['Entrée', 'Tenir puis relâcher : saut'], ['/', 'Superman'], ['Maj', 'Frein, barspin']] },
  tennis: { pad: [['Stick G', 'Bouger et viser'], ['A', 'Lifté, service'], ['X', 'À plat'], ['B', 'Coupé, haut : lob, bas : amorti']], kb1: [['Z Q S D', 'Bouger et viser'], ['Espace', 'Lifté, service'], ['E', 'À plat'], ['Maj', 'Coupé, haut : lob, bas : amorti']], kb2: [['Flèches', 'Bouger et viser'], ['Entrée', 'Lifté, service'], ['/', 'À plat'], ['Maj', 'Coupé, haut : lob, bas : amorti']] },
  fight: { pad: [['Stick G', 'Bouger'], ['X', 'Frapper'], ['B', 'Parer, avec le stick : esquive'], ['A', 'Sauter']], kb1: [['Q D', 'Bouger'], ['E', 'Frapper'], ['Maj', 'Parer, avec Q ou D : esquive'], ['Espace', 'Sauter']], kb2: [['← →', 'Bouger'], ['/', 'Frapper'], ['Maj', 'Parer, avec ← → : esquive'], ['Entrée', 'Sauter']] },
};
const keys = (ctx, mode, p) => { const d = ctx.device ? ctx.device(p) : 'kb1'; if (d === 'touch') return ''; return `<div class="u-keys">${KEYS[mode][d].map(([k, t]) => `<span><kbd>${k}</kbd>${t}</span>`).join('')}</div>`; };
const top = (label, big, sub = '', hot = false) => `<div class="u-top${hot ? ' hot' : ''}"><small>${label}</small><b>${big}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
const time = (label, t, warn) => `<div class="u-time"><small>${label}</small><b${warn ? ' class="warn"' : ''}>${t}</b></div>`;

export const HUD = {
  kart(m, p, players) {
    const k = p.k, rank = m.ranking(players).indexOf(p) + 1, t = Math.max(0, m.ctx.time()), lap = Math.max(1, Math.min(m.laps, k.lap)), off = m.offroad(p);
    const place = m.place || {}, name = off ? SIDE[place.walk ? 'walk' : m.T0.ground] || 'Bas-côté' : ROAD[place.road] || 'Asphalte';
    // in simulation the figure is the tyres' grip; in arcade it is the top speed the surface allows
    const val = m.ctx.drive === 'sim' ? `Adhérence ${off ? Math.round((0.55 + k.V.off * 0.4) * 100) : 100} %` : `Vitesse max ${off ? Math.round(k.V.off * 100) : 100} %`;
    const left = m.firstFinish != null && k.ft == null ? Math.max(0, Math.ceil(m.firstFinish + 25 - t)) : null, goal = m.ctx.goals && m.ctx.goals.find((g) => t <= g[1]);
    const no = m.notice(p), mid = no ? top(no.label, no.big, no.sub, no.hot) : m.trial ? top('Contre-la-montre', `Tour ${lap}/${m.laps}`, goal ? `${goal[0]} à battre : ${clock(goal[1])}` : '') : top('Position', `${nth(rank)} sur ${players.length}`, left != null ? `Fin de course dans ${left} s` : m.progress(p, true));
    const frac = k.V.gears > 1 ? k.rpm : Math.min(1, Math.max(0, k.speed) / k.V.top), gear = k.speed < -0.5 ? 'R' : k.V.gears > 1 ? k.gear : '', it = k.item && ITEMS[k.item];
    return `<div class="u-surf${off ? ' off' : ''}"><svg><use href="#i-car"/></svg><div><small>Surface actuelle</small><b>${name} (${val})</b></div></div>` + mid + time(m.T0.name.replace(' (carte réelle)', ''), clock(m.variant === 'stunt' ? 90 - t : k.ft ?? t)) +
      `<div class="u-map"><svg viewBox="0 0 100 100"><path d="${m.mapPath}" class="mm-road"/>${players.filter((q) => q.k && q.k.out == null).map((q) => { const [x, y] = m.map(q.k.x, q.k.z); return `<circle cx="${x}" cy="${y}" r="${q === p ? 4.4 : 3}" fill="${hx(q.color)}" stroke="#fff6e4" stroke-width="${q === p ? 1.7 : 0.7}"/>`; }).join('')}</svg></div>` +
      `<div class="u-speed"><div><b>${Math.round(Math.max(0, k.speed) * 3.6)}</b><span>km/h</span>${gear !== '' ? `<i>${gear}</i>` : ''}</div><div class="u-bar${frac > 0.9 ? ' hot' : ''}"><i style="width:${Math.round(Math.min(1, frac) * 100)}%"></i></div></div>` +
      (it ? `<div class="u-item"><svg><use href="#${it.icon}"/></svg><b>${it.label}${k.uses > 1 ? ` ×${k.uses}` : ''}</b></div>` : '') + (m.gauge ? m.gauge(p) : '') + keys(m.ctx, m.keysId || 'kart', p);
  },
  moto(m, p, players) { return HUD.kart(m, p, players); },
  platform(m, p, players) {
    const t = Math.max(0, m.ctx.time()), rank = m.ranking(players).indexOf(p) + 1, at = (q) => Math.max(0, Math.min(100, (q.b.x / m.length) * 100)), left = m.firstFinish != null && p.ft == null ? Math.max(0, Math.ceil(m.firstFinish + 40 - t)) : null;
    return `<div class="u-score"><small>Parcours</small><b>${Math.round(at(p))} %</b><em>${p.coins} pièce${p.coins > 1 ? 's' : ''}</em></div>` + top(players.length > 1 ? 'Position' : 'Course de plateformes', players.length > 1 ? `${nth(rank)} sur ${players.length}` : 'Jusqu’à l’arche', m.wave && p.ft == null ? m.gap(p) : p.rush > 0 ? 'Sprint' : left != null ? `Fin de course dans ${left} s` : p.fell ? `${p.fell} chute${p.fell > 1 ? 's' : ''}` : 'Aucune chute') + time('Chrono', clock(p.ft ?? t)) +
      `<div class="track"><div class="line"></div>${m.wave ? `<u style="width:${Math.max(0, Math.min(100, (m.front() / m.length) * 100))}%"></u>` : ''}<div class="flag"></div>${players.filter((q) => q.b).map((q) => `<i class="${q === p ? 'me' : ''}" style="--c:${hx(q.color)};left:${at(q)}%"></i>`).join('')}</div>` + keys(m.ctx, 'platform', p);
  },
  adventure(m, p) {
    const n = m.frags.filter((f) => f.by).length, t = Math.max(0, m.ctx.time()), cp = m.compass(p);
    const duel = m.rules === 'duel', mine = m.counts[p.id] || 0, rival = duel ? (m.all || []).filter((q) => q !== p).map((q) => [q.name, m.counts[q.id] || 0]).sort((a, b) => b[1] - a[1])[0] : null, coop = m.rules === 'coop';
    return `<div class="u-score"><small>${duel ? 'Vos fragments' : 'Fragments'}</small><b>${duel ? mine : n}<u>${duel ? (rival ? ` contre ${rival[1]}` : '') : '/12'}</u></b><div class="gems">${m.frags.map((f) => `<i class="${f.by ? 'on' : ''}"></i>`).join('')}</div></div>` + top(n === 12 && coop ? 'Entrez dans le temple' : 'Fragment le plus proche', `<i class="needle" style="transform:rotate(${cp.deg}deg)"></i>${cp.dist} m`, n === 12 && coop ? 'Il est ouvert, sur la colline' : `Encore ${12 - n} à trouver`) + time(coop ? 'Exploration' : 'Temps restant', clock(m.won ? m.won.t : coop ? t : m.limit() - t), !coop && m.limit() - t < 15) +
      `<div class="u-hearts" aria-label="${p.hearts} vies sur 3">${[0, 1, 2].map((i) => `<svg class="${i < p.hearts ? 'on' : ''}"><use href="#i-heart"/></svg>`).join('')}</div>` + keys(m.ctx, 'adventure', p);
  },
  foot(m, p) {
    const [A, B] = m.colors, left = m.golden ? Math.max(0, m.ctx.time()) - m.pausedFor : Math.max(0, m.minutes * 60 + m.pausedFor - Math.max(0, m.ctx.time())), call = m.call && m.ctx.time() < m.call.until, { L, W } = m.F, fps = m.ctx.fps && m.ctx.fps();
    if (m.pens) { const c = pensHint(m, p), k = m.men[m.pens.k], h = k && k.human && k.human.local ? k.human : null, v = Math.round(m.pens.charge * 100); return `<div class="u-pill tl">${m.where}</div><div class="u-match"><span><i style="--c:${hx(A)}"></i>${m.names[0]}<b style="color:${hx(A)}">${m.score[0]}</b></span><time>Tirs au but</time><span><b style="color:${hx(B)}">${m.score[1]}</b>${m.names[1]}<i style="--c:${hx(B)}"></i></span></div><div class="pdots"><span>${pensDots(m, 0)}</span><span>${pensDots(m, 1)}</span></div>` + (c ? `<div class="u-call pk">${c}</div>` : '') + (h && v > 2 && m.pens.st === 'aim' ? `<div class="u-stam"><div><small>Puissance du tir</small><em>${v} %</em><div class="u-bar hot"><i style="width:${v}%"></i></div></div></div>` : ''); }
    if (!m.radar || m.tick % 5 === 0) m.radar = `<svg viewBox="${-L - 1} ${-W - 1} ${2 * L + 2} ${2 * W + 2}"><rect x="${-L}" y="${-W}" width="${2 * L}" height="${2 * W}" class="fl"/><path d="M0 ${-W}V${W}" class="fl"/>${m.men.map((q) => `<circle cx="${q.x.toFixed(1)}" cy="${q.z.toFixed(1)}" r="${(L * (q.human ? 0.05 : 0.036)).toFixed(2)}" fill="${hx(m.colors[q.team])}"${q.human ? ` stroke="#fff6e4" stroke-width="${(L * 0.016).toFixed(2)}"` : ''}/>`).join('')}<circle cx="${m.ball.x.toFixed(1)}" cy="${m.ball.z.toFixed(1)}" r="${(L * 0.024).toFixed(2)}" fill="#fff"/></svg>`;
    return `<div class="u-pill tl">${m.where}</div><div class="u-match"><span><i style="--c:${hx(A)}"></i>${m.names[0]}<b style="color:${hx(A)}">${m.score[0]}</b></span><time>${mmss(left)}</time><span><b style="color:${hx(B)}">${m.score[1]}</b>${m.names[1]}<i style="--c:${hx(B)}"></i></span></div>` +
      (fps ? `<div class="u-pill tr">${fps} i/s</div>` : '') + (m.replay ? '<div class="u-call">Ralenti, A pour passer</div>' : call ? `<div class="u-call">${m.call.text}</div>` : '') + `<div class="u-radar">${m.radar}</div>` +
      `<div class="u-stam">${m.humans.filter((h) => h.local).map((h, i) => { const c = h.f.charge > 0.02, v = Math.round((c ? h.f.charge : h.f.stam) * 100); return `<div><small>${m.humans.length > 1 ? esc(h.name) : 'J1'}, ${c ? 'puissance du tir' : 'sprint'}</small><em>${v} %</em><div class="u-bar${c ? ' hot' : ''}"><i style="width:${v}%"></i></div></div>`; }).join('')}</div>` + keys(m.ctx, 'foot', p);
  },
  bmx(m, p, players) {
    const b = p.b, t = Math.max(0, m.ctx.time()), rank = m.ranking(players).indexOf(p) + 1, no = m.notice(p), left = m.first != null && p.ft == null ? Math.max(0, Math.ceil(m.first + 25 - t)) : null, at = (q) => Math.max(0, Math.min(100, (q.b.s / m.end) * 100));
    return `<div class="u-score"><small>Figures</small><b>${Math.round(b.pts).toLocaleString('fr-FR')}</b><em>${m.ctx.variant === 'style' ? `Meilleure : ${b.best}` : `${(b.pts / 1000).toFixed(1).replace('.', ',')} s en moins`}</em></div>` + (no ? top(no.label, no.big, no.sub, no.hot) : top('Position', players.length > 1 ? `${nth(rank)} sur ${players.length}` : 'En piste', left != null ? `Fin de course dans ${left} s` : `${Math.round((b.s / m.end) * 100)} % de la descente`)) + time('Fianarantsoa', clock(p.ft ?? t)) +
      `<div class="u-speed"><div><b>${Math.round(b.v * 3.6)}</b><span>km/h</span></div><div class="u-bar${b.charge >= 1 ? ' hot' : ''}"><i style="width:${Math.round((b.charge > 0 ? b.charge : Math.min(1, b.v / 22)) * 100)}%"></i></div></div>` +
      `<div class="track"><div class="line"></div><div class="flag"></div>${players.filter((q) => q.b).map((q) => `<i class="${q === p ? 'me' : ''}" style="--c:${hx(q.color)};left:${at(q)}%"></i>`).join('')}</div>` + keys(m.ctx, 'bmx', p);
  },
  tennis(m, p) {
    const n = m.notice(), h = m.hint(p), c = p.man && p.man.kind ? Math.round(p.man.prep * 100) : -1, S = { lift: 'Lifté', flat: 'À plat', slice: 'Coupé' };
    return `<div class="u-score u-board"><small>${m.where}</small>${m.board().map((r) => `<div><i class="${r.serve ? 'on' : ''}" style="--c:${hx(r.color)}"></i><span>${esc(r.name)}</span><b>${r.games}</b><em>${r.pts}</em></div>`).join('')}</div>` +
      (n ? `<div class="u-top"><small>${m.aimed ? 'Cibles' : m.tie ? 'Jeu décisif' : 'Arbitre'}</small><b>${esc(n.text)}</b>${n.sub ? `<em>${esc(n.sub)}</em>` : ''}</div>` : h ? `<div class="u-call">${h}</div>` : '') + (m.aimed ? time('Temps restant', m.leftTime()) : time('Échange', m.rally > 1 ? `${m.rally} frappes` : `Record ${m.best}`)) +
      (c >= 0 ? `<div class="u-stam"><div><small>${S[p.man.kind] || ''}, préparation</small><em>${c} %</em><div class="u-bar${c > 95 ? ' hot' : ''}"><i style="width:${c}%"></i></div></div></div>` : '') + keys(m.ctx, 'tennis', p);
  },
  fight(m, p) {
    const card = (f, i) => f.blank ? '<div></div>' : `<div class="u-fighter ${i % 2 ? 'r' : ''} ${f.ko ? 'ko' : ''}" data-note="${m.noteOf(f)}"><div><i style="--c:${hx(f.color)}"></i><b>${esc(f.name)}</b><span aria-label="${m.surv ? `${f.kos || 0} adversaires battus` : `${f.wins} manche gagnée`}">${m.surv ? (f.team ? '' : `${f.kos || 0} K.-O.`) : [0, 1].map((k) => `<u class="${k < f.wins ? 'on' : ''}"></u>`).join('')}</span><em>${Math.round(f.hp ?? 100)}</em></div><div class="u-bar hp"><i style="width:${Math.round(f.hp ?? 100)}%;background:${hx(f.color)}"></i></div><div class="u-bar pw ${f.power >= 100 ? 'full' : ''}"><i style="width:${Math.round(f.power || 0)}%"></i></div></div>`;
    const ready = m.all.find((f) => !f.bot && f.p.local && f.power >= 100 && !f.ko);
    return `<div class="u-fight">${m.shown().map(card).join('')}</div><div class="u-round"><small>${m.surv ? 'Vague' : `Manche ${m.round}`}</small><b>${m.surv ? m.round : Math.max(0, Math.ceil(m.left))}</b></div>` + (ready ? `<div class="u-call">Attaque spéciale : ${m.ctx.device && m.ctx.device(p) !== 'pad' ? 'parade puis frappe' : 'B puis X'}</div>` : '') + keys(m.ctx, 'fight', p);
  },
};
