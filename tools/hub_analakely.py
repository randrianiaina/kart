"""Hub d'Analakely à partir du STL TerraPrinter du centre de Tana (données © contributeurs OpenStreetMap, ODbL).
Repère : u le long de l'avenue de l'Indépendance (0 = côté gare), v en travers, échelle réduite à environ 40 %.
usage : python3 -I tools/hub_analakely.py <centre.stl> <sortie.json> <sol.webp>"""
import sys, os, json, numpy as np, cv2
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
src, out, ground = sys.argv[1:4]
n = (os.path.getsize(src) - 84) // 50
a = np.memmap(src, dtype=np.dtype([('n', '<3f4'), ('v', '<9f4'), ('c', '<u2')]), offset=84, mode='r'); T = np.array(a['v']).reshape(-1, 3, 3)
# couches : le fichier n'a pas de noms, mais chaque sorte d'objet part d'une hauteur fixe sous le sol
T = T.astype(np.float64); _, inv = np.unique(np.round(T.reshape(-1, 3) * 1000).astype(np.int64), axis=0, return_inverse=True); inv = inv.reshape(-1, 3); m = inv.max() + 1
G = coo_matrix((np.ones(len(inv) * 2), (np.r_[inv[:, 0], inv[:, 1]], np.r_[inv[:, 1], inv[:, 2]])), shape=(m, m)); nc, lab = connected_components(G, directed=False); comp = lab[inv[:, 0]]
zn = np.full(nc, 1e9); np.minimum.at(zn, comp, T[..., 2].min(1)); kind = np.round(zn, 2)[comp]
e = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); keep = e[:, 2] > .5 * np.linalg.norm(e, axis=1); T, comp, kind = T[keep], comp[keep], kind[keep]
px = np.stack([(T[..., 0] + 100) * 1000 / 70, (90 - T[..., 1]) * 1000 / 70], -1)
A, B, S = np.array([330., 495.]), np.array([640., 825.]), .44
U = (B - A) / np.linalg.norm(B - A); V = np.array([-U[1], U[0]])
P = np.stack([(px - A) @ U, (px - A) @ V], -1) * S; h = T[..., 2].mean(1); c = P.mean(1)
X0, X1, Y0, Y1 = -90, 300, -110, 140
k = (c[:, 0] > X0) & (c[:, 0] < X1) & (c[:, 1] > Y0) & (c[:, 1] < Y1); P, h, comp, kind = P[k], h[k], comp[k], kind[k]
# bâtiments : composantes connexes, contour simplifié
Z = 10; L = []; is_b = kind == 3.8
for i in np.unique(comp[is_b]):
    w = comp == i
    t = P[w]; q = t.reshape(-1, 2); lo = q.min(0) - .5; sz = ((q.max(0) - lo + .5) * Z).astype(int)
    im = np.zeros((sz[1], sz[0]), np.uint8)
    for tri in t: cv2.fillPoly(im, [((tri - lo) * Z).astype(np.int32)], 255)
    cs, _ = cv2.findContours(im, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not cs: continue
    ct = max(cs, key=cv2.contourArea); area = cv2.contourArea(ct) / Z ** 2
    if area < 5: continue
    ap = cv2.approxPolyDP(ct, 5 if area < 60 else 7, True).reshape(-1, 2) / Z + lo
    r = cv2.minAreaRect(ct); full = area / max(.01, r[1][0] * r[1][1] / Z ** 2)
    if len(ap) < 4 or full > .84: ap = cv2.boxPoints(r) / Z + lo
    rect = 1 if len(ap) == 4 and full > .8 else 0
    L.append([rect, round(float(np.median(h[w])), 2), *[round(float(z), 1) for z in ap.reshape(-1)]])
# sol peint : terre, herbe, rues, trottoirs
Z = 7; W, H = (X1 - X0) * Z, (Y1 - Y0) * Z; road = np.zeros((H, W), np.uint8); bld = road.copy(); water = road.copy()
put = lambda im, t: cv2.fillPoly(im, [((t - [X0, Y0]) * Z).astype(np.int32)], 255)
path = road.copy()
for t, z in zip(P, kind):
    if z == 4.4: put(road, t)
    elif z == 4.2: put(water, t)
    elif z == 4.5: put(path, t)
rng = np.random.default_rng(4); noise = cv2.resize(rng.random((H // 42, W // 42)).astype(np.float32), (W, H), interpolation=cv2.INTER_CUBIC)
img = np.zeros((H, W, 3), np.float32); img[:] = (92, 128, 166)  # BGR, terre claire
img[noise > .56] = (72, 132, 112)
walk = cv2.dilate(road, np.ones((21, 21), np.uint8)); img[walk > 0] = (146, 164, 180); img[path > 0] = (150, 166, 180); img[road > 0] = (84, 80, 80); img[(water > 0) & (road == 0)] = (134, 152, 170)  # parkings et places
X = lambda u: int((u - X0) * Z); Y = lambda v: int((v - Y0) * Z)
def rect(u0, v0, u1, v1, col): cv2.rectangle(img, (X(u0), Y(v0)), (X(u1), Y(v1)), col, -1)
rect(-14, -14, 2, 20, (136, 156, 178))                  # parvis de la gare
rect(4, -.4, 172, 9.4, (84, 80, 80)); rect(6, 1.9, 168, 6.9, (146, 164, 180)); rect(8, 2.7, 166, 6.1, (70, 136, 106))   # terre-plein planté
for q in [q for q in range(8, 166, 5) if all(abs(q + 1 - z) > 4 for z in (4, 47, 104, 131, 169))]: rect(q, -2.1, q + 2.2, -1.9, (214, 226, 232)); rect(q, 10.4, q + 2.2, 10.6, (214, 226, 232))
for q in (4, 47, 104, 131, 169):
    for w in np.arange(-3.6, 12.2, 1.1): rect(q - 1.4, w, q + 1.4, w + .5, (222, 232, 238))
rect(196, -26, 266, -10, (128, 150, 174))               # marché
img = np.clip(img * (1 + (noise[..., None] - .5) * .1), 0, 255).astype(np.uint8)
cv2.imwrite(ground, img, [cv2.IMWRITE_WEBP_QUALITY, 80])
json.dump({'box': [X0, Y0, X1, Y1], 'buildings': L}, open(out, 'w'), separators=(',', ':'))
print('bâtiments', len(L), os.path.getsize(out), 'octets ; sol', os.path.getsize(ground))
# sol réaliste : masque (rouge = chaussée et lignes, vert = trottoirs et places, bleu = herbe) et ombre au pied des murs
lines = (img.min(2) > 200)
g = lambda *c: np.all(np.abs(img.astype(int) - np.array(c)) < 26, axis=2)
walkable = (walk > 0) | (path > 0) | ((water > 0)); m = np.zeros((H, W, 3), np.uint8)
grass_ = noise > .56; plaza = np.zeros((H, W), bool)
for (u0, v0, u1, v1) in ((-14, -14, 2, 20), (196, -26, 266, -10), (6, 1.9, 168, 6.9)): plaza[Y(v0):Y(v1), X(u0):X(u1)] = True
roadm = road > 0; roadm[Y(-.4):Y(9.4), X(4):X(172)] = True; roadm &= ~plaza
med = np.zeros((H, W), bool); med[Y(2.7):Y(6.1), X(8):X(166)] = True
m[..., 0] = np.where((walkable | plaza) & ~roadm & ~med, 255, 0); gr = (grass_ & ~walkable & ~plaza & ~roadm) | med; m[..., 1] = np.where((walkable | plaza) & ~roadm & ~med, 255, 0); m[..., 2] = np.where(roadm, np.where(lines, 255, 170), 0)
m[..., 0] = np.where(gr, 255, 0)
cv2.imwrite(ground.replace('.webp', '-masque.webp'), m, [cv2.IMWRITE_WEBP_QUALITY, 62])
b2 = np.zeros((H, W), np.uint8)
for q in L: cv2.fillPoly(b2, [((np.array(q[2:]).reshape(-1, 2) - [X0, Y0]) * Z).astype(np.int32)], 255)
ao = 255 - cv2.resize(cv2.GaussianBlur(b2, (0, 0), 1.5 * Z), (W // 6, H // 6), interpolation=cv2.INTER_AREA)
cv2.imwrite(ground.replace('.webp', '-ombre.webp'), ao, [cv2.IMWRITE_WEBP_QUALITY, 80])
print('masque', os.path.getsize(ground.replace('.webp', '-masque.webp')), 'ombre', os.path.getsize(ground.replace('.webp', '-ombre.webp')))
