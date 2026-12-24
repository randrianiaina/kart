// Kart circuits. Each loop is a closed Catmull-Rom curve through `ctrl` (x, z in metres),
// checked so that no two stretches of road come within 60 m of each other.
export const TRACKS = {
  anosy: {
    name: 'Lac Anosy', hint: 'Le tour du lac et de son monument, circuit équilibré.',
    ctrl: [[0, 0], [70, -14], [130, 6], [158, 60], [132, 118], [70, 132], [34, 100], [-6, 126], [-62, 132], [-112, 96], [-128, 36], [-96, -8], [-46, -22]],
    ground: 'grass', sky: 0xbfd6e6, fog: 0.0045,
    lake: { x: 20, z: 60, r: 30, sx: 1.3, sz: 0.9 }, landmark: 'anosy',
    trees: 260, treeColors: [0x8f7ad8, 0x3d6b3a], jacaranda: 0.45, houses: 'hills',
  },
  analakely: {
    name: 'Analakely', hint: 'Circuit de ville serré entre les immeubles et les pavillons du marché.',
    ctrl: [[0, 0], [55, -2], [90, -20], [122, -6], [134, 38], [114, 70], [132, 104], [112, 136], [70, 140], [40, 118], [12, 140], [-42, 135], [-68, 100], [-66, 42], [-40, 12]],
    ground: 'asphalt', sky: 0xcad7e0, fog: 0.006,
    lake: null, landmark: 'market',
    trees: 40, treeColors: [0x8f7ad8, 0x3d6b3a], jacaranda: 0.7, houses: 'city',
  },
  ivato: {
    name: 'Rizières d’Ivato', hint: 'Longues lignes droites entre les rizières, près de l’aéroport.',
    ctrl: [[0, 0], [120, 0], [200, 10], [232, 50], [200, 92], [120, 96], [60, 80], [0, 104], [-70, 104], [-112, 70], [-112, 25], [-70, 0]],
    ground: 'laterite', sky: 0xd5e4ec, fog: 0.0035,
    lake: null, landmark: 'tower', paddies: true,
    trees: 70, treeColors: [0x4f7a3a, 0x3d6b3a], jacaranda: 0, houses: 'village',
  },
  ambohimanga: {
    name: 'Colline d’Ambohimanga', hint: 'Virages en forêt autour de la colline royale.',
    ctrl: [[0, 0], [50, -20], [100, -5], [115, 40], [152, 70], [132, 118], [85, 110], [60, 145], [10, 138], [-22, 105], [-62, 112], [-98, 75], [-78, 32], [-40, 22]],
    ground: 'grass', sky: 0xc4d8d2, fog: 0.006,
    lake: null, landmark: 'rova',
    trees: 1400, treeColors: [0x2f5a2c, 0x3d6b3a], jacaranda: 0.1, houses: 'village',
  },
};
export const TRACK_IDS = Object.keys(TRACKS);
