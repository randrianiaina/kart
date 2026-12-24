// Ce qu'on peut faire dans chaque mode, et sur quel bouton. Les modes lisent des actions, jamais un
// bouton : le remappage, les icônes et l'aide à l'écran viennent tous de cette table.
export type ModeId = 'hub' | 'kart' | 'platform' | 'adventure' | 'foot' | 'fight';
export interface Action { id: string; label: string; button: number; key: string }
const A = 0, B = 1, X = 2, Y = 3, LT = 6, RT = 7;

export const ACTIONS: Record<ModeId, Action[]> = {
  hub: [
    { id: 'jump', label: 'Sauter', button: A, key: 'Espace' },
    { id: 'use', label: 'Entrer, parler', button: X, key: 'E' },
    { id: 'run', label: 'Courir', button: RT, key: 'Maj' },
  ],
  kart: [
    { id: 'gas', label: 'Accélérer', button: RT, key: 'Espace' },
    { id: 'brake', label: 'Freiner', button: LT, key: 'S' },
    { id: 'hand', label: 'Frein à main, déraper', button: A, key: 'Maj' },
    { id: 'horn', label: 'Klaxon', button: B, key: 'H' },
    { id: 'item', label: 'Objet', button: X, key: 'E' },
    { id: 'view', label: 'Changer de vue', button: Y, key: 'V' },
  ],
  platform: [
    { id: 'jump', label: 'Sauter', button: A, key: 'Espace' },
    { id: 'run', label: 'Courir', button: RT, key: 'Maj' },
  ],
  adventure: [
    { id: 'jump', label: 'Sauter', button: A, key: 'Espace' },
    { id: 'run', label: 'Courir', button: RT, key: 'Maj' },
  ],
  foot: [
    { id: 'pass', label: 'Passe, changer de joueur', button: A, key: 'Espace' },
    { id: 'shoot', label: 'Tir (garder appuyé), tacle', button: B, key: 'E' },
    { id: 'sprint', label: 'Sprint', button: RT, key: 'Maj' },
  ],
  fight: [
    { id: 'jump', label: 'Sauter', button: A, key: 'Espace' },
    { id: 'punch', label: 'Poing', button: X, key: 'E' },
    { id: 'kick', label: 'Pied', button: Y, key: 'E + direction' },
    { id: 'guard', label: 'Garde', button: LT, key: 'Maj' },
    { id: 'special', label: 'Attaque spéciale (jauge pleine)', button: RT, key: 'Maj + E' },
  ],
};
/** Boutons jamais remappés : ils servent à la pause et à la navigation. */
export const RESERVED = [9, 16];
export type Binds = Partial<Record<ModeId, Record<string, number>>>;

export const buttonFor = (binds: Binds, mode: ModeId, action: string): number =>
  binds[mode]?.[action] ?? ACTIONS[mode].find((a) => a.id === action)!.button;

/** Place une action sur un bouton ; si le bouton sert déjà dans ce mode, les deux actions s'échangent. */
export function rebind(binds: Binds, mode: ModeId, action: string, button: number): Binds {
  if (RESERVED.includes(button)) return binds;
  const now: Record<string, number> = {};
  for (const a of ACTIONS[mode]) now[a.id] = buttonFor(binds, mode, a.id);
  const other = Object.keys(now).find((k) => k !== action && now[k] === button);
  if (other) now[other] = now[action]!;
  now[action] = button;
  return { ...binds, [mode]: now };
}

export interface Pad { buttons: number[]; lx: number; ly: number; rx: number; ry: number }
/** Forme commune lue par tous les modes (clavier, tactile ou manette). */
export interface State {
  x: number; y: number; a: boolean; b: boolean; c: boolean; start: boolean;
  view?: boolean; cx?: number; cy?: number; pad?: boolean; gas?: number; lt?: number; a0?: boolean; b0?: boolean;
  horn?: boolean; kick?: boolean; special?: boolean;
}
/** Traduit une manette en actions du mode. */
export function mapPad(mode: ModeId, binds: Binds, p: Pad): State {
  const v = (id: string) => p.buttons[buttonFor(binds, mode, id)] ?? 0, on = (id: string) => v(id) > 0.35;
  const s: State = { x: p.lx, y: p.ly, a: false, b: false, c: false, start: (p.buttons[9] ?? 0) > 0.5, cx: p.rx, cy: p.ry, pad: true };
  // la croix directionnelle remplace le stick gauche
  if (p.buttons[14]) s.x = -1; if (p.buttons[15]) s.x = 1; if (p.buttons[12]) s.y = -1; if (p.buttons[13]) s.y = 1;
  switch (mode) {
    case 'kart': return { ...s, y: 0, gas: v('gas'), lt: v('brake'), a0: false, b0: on('hand'), c: on('item'), view: on('view'), horn: on('horn') };
    case 'foot': return { ...s, a: on('pass'), c: on('shoot'), b: on('sprint') };
    case 'fight': return { ...s, a: on('jump'), c: on('punch'), kick: on('kick'), b: on('guard'), special: on('special') };
    case 'hub': return { ...s, a: on('jump'), b: on('run'), c: on('use') };
    default: return { ...s, a: on('jump'), b: on('run') };
  }
}
