// Trois niveaux de qualité. « Auto » choisit selon l'appareil, puis baisse d'un cran si l'image ne suit pas.
import { load, save } from './storage';

export type Level = 'low' | 'medium' | 'high';
export interface Quality { name: string; ratio: number; shadows: boolean; shadowMap: number; lite: boolean; people: number; post: boolean }
export const LEVELS: Record<Level, Quality> = {
  low: { name: 'Légère', ratio: 1, shadows: false, shadowMap: 1024, lite: true, people: 8, post: false },
  medium: { name: 'Moyenne', ratio: 1.5, shadows: true, shadowMap: 1024, lite: false, people: 16, post: true },
  high: { name: 'Haute', ratio: 2, shadows: true, shadowMap: 2048, lite: false, people: 26, post: true },
};
export type Choice = 'auto' | Level;
const ORDER: Level[] = ['low', 'medium', 'high'];

export interface Device { gpu: string; mobile: boolean; cores: number; memory: number }
export function pick(d: Device): Level {
  if (/swiftshader|llvmpipe|software|basic render/i.test(d.gpu)) return 'low';
  const weak = /mali-[gt]?[0-7]\d?\b|adreno \(tm\) [1-6]\d\d|powervr|intel\(r\) hd graphics/i.test(d.gpu);
  if (d.mobile) return weak || d.memory <= 4 ? 'low' : 'medium';
  if (weak || d.cores <= 2) return 'low';
  return /nvidia|geforce|rtx|radeon rx|apple m[1-9]/i.test(d.gpu) && d.cores >= 6 ? 'high' : 'medium';
}

let choice = load<Choice>('tr-quality', 'auto');
if (choice !== 'auto' && !LEVELS[choice]) choice = 'auto';
let auto: Level = 'medium';
export const getChoice = () => choice;
export const level = (): Level => (choice === 'auto' ? auto : choice);
export const quality = (): Quality => LEVELS[level()];
export function detect(d: Device) { auto = pick(d); }
export function setChoice(c: Choice) { choice = c; save('tr-quality', c); }

/** Auto : baisse d'un cran après 6 s sous 28 i/s. Renvoie vrai si le niveau a changé. */
let slow = 0;
export function watch(fps: number, seconds: number): boolean {
  if (choice !== 'auto' || auto === 'low') return false;
  slow = fps < 28 ? slow + seconds : 0;
  if (slow < 6) return false;
  slow = 0; auto = ORDER[ORDER.indexOf(auto) - 1]!; return true;
}
