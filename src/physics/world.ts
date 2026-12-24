// Monde Rapier, chargé seulement quand un écran en a besoin (WebAssembly).
import type RAPIER from '@dimforge/rapier3d-compat';
export type Rapier = typeof RAPIER;
let ready: Promise<Rapier> | null = null;
export function loadRapier(): Promise<Rapier> {
  ready ??= import('@dimforge/rapier3d-compat').then(async (m) => { await m.default.init(); return m.default; }).catch((e) => { ready = null; throw e; });
  return ready;
}
