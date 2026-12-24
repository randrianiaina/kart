// Quel modèle de manette ? On le lit dans son nom, pour montrer les bonnes icônes.
export type Model = 'xbox' | 'playstation' | 'switch' | 'generic';
export function modelOf(id: string): Model {
  const s = id.toLowerCase();
  if (/054c|playstation|dualshock|dualsense|ps[345]\b|sony|^wireless controller/.test(s)) return 'playstation';
  if (/057e|nintendo|switch|pro controller|joy-con/.test(s)) return 'switch';
  if (/045e|xbox|xinput/.test(s)) return 'xbox';
  return 'generic';
}
export const MODEL_NAME: Record<Model, string> = { xbox: 'Xbox', playstation: 'PlayStation', switch: 'Switch Pro', generic: 'Manette' };

// Noms des 17 boutons, dans l'ordre du « mapping standard » (0 = bouton du bas).
const XBOX = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', '⧉', '☰', 'L3', 'R3', '↑', '↓', '←', '→', '⌂'];
const NAMES: Record<Model, string[]> = {
  xbox: XBOX, generic: XBOX,
  playstation: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS'],
  switch: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'L3', 'R3', '↑', '↓', '←', '→', '⌂'],
};
export const buttonName = (m: Model, i: number) => NAMES[m][i] ?? `B${i}`;
export const glyph = (m: Model, i: number) => `<kbd class="gl ${m} b${i}">${buttonName(m, i)}</kbd>`;
