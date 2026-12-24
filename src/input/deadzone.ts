/** Zone morte radiale : la direction est gardée, l'amplitude repart de 0 au bord de la zone. */
export function radial(x: number, y: number, dead: number): [number, number] {
  const l = Math.hypot(x, y);
  if (l <= dead || l === 0) return [0, 0];
  const k = Math.min(1, (l - dead) / (1 - dead)) / l;
  return [x * k, y * k];
}
