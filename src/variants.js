// The rules each game can be played with, and the automatic difficulty.
// Every entry: id, name, one line of explanation.
export const VARIANTS = {
  kart: [['race', 'Course', 'Le premier à finir les tours gagne.'], ['knock', 'Élimination', 'Le dernier est éliminé toutes les 20 secondes, jusqu’au vainqueur.']],
  moto: [['race', 'Course', 'Le premier à finir les tours gagne.'], ['knock', 'Élimination', 'Le dernier est éliminé toutes les 20 secondes, jusqu’au vainqueur.'], ['stunt', 'Cascades', '90 secondes pour marquer : roue arrière, sauts et frôlements. Enchaînez pour multiplier.']],
  platform: [['race', 'Course', 'Le premier sous l’arche gagne.'], ['wave', 'La vague', 'Une vague avance derrière vous. Atteignez l’arche avant elle.']],
  adventure: [['coop', 'Ensemble', 'Trouvez les 12 fragments à plusieurs ou seul, puis ouvrez le temple.'], ['chrono', 'Contre la montre', '75 secondes au départ, et 12 de plus par fragment.'], ['duel', 'Duel', 'À deux ou plus : le plus de fragments gagne. Un élan sur un rival lui en vole un.']],
  foot: [['match', 'Match', 'Le plus de buts à la fin du temps.'], ['golden', 'But en or', 'Le premier but gagne le match.'], ['pens', 'Tirs au but', 'Cinq tirs chacun, puis mort subite. Vous tirez, puis vous gardez le but.']],
  fight: [['rounds', 'Combat', 'Le premier à gagner 2 manches l’emporte.'], ['survival', 'Survie', 'Des vagues d’adversaires de plus en plus forts, à plusieurs dans la même équipe.']],
  tennis: [['match', 'Match', 'Jeux et set, comme au stade.'], ['tie', 'Super jeu décisif', 'Un seul jeu, le premier à 10 points avec 2 d’écart.'], ['targets', 'Cibles', '90 secondes : visez les cercles. Les plus petits rapportent le plus.']],
  bmx: [['race', 'Descente', 'Le temps compte, et 1 000 points de figures retirent une seconde.'], ['style', 'Concours de figures', 'Seuls les points comptent : enchaînez saltos, 360 et rampes.']],
};
export const variantOf = (mode, id) => { const L = VARIANTS[mode] || []; return (L.find((v) => v[0] === id) || L[0] || ['race'])[0]; };
export const variantInfo = (mode, id) => (VARIANTS[mode] || []).find((v) => v[0] === variantOf(mode, id));

// Settings between "Facile" (0), "Normal" (1) and "Difficile" (2): numbers slide from one to the next.
export function blend(table, k) {
  const E = table.easy, N = table.normal, H = table.hard, [a, b, f] = k <= 1 ? [E, N, Math.max(0, k)] : [N, H, Math.min(1, k - 1)], mix = (x, y) => (typeof x === 'number' && typeof y === 'number' ? x + (y - x) * f : Array.isArray(x) ? x.map((v, i) => mix(v, y[i])) : f < 0.5 ? x : y);
  if (typeof a !== 'object') return mix(a, b); if (Array.isArray(a)) return mix(a, b); const o = {}; for (const key in a) o[key] = mix(a[key], b[key]); return o;
}
export const levelIndex = (id) => ({ easy: 0, normal: 1, hard: 2 }[id] ?? 1);
export const levelName = (k) => (k < 0.5 ? 'easy' : k < 1.5 ? 'normal' : 'hard');
