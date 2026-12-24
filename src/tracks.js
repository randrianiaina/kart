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
  rocade: {
    name: 'Rocade d’Iarivo', hint: 'Grande voie rapide éclairée, larges courbes et rond-point central.',
    ctrl: [[0, 0], [150, -10], [260, 20], [300, 90], [250, 150], [130, 160], [20, 150], [-80, 120], [-110, 60], [-80, 10]],
    ground: 'grass', sky: 0xd2e2ea, fog: 0.0032, lake: null, landmark: 'roundabout', lamps: true, paddies: true,
    trees: 60, treeColors: [0x4f7a3a, 0x3d6b3a], jacaranda: 0, houses: 'village',
  },
  masay: {
    name: 'Marais Masay', hint: 'Autour du marais, au pied des tours de bureaux d’Ankorondrano.',
    ctrl: [[0, 0], [80, -20], [150, 10], [170, 80], [130, 140], [60, 150], [-10, 130], [-60, 90], [-50, 30]],
    ground: 'grass', sky: 0xc9d9e3, fog: 0.005, lake: { x: 52, z: 68, r: 34, sx: 1.25, sz: 0.95 }, landmark: 'towers', reeds: true,
    trees: 120, treeColors: [0x8f7ad8, 0x3d6b3a], jacaranda: 0.35, houses: 'city',
  },
  bypass: {
    name: 'Bypass', hint: 'Route rapide en S entre rizières et briqueteries.',
    ctrl: [[0, 0], [100, -30], [200, -10], [260, 50], [230, 120], [150, 110], [90, 150], [10, 170], [-70, 140], [-100, 70], [-60, 20]],
    ground: 'laterite', sky: 0xd8e3e8, fog: 0.0038, lake: null, landmark: 'kilns', kilns: true, paddies: true,
    trees: 90, treeColors: [0x6f8a6a, 0x4f7a3a], jacaranda: 0, euca: 0.6, houses: 'village',
  },
  iavoloha: {
    name: 'Iavoloha', hint: 'Avenue droite et pelouses du palais, circuit très rapide.',
    ctrl: [[0, 0], [180, 0], [220, 30], [220, 110], [180, 140], [0, 140], [-40, 110], [-40, 30]],
    ground: 'grass', sky: 0xcfe0ea, fog: 0.004, lake: null, landmark: 'palace', lamps: true,
    trees: 160, treeColors: [0x8f7ad8, 0x3d6b3a], jacaranda: 0.5, houses: 'hills',
  },
  ambohijanaka: {
    name: 'Ambohijanaka', hint: 'Route de village sinueuse entre collines et rizières, autour de l’église.',
    ctrl: [[0, 0], [50, -25], [100, -10], [120, 30], [170, 40], [180, 95], [130, 120], [110, 170], [50, 160], [20, 120], [-30, 140], [-70, 100], [-50, 50]],
    ground: 'laterite', sky: 0xd0e0e6, fog: 0.0055, lake: null, landmark: 'church', paddies: true,
    trees: 260, treeColors: [0x6f8a6a, 0x3d6b3a], jacaranda: 0, euca: 0.5, houses: 'village',
  },
  alasora: {
    name: 'Alasora', hint: 'La colline royale, les rizières et les fours à briques.',
    ctrl: [[0, 0], [70, 10], [110, -30], [170, -10], [180, 60], [140, 90], [160, 140], [90, 160], [40, 120], [-20, 150], [-70, 110], [-60, 40]],
    ground: 'laterite', sky: 0xd5e1e6, fog: 0.005, lake: null, landmark: 'rova', kilns: true, paddies: true,
    trees: 220, treeColors: [0x6f8a6a, 0x3d6b3a], jacaranda: 0.1, euca: 0.4, houses: 'village',
  },
  ambohimangakely: {
    name: 'Ambohimangakely', hint: 'Épingles serrées dans les eucalyptus, sur les collines de l’est.',
    ctrl: [[0, 0], [60, -30], [130, -20], [155, 40], [122, 75], [155, 112], [110, 160], [40, 150], [0, 110], [-50, 130], [-90, 80], [-60, 30]],
    ground: 'grass', sky: 0xc6d8d4, fog: 0.006, lake: null, landmark: 'church',
    trees: 1100, treeColors: [0x6f8a6a, 0x3d6b3a], jacaranda: 0, euca: 0.85, houses: 'village',
  },
  betsizaraina: {
    name: 'Betsizaraina', hint: 'Campagne vallonnée, champs et tombeaux familiaux.',
    ctrl: [[0, 0], [90, 0], [140, 40], [120, 100], [160, 150], [100, 190], [30, 160], [-30, 180], [-90, 130], [-80, 60], [-40, 30]],
    ground: 'grass', sky: 0xd2e1e4, fog: 0.005, lake: null, landmark: 'tombs', paddies: true,
    trees: 300, treeColors: [0x6f8a6a, 0x3d6b3a], jacaranda: 0.05, euca: 0.5, houses: 'village',
  },
  ambohidratrimo: {
    name: 'Ambohidratrimo', hint: 'Autour de la colline historique, au nord-ouest de la ville.',
    ctrl: [[0, 0], [60, -20], [120, 0], [150, 50], [200, 80], [180, 140], [120, 130], [80, 170], [20, 150], [-30, 100], [-80, 90], [-90, 30], [-40, 10]],
    ground: 'grass', sky: 0xcbdcdc, fog: 0.0055, lake: null, landmark: 'rova', paddies: true,
    trees: 600, treeColors: [0x6f8a6a, 0x2f5a2c], jacaranda: 0.1, euca: 0.5, houses: 'village',
  },
  'reel-anosy': {
    name: 'Anosy (carte réelle)', hint: 'Le vrai tour du lac Anosy : rues, bâtiments et arbres tirés de la carte de la ville (données © contributeurs OpenStreetMap, via terraprinter.com).',
    ctrl: [[-257.8, -198.3], [-220.6, -213.2], [-178.3, -218.8], [-137.4, -222.2], [-96.9, -216.9], [-56.9, -201.7], [-19.2, -181.0], [12.9, -158.3], [20.6, -122.7], [15.1, -76.0], [13.9, -28.7], [5.6, 7.4], [-25.2, 21.9], [-69.7, 31.8], [-108.7, 50.6], [-142.4, 43.9], [-172.3, 14.1], [-199.5, -21.3], [-225.7, -53.8], [-253.2, -85.2], [-274.9, -119.7], [-277.5, -161.8]],
    ground: 'grass', sky: 0xc9d9e3, fog: 0.004, lake: null, landmark: null, real: 'anosy',
    trees: 0, treeColors: [0x8f7ad8, 0x3d6b3a], jacaranda: 0.5, houses: 'none',
  },
  'reel-mahamasina': {
    name: 'Mahamasina (carte réelle)', hint: 'Autour du stade de Mahamasina, sur les vraies rues du quartier (données © contributeurs OpenStreetMap, via terraprinter.com).',
    ctrl: [[38.1, 58.8], [65.7, 48.7], [97.5, 42.6], [127.5, 31.1], [158.2, 19.3], [193.5, 17.2], [223.7, 29.1], [233.6, 55.4], [228.2, 89.8], [222.5, 123.3], [220.2, 154.8], [218.8, 188.3], [210.1, 216.8], [182.9, 223.3], [145.1, 218.7], [107.4, 216.2], [74.1, 214.4], [47.0, 204.8], [27.2, 181.6], [15.7, 149.2], [13.2, 113.8], [20.4, 81.6]],
    ground: 'grass', sky: 0xc9d9e3, fog: 0.004, lake: null, landmark: null, real: 'anosy',
    trees: 0, treeColors: [0x8f7ad8, 0x3d6b3a], jacaranda: 0.3, houses: 'none',
  },
};
export const TRACK_IDS = Object.keys(TRACKS);
