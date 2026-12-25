// The buttons of football and brawl: which button does what, and how each device names it.
import { BTN } from './input.js';

const PS = { S: '✕', E: '○', W: '□', N: '△', L1: 'L1', R1: 'R1', L2: 'L2', R2: 'R2' };
const XB = { S: 'A', E: 'B', W: 'X', N: 'Y', L1: 'LB', R1: 'RB', L2: 'LT', R2: 'RT' };
const KEYS = {
  foot: { touch: { S: 'Passe', N: 'Profondeur', E: 'Centre', W: 'Tir', L1: 'Changer', R2: 'Sprint' }, kb1: { S: 'Espace', N: 'I', E: 'L', W: 'E', L1: 'U', R1: 'O', L2: 'P', R2: 'Maj' }, kb2: { S: 'Entrée', N: ',', E: '.', W: '/', L1: '7', R1: '9', L2: '3', R2: 'Maj' } },
  fight: { touch: { W: 'Garde', N: 'Poing', E: 'Pied', S: 'Projeter', L1: 'Coup lourd', R1: 'Spécial' }, kb1: { W: 'J', N: 'K', E: 'L', S: 'M', L1: 'U', R1: 'O', L2: 'P', R2: 'I' }, kb2: { W: 'Maj', N: '/', E: '.', S: '2', L1: '7', R1: '9', L2: '1', R2: '3' } },
};
export const isPS = (id) => /054c|dualsense|dualshock|playstation|^wireless controller/i.test(id || '');
// dev: pad, ps, kb1 or kb2
export const names = (mode, dev) => (dev === 'ps' ? PS : (KEYS[mode] && KEYS[mode][dev]) || XB);
// the other games name their buttons the Xbox way
const TO_PS = { A: '✕', B: '○', X: '□', Y: '△', LT: 'L2', RT: 'R2', LB: 'L1', RB: 'R1', 'LT / RT': 'L2 / R2' };
export const toPS = (k) => TO_PS[k] || k;

// the full list, for the help page and the pause menu
export const LIST = {
  foot: [
    ['En attaque, avec le ballon', [
      ['Stick G', 'Se déplacer'], ['{R2}', 'Sprinter, dosé par la gâchette'], ['{S}', 'Passe courte au sol. Gardé appuyé : plus forte'], ['{N}', 'Passe en profondeur'], ['{L1} + {N}', 'Passe lobée en profondeur'], ['{E}', 'Passe en hauteur, centre'], ['{W}', 'Tir, gardé appuyé : plus fort. Près de son but : dégagement'],
      ['{R1} + {W}', 'Tir enroulé'], ['{L1} + {W}', 'Lob'], ['{W} puis {S}', 'Feinte de frappe'], ['Stick D', 'Gestes : crochet, roulette vers l’avant, râteau vers l’arrière']]],
    ['En défense, sans le ballon', [
      ['{L1}', 'Changer de joueur (ou stick D vers un joueur)'], ['{S}', 'Gardé appuyé : presser le porteur'], ['{L2}', 'Gardé appuyé : défense rapprochée, coupe les passes'], ['{E}', 'Tacle glissé'], ['{W}', 'Charge à l’épaule, ou dégager un ballon libre'],
      ['{R1}', 'Gardé appuyé : pressing d’un coéquipier'], ['{N}', 'Gardé appuyé : sortie du gardien']]],
  ],
  fight: [
    ['Boutons', [
      ['{W}', 'Garde (H)'], ['{N}', 'Poing (P)'], ['{E}', 'Pied (K)'], ['{S}', 'Projection (H + P)'], ['{L1}', 'Coup puissant (P + K)'], ['{R2}', 'Coup de pied puissant (H + K)'], ['{R1}', 'Spécial, ruée si répété (H + P + K)'], ['{L2}', 'Provocation, remplit un peu la jauge']]],
    ['Déplacements', [
      ['Avant, avant', 'Courir'], ['Arrière, arrière', 'Pas en arrière'], ['Haut', 'Sauter'], ['Bas', 'S’accroupir, passe sous les coups hauts'], ['Haut, haut ou bas, bas', 'Pas de côté, évite les coups droits']]],
    ['Coups avec une direction', [
      ['Avant + {N}', 'Coup de coude (moyen)'], ['Haut + {N}', 'Uppercut (moyen)'], ['Bas + {N}', 'Poing bas'], ['Avant + {E}', 'Pied moyen'], ['Bas + {E}', 'Balayage (bas)'], ['Bas + {S}', 'Projection d’un adversaire accroupi']]],
    ['Défense', [
      ['{W} ou arrière', 'Bloque les coups hauts et moyens'], ['Bas + {W}', 'Bloque les coups bas'], ['Haut-arrière + {W}', 'Contre un coup haut'], ['Arrière + {W}', 'Contre un poing moyen'], ['Avant + {W}', 'Contre un pied moyen'], ['Bas-arrière + {W}', 'Contre un coup bas'],
      ['{S} quand on vous saisit', 'Déchoppe'], ['{W} en touchant le sol', 'Relevée rapide'], ['{N} ou {E} au sol', 'Attaque en se relevant']]],
    ['Jauge', [
      ['Haut ou bas + {R1}', 'Attaque latérale'], ['Avant + {R1}', 'Coup briseur, jauge pleine'], ['Arrière + {R1}', 'Super contre, demi-jauge'], ['Arrière + {L1} gardé', 'Coup de grâce, une fois par manche, sous la moitié de vie'], ['{S} après une projection', 'Enchaîne la prise']]],
  ],
};
const put = (s, n) => s.replace(/\{(\w+)\}/g, (_, k) => n[k]);
const KB = [['Stick G', 'Directions'], ['Stick D', 'Sprint, deux fois']];
export function listHTML(mode, dev) {
  const n = names(mode, dev), kb = dev.startsWith('kb'), has = (k) => dev !== 'touch' || (![...k.matchAll(/\{(\w+)\}/g)].some((m) => !n[m[1]]) && k !== 'Stick D');
  return LIST[mode].map(([t, rows]) => `<div class="cmds"><h3>${t}</h3><dl>${rows.filter(([k]) => has(k)).map(([k, v]) => `<div><dt>${put(kb ? KB.reduce((s, [a, b]) => s.replace(a, b), k) : k, n)}</dt><dd>${v}</dd></div>`).join('')}</dl></div>`).join('');
}
// the few reminders shown during play
export function hints(mode, dev, m, p) {
  const n = names(mode, dev), L = mode === 'fight' ? [['W', 'Garde'], ['N', 'Poing'], ['E', 'Pied'], ['S', 'Projection'], ['L1', 'Coup puissant'], ['R1', 'Spécial']]
    : m && m.ball && m.ball.owner && m.ball.owner.team === p.team ? [['S', 'Passe'], ['N', 'Profondeur'], ['E', 'Centre'], ['W', 'Tir'], ['R2', 'Sprint']] : [['L1', 'Changer'], ['S', 'Presser'], ['E', 'Tacle'], ['W', 'Épaule'], ['L2', 'Contenir']];
  return L.map(([k, t]) => [n[k], t]);
}
// presses given as a, b and c only (older recordings, tests) become football or brawl buttons
export const bits = (inp, a, b, c) => (inp.r != null ? inp.r : (inp.a ? a : 0) | (inp.b ? b : 0) | (inp.c ? c : 0));
export { BTN };
