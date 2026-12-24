// Où l'on entre dans chaque jeu, dans le quartier. Seuls les jeux jouables ont une place.
import type { ModeId } from '../input/actions';
export interface Point { mode: Exclude<ModeId, 'hub'>; name: string; where: string; x: number; z: number; color: number; icon: string }
export const POINTS: Point[] = [
  { mode: 'foot', name: 'Football', where: 'Parvis de la gare', x: -6.5, z: 3.4, color: 0x4fae5b, icon: 'i-ball' },
  { mode: 'kart', name: 'Course', where: 'Avenue de l’Indépendance', x: 28, z: 4.4, color: 0xffc93c, icon: 'i-kart' },
  { mode: 'fight', name: 'Combat', where: 'Place de sable', x: 73, z: 15.4, color: 0xe0483a, icon: 'i-fist' },
  { mode: 'adventure', name: 'Aventure', where: 'Arrêt des taxi-be', x: 152, z: 15.6, color: 0x3fb6e8, icon: 'i-map' },
  { mode: 'platform', name: 'Plateformes', where: 'En haut des escaliers', x: 214, z: 53, color: 0xb08cf0, icon: 'i-run' },
];
/** Point le plus proche à portée, ou null. */
export function pointAt(x: number, z: number, reach = 3.4): Point | null {
  let best: Point | null = null, d = reach;
  for (const p of POINTS) { const q = Math.hypot(p.x - x, p.z - z); if (q < d) { d = q; best = p; } }
  return best;
}
