"""Circuits from TerraPrinter GLB tiles (named layers, true north and scale).
usage: python3 -I tools/glb_export.py <name> <tile.glb> <out.bin>"""
import json, struct, sys, numpy as np, cv2
from scipy.interpolate import splprep, splev
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
# loop: points on a 1100 px map of the tile (about 3.4 m per px); unit: game metres per px; crop in px
C = {
 'fenoarivo': dict(c=(848, 352), half=250, unit=1.0, loop=[(848,228),(905,212),(945,198),(966,186),(970,215),(969,268),(935,310),(893,357),(862,405),(830,428),(809,450),(812,480),(811,508),(770,496),(735,485),(722,455),(725,410),(717,375),(716,350),(736,328),(737,293),(765,274),(790,262),(812,275),(832,274),(840,250)]),
 'ambohidratrimo-est': dict(c=(420, 592), half=290, unit=1.25, loop=[(365,472),(390,484),(430,497),(470,511),(500,535),(518,556),(517,600),(532,632),(540,655),(520,680),(485,697),(455,710),(410,701),(365,690),(330,703),(300,716),(296,690),(309,640),(328,600),(348,567),(366,545),(375,520),(372,490)]),
}
name, src, out = sys.argv[1:4]; K = C[name]; N = 1100; Q = .02
b = open(src, 'rb').read(); l = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20+l]); D = b[28+l:]
DT = {5126:'<f4', 5125:'<u4', 5123:'<u2'}; NC = {'SCALAR':1, 'VEC3':3}
def acc(i): a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; n = NC[a['type']]; return np.frombuffer(D, DT[a['componentType']], a['count']*n, v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1, n)
L = {}; E = {}
for n in j['nodes']:
    E = n.get('extras') or E
    if 'mesh' in n: p = j['meshes'][n['mesh']]['primitives'][0]; P = acc(p['attributes']['POSITION']).astype(np.float64); L[n['name']] = (P[acc(p['indices'])[:,0]] if 'indices' in p else P).reshape(-1, 3, 3)
real = E['groundMetresPerUnit'] / 2.5  # model height -> true metres
px = lambda t: (t[..., [0, 2]] + .1) / .2 * N
def up(T): n = np.cross(T[:,1]-T[:,0], T[:,2]-T[:,0]); return n[:,1] / np.maximum(1e-18, np.linalg.norm(n, axis=1))
top = np.zeros((N, N), np.float32); T = L['Terrain']
for t in T[up(T) > .2]: cv2.fillConvexPoly(top, px(t).astype(np.int32), float(t[:,1].mean()*real))
top = cv2.GaussianBlur(top, (0, 0), 4)
road = np.zeros((N, N), np.uint8)
for t in L['Roads'][up(L['Roads']) > .5]: cv2.fillConvexPoly(road, px(t).astype(np.int32), 255)
ry, rx = np.nonzero(road); pts = []
for x, y in K['loop']:
    d = (rx-x)**2+(ry-y)**2; i = d.argmin(); pts.append((rx[i], ry[i]) if d[i] < 170 else (x, y))
pts = np.array(pts, float); U = K['unit']; cx, cy = K['c']
tck, _ = splprep([np.r_[pts[:,0], pts[0,0]], np.r_[pts[:,1], pts[0,1]]], s=len(pts)*14, per=1)
X, Y = splev(np.linspace(0, 1, 600, endpoint=False), tck); X = np.array(X); Y = np.array(Y)
# widen the bends until a 16 m road can follow them
def bend(X, Y):
    f = lambda a: (np.roll(a, -1)-np.roll(a, 1))/2
    dx, dy = f(X), f(Y); return np.abs(dx*f(dy)-dy*f(dx))/np.maximum(1e-9, (dx*dx+dy*dy)**1.5)
def even(X, Y):
    d = np.r_[0, np.cumsum(np.hypot(np.diff(np.r_[X, X[0]]), np.diff(np.r_[Y, Y[0]])))]; t = np.linspace(0, d[-1], 401)[:-1]; return np.interp(t, d, np.r_[X, X[0]]), np.interp(t, d, np.r_[Y, Y[0]])
X, Y = even(X, Y)
for _ in range(3000):
    k = bend(X, Y); bad = np.convolve(np.r_[k[-9:], k, k[:9]] > U/23, np.ones(19), 'valid')[:400] > 0
    if not bad.any(): break
    X = np.where(bad, .5*X+.25*(np.roll(X, 1)+np.roll(X, -1)), X); Y = np.where(bad, .5*Y+.25*(np.roll(Y, 1)+np.roll(Y, -1)), Y); X, Y = even(X, Y)
print(name, 'length', round(float(np.hypot(np.diff(X), np.diff(Y)).sum()*U)), 'on road %', round(float(np.mean(cv2.dilate(road, np.ones((9,9)))[Y.astype(int), X.astype(int)] > 0)*100)), 'tightest radius', round(float(U/bend(X, Y).max()), 1))
ctrl = [[round((x-cx)*U, 1), round((y-cy)*U, 1)] for x, y in zip(X[::12], Y[::12])]
H = K['half']; G = 161; g = np.linspace(-H, H, G); gx, gy = np.meshgrid(np.clip(g+cx, 0, N-1), np.clip(g+cy, 0, N-1)); grid = cv2.remap(top, gx.astype(np.float32), gy.astype(np.float32), cv2.INTER_LINEAR); lo = float(grid.min()); V = .5; grid = (grid-lo)*V
def hgt(x, y): return cv2.remap(top, np.clip(x, 0, N-1).astype(np.float32).reshape(-1, 1), np.clip(y, 0, N-1).astype(np.float32).reshape(-1, 1), cv2.INTER_LINEAR).reshape(np.shape(x))
def crop(T): c = px(T).mean(1); return T[(np.abs(c[:,0]-cx) < H) & (np.abs(c[:,1]-cy) < H)]
def flat(n, lift):
    T = L.get(n); 
    if T is None: return np.zeros((0, 3, 3))
    T = crop(T[up(T) > .7]); p = px(T); o = np.empty_like(T); o[...,0] = (p[...,0]-cx)*U; o[...,2] = (p[...,1]-cy)*U; o[...,1] = (hgt(p[...,0], p[...,1])-lo)*V+lift; return o
R, W = flat('Roads', .08), flat('Water', .12)
# buildings: each footprint enlarged around its centre (the map is compressed) and given a readable height
B = crop(L['Buildings']); u, inv = np.unique(np.round(B.reshape(-1, 3)*1e6).astype(np.int64), axis=0, return_inverse=True); inv = inv.reshape(-1, 3); m = len(u)
A = coo_matrix((np.ones(len(inv)*2), (np.r_[inv[:,0], inv[:,1]], np.r_[inv[:,1], inv[:,2]])), shape=(m, m)); nc, lab = connected_components(A, directed=False); lt = lab[inv[:,0]]
rng = np.random.default_rng(5); bh = rng.uniform(4.6, 9.5, nc); O = []; col = []
for c in range(nc):
    t = B[lt == c]; p = px(t); q = p.reshape(-1, 2); mid = (q.min(0)+q.max(0))/2; size = np.max(q.max(0)-q.min(0))*U; grow = min(2.6, max(1., 8.5/max(size, 1.))); s = mid+(p-mid)*grow
    base = (float(hgt(np.array([mid[0]]), np.array([mid[1]]))[0])-lo)*V; y0, y1 = t[...,1].min(), t[...,1].max(); o = np.empty_like(t); o[...,0] = (s[...,0]-cx)*U; o[...,2] = (s[...,1]-cy)*U; o[...,1] = np.where(t[...,1] > (y0+y1)/2, base+bh[c]*(1.5 if size > 25 else 1), base-1.2); keep = ~((np.abs(up(t)) > .5) & (t[...,1].mean(1) < (y0+y1)/2)); O.append(o[keep]); col += [c*2654435761 % 7]*int(keep.sum())
O = np.concatenate(O) if O else np.zeros((0, 3, 3)); col = np.array(col, np.uint8)
busy = cv2.dilate(road, np.ones((9, 9))); 
for n in ('Water', 'Buildings'):
    for t in L[n]: cv2.fillConvexPoly(busy, px(t).astype(np.int32), 255)
busy = cv2.dilate(busy, np.ones((5, 5))); trees = []
while len(trees) < 1300:
    x, y = rng.uniform(cx-H, cx+H), rng.uniform(cy-H, cy+H)
    if 0 <= x < N and 0 <= y < N and not busy[int(y), int(x)]: trees.append([(x-cx)*U, (y-cy)*U, rng.uniform(6, 11)])
trees = np.array(trees)
with open(out, 'wb') as f:
    f.write(b'TRR2'); f.write(struct.pack('<5I', len(O), len(R), len(W), len(trees), G)); f.write(struct.pack('<3f', -H*U, -H*U, 2*H*U))
    for a in (O, R, W): f.write(np.round(a.reshape(-1, 3)/Q).clip(-32767, 32767).astype(np.int16).tobytes())
    f.write(np.round(trees/Q).astype(np.int16).tobytes()); f.write(col.tobytes()); f.write(b'\0'*(len(col) % 2)); f.write(np.round(grid/Q).astype(np.int16).tobytes())
print('buildings', nc, len(O), 'roads', len(R), 'water', len(W), 'relief', round(float(grid.max()), 1)); print(json.dumps(ctrl))
