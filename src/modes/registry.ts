// Les jeux, chargés à la demande quand on lance une partie.
import type { ModeId } from '../input/actions';
export interface ModeInfo { title: string; hint: string; icon: string; localOnly: boolean; load: () => Promise<unknown> }
export const MODES: Record<Exclude<ModeId, 'hub'>, ModeInfo> = {
  kart: { title: 'Course', hint: 'Dix-neuf circuits de Tana et des communes, objets et dérapages.', icon: 'i-kart', localOnly: false, load: () => import('./kart.js').then((m) => m.default) },
  foot: { title: 'Football', hint: 'Matchs à 5, à 7 ou à 11.', icon: 'i-ball', localOnly: true, load: () => import('./foot.js').then((m) => m.default) },
  fight: { title: 'Combat', hint: 'De 2 à 4 combattants, en 2 manches gagnantes.', icon: 'i-fist', localOnly: true, load: () => import('./fight.js').then((m) => m.default) },
  platform: { title: 'Plateformes', hint: 'Le premier à l’arche d’arrivée gagne.', icon: 'i-run', localOnly: false, load: () => import('./platform.js').then((m) => m.default) },
  adventure: { title: 'Aventure', hint: 'Trouvez les 12 fragments, ouvrez le temple.', icon: 'i-map', localOnly: false, load: () => import('./adventure.js').then((m) => m.default) },
};
