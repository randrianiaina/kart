"""Matières des bâtiments, dessinées par le code (aucune photo) : brique, enduit, tuiles, bois peint,
pavés, ouvertures (fenêtres, volets, portes, boutiques) et façades complètes. Couleur + relief + rugosité.
usage : python3 -I tools/textures_batiments.py public/assets/batiments"""
import sys, math, os, numpy as np, cv2, cairocffi as cairo
D = sys.argv[1] + '/'; os.makedirs(D, exist_ok=True); S = 1024
def fbm(S, base, octv, seed, sx=1, sy=1, gain=.55):
    r = np.random.default_rng(seed); o = np.zeros((S, S), np.float32); a = 1.; t = 0.
    for k in range(octv):
        nx, ny = base * sx * 2 ** k, base * sy * 2 ** k
        if max(nx, ny) > S: break
        g = r.random((ny, nx), np.float32); g = np.pad(g, ((0, 1), (0, 1)), 'wrap')
        cx, cy = np.arange(S) * nx / S, np.arange(S) * ny / S; i, j = cx.astype(int), cy.astype(int); f, h = cx - i, cy - j; f = f * f * (3 - 2 * f); h = h * h * (3 - 2 * h)
        q = g[j][:, i] * (1 - f)[None] + g[j][:, i + 1] * f[None]; w = g[j + 1][:, i] * (1 - f)[None] + g[j + 1][:, i + 1] * f[None]; o += a * (q * (1 - h)[:, None] + w * h[:, None]); t += a; a *= gain
    o /= t; return ((o - o.min()) / (o.max() - o.min())).astype(np.float32)
def blur(h, s): p = int(s * 3) + 2; return cv2.GaussianBlur(cv2.copyMakeBorder(h, p, p, p, p, cv2.BORDER_WRAP), (0, 0), s)[p:-p, p:-p]
def normal(h, k): gx = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) * k; gy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * k; l = np.sqrt(gx * gx + gy * gy + 1); return np.dstack([1 / l, -gy / l, gx / l]) * 127.5 + 127.5
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
mix = lambda a, b, t: a * (1 - t[..., None]) + b * t[..., None]
C = lambda *c: np.array(c, np.float32)
def save(n, rgb, h, k, rough, q=84):
    cv2.imwrite(D + n + '.webp', np.clip(rgb[..., ::-1], 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, q])
    nm = normal(h, k); nm[..., 0] = np.clip(rough, 0, 1) * 255  # rugosité rangée dans le bleu du relief (z se recalcule)
    cv2.imwrite(D + n + '_n.webp', np.clip(nm, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 86])
Y, X = np.mgrid[0:S, 0:S].astype(np.float32) / S
rnd = lambda i, j, s: np.modf(np.abs(np.sin(i * 12.9898 + j * 78.233 + s * 37.719)) * 43758.545)[0].astype(np.float32)
W1, W2 = fbm(S, 12, 4, 1), fbm(S, 12, 4, 2); fine, mid, big = fbm(S, 128, 3, 3), fbm(S, 24, 5, 4), fbm(S, 3, 5, 5)
def bricks(nx, ny, seed, X=X, Y=Y, warp=.006):
    x, y = X + (W1 - .5) * warp, Y + (W2 - .5) * warp; r = np.floor(y * ny) % ny; u = x * nx + (r % 2) * .5; c = np.floor(u) % nx
    fx, fy = u - np.floor(u), y * ny - np.floor(y * ny); asp = ny / nx; d = np.minimum(np.minimum(fx, 1 - fx) * asp, np.minimum(fy, 1 - fy)) + (fine - .5) * .06; return c, r, d, fx, fy
# ---------- brique des hautes terres : terre rouge, joints larges et poussiéreux
c, r, d, fx, fy = bricks(8, 26, 0); face = ss(.07, .17, d); t1, t2 = rnd(c, r, 1), rnd(c, r, 2)
base = mix(mix(np.broadcast_to(C(150, 62, 40), (S, S, 3)), C(186, 92, 58), t1), C(112, 48, 36), (t2 > .84) * .8); base = mix(base, C(204, 120, 80), (t2 < .1) * .65) * (.78 + .44 * mid)[..., None] * (.9 + .2 * fine)[..., None]
mort = mix(np.broadcast_to(C(172, 142, 114), (S, S, 3)), C(120, 92, 74), mid); col = mix(mort, base, face); chip = (fbm(S, 40, 3, 9) > .72) * face; col = mix(col, C(196, 122, 86), chip * .45)
col *= (1 - .3 * ss(.55, .85, fbm(S, 5, 4, 8, 2, 1)))[..., None]; h = blur(face * (.75 + .25 * t1) - chip * .25 + mid * .18 + fine * .1, .8); g_ = col.mean(2, keepdims=True); col = (g_ + (col - g_) * .8) * 1.12; save('brique', col, h, 5, .86 + .12 * mid - .06 * face)
BR, BH = col.copy(), h.copy()
# ---------- enduit à la chaux : blanc cassé (teinté dans le jeu), coulures et fissures
cr = np.abs(fbm(S, 6, 5, 21) - .5); crack = (1 - ss(.0, .008, cr)) * ss(.5, .66, big); drip = fbm(S, 3, 6, 22, 14, 1) * fbm(S, 4, 3, 23)
col = np.broadcast_to(C(236, 228, 212), (S, S, 3)) * (.84 + .2 * mid)[..., None] * (.95 + .1 * fine)[..., None]; col = mix(col, C(150, 128, 104), ss(.3, .62, drip) * .5); col = mix(col, C(96, 74, 58), crack * .75)
spall = ss(.845, .86, fbm(S, 4, 5, 24)); col = mix(col, BR, spall); h = blur(mid * .5 + fine * .22 - crack * .5 + (1 - spall) * .7 + spall * BH * .3, .9); save('enduit', col, h, 4, .9 + .08 * mid)
PL, PH = col.copy(), h.copy()
# ---------- tuiles plates en écaille
nx, ny = 11, 12; row = np.floor(Y * ny); u = X * nx + (row % 2) * .5; cc = np.floor(u) % nx; fx, fy = u - np.floor(u), Y * ny - row; edge = np.sqrt(np.maximum(0, 1 - ((fx - .5) * 2) ** 2)) * .32 + .66
def tile(cc, row, fx, fy): return rnd(cc, row % ny, 3), rnd(cc, row % ny, 4)
low = fy > edge; r2 = row + 1; u2 = X * nx + (r2 % 2) * .5; c2 = np.floor(u2) % nx; f2 = u2 - np.floor(u2)
a1, a2 = tile(cc, row, fx, fy); b1, b2 = tile(c2, r2, f2, fy); p, q = np.where(low, b1, a1), np.where(low, b2, a2); g = np.where(low, np.minimum(f2, 1 - f2), np.minimum(fx, 1 - fx)); lift = np.where(low, fy - 1, fy) * .8 + .8
col = mix(np.broadcast_to(C(150, 72, 46), (S, S, 3)), C(192, 104, 66), p); col = mix(col, C(98, 54, 42), (q > .8) * .75); col = mix(col, C(120, 116, 84), ss(.62, .82, fbm(S, 8, 5, 31)) * .5) * (.72 + .5 * mid)[..., None]
shade = np.where(low, .55 + .45 * ss(0, .22, fy - edge), 1.) * (.6 + .4 * ss(.0, .07, g)); col *= shade[..., None]; h = blur((lift + p * .25 - (1 - ss(0, .06, g)) * .3 + mid * .15).astype(np.float32), 1.); save('tuile', col, h, 6, .82 + .15 * mid)
RO = col.copy()
# ---------- bois peint, planches verticales, peinture écaillée (teinté dans le jeu)
n = 7; pc = np.floor(X * n); px = X * n - pc; gr = fbm(S, 4, 6, 41, 26, 1); gap = ss(.0, .035, np.minimum(px, 1 - px)); worn = ss(.6, .72, fbm(S, 10, 5, 42, 3, 1))
col = np.broadcast_to(C(228, 224, 214), (S, S, 3)) * (.78 + .26 * gr)[..., None] * (.92 + .16 * rnd(pc, 0, 5))[..., None]; col = mix(col, C(126, 100, 78) * 1., worn * .8) * (.35 + .65 * gap)[..., None]; h = blur(gap * .8 + gr * .35 - worn * .12, .7); save('bois', col, h, 4, .62 + .3 * worn)
# ---------- pavés de granit
c, r, d, fx, fy = bricks(9, 12, 7, warp=.02); face = ss(.05, .2, d); t1, t2 = rnd(c, r, 6), rnd(c, r, 7); col = mix(np.broadcast_to(C(118, 106, 94), (S, S, 3)), C(168, 154, 136), t1); col = mix(col, C(140, 112, 92), (t2 > .7) * .6) * (.74 + .46 * mid)[..., None] * (.9 + .2 * fine)[..., None]
col = mix(mix(np.broadcast_to(C(92, 72, 56), (S, S, 3)), C(132, 108, 84), mid), col, face); h = blur(face * (.8 + .3 * t1) + mid * .25 + fine * .08, 1.2); save('pave', col, h, 6, .78 + .16 * mid - .12 * face)
# ---------- ouvertures : 4 colonnes x 2 rangées de 512 (fenêtre, fenêtre allumée, volet, porte ; 4 boutiques)
A = 2048; sf = cairo.ImageSurface(cairo.FORMAT_RGB24, A, A // 2 * 1); hs = cairo.ImageSurface(cairo.FORMAT_RGB24, A, A // 2); g, z = cairo.Context(sf), cairo.Context(hs); R = np.random.default_rng(6)
def box(x, y, w, h, c, d=None, r=0):
    for q, k in ((g, c), (z, None if d is None else (d, d, d))):
        if k is None: continue
        q.set_source_rgb(*k); q.rectangle(x, y, w, h); q.fill()
def lin(x, y, w, h, a, b, vert=True): p = cairo.LinearGradient(x, y, x if vert else x + w, y + h if vert else y); p.add_color_stop_rgb(0, *a); p.add_color_stop_rgb(1, *b); g.set_source(p); g.rectangle(x, y, w, h); g.fill()
def window(x0, lit):
    box(x0, 0, 512, 512, (.86, .83, .76), .8); box(x0 + 34, 26, 444, 460, (.5, .47, .41), .45)
    for i in range(2):
        for j in range(3):
            x, y, w, h = x0 + 54 + i * 208, 44 + j * 146, 196, 132
            if lit: lin(x, y, w, h, (1., .8, .46), (.86, .5, .2))
            else: lin(x, y, w, h, (.33, .37, .4), (.09, .1, .12))
            z.set_source_rgb(.2, .2, .2); z.rectangle(x, y, w, h); z.fill()
    for sd in (0, 1): # rideaux
        for k in range(7):
            x = x0 + 54 + (k * 15 if not sd else 404 - 15 - k * 15); v = .75 + .25 * math.sin(k * 1.9); c = (.98 * v, .82 * v, .56 * v) if lit else (.5 * v, .47 * v, .42 * v); g.set_source_rgba(*c, .8); g.rectangle(x, 44, 15, 424); g.fill()
    if not lit: # reflet du ciel
        g.save(); g.rectangle(x0 + 54, 44, 404, 424); g.clip(); g.set_source_rgba(1, .86, .68, .2); g.move_to(x0 + 90, 0); g.line_to(x0 + 260, 0); g.line_to(x0 + 40, 512); g.line_to(x0 - 90, 512); g.fill(); g.restore()
    for i in range(2):
        for j in range(3): x, y = x0 + 54 + i * 208, 44 + j * 146; g.set_source_rgba(0, 0, 0, .5); g.rectangle(x, y, 196, 10); g.fill()
    box(x0 + 250, 26, 12, 460, (.9, .87, .8), .75)
    for j in (1, 2): box(x0 + 34, 26 + j * 146 + 2, 444, 12, (.88, .85, .78), .7)
window(0, 0); window(512, 1)
x0 = 1024; box(x0, 0, 512, 512, (.8, .8, .78), .8); box(x0 + 46, 40, 420, 432, (.42, .42, .41), .4)
for k in range(24): y = 44 + k * 18; lin(x0 + 52, y, 408, 13, (.92, .92, .9), (.62, .62, .6)); z.set_source_rgb(.85, .85, .85); z.rectangle(x0 + 52, y, 408, 6); z.fill()
box(x0 + 246, 30, 22, 452, (.84, .84, .82), .85)
x0 = 1536; box(x0, 0, 512, 512, (.78, .77, .74), .6)
for i in range(2):
    for (y, h) in ((34, 150), (206, 100), (328, 156)): x = x0 + 40 + i * 226; box(x, y, 206, h, (.45, .44, .42), .35); box(x + 12, y + 12, 182, h - 24, (.8, .79, .76), .62); box(x + 34, y + 34, 138, h - 68, (.7, .69, .66), .8)
box(x0 + 250, 0, 12, 512, (.3, .29, .28), .2); g.set_source_rgb(.86, .7, .3); g.arc(x0 + 282, 262, 11, 0, 7); g.fill(); z.set_source_rgb(1, 1, 1); z.arc(x0 + 282, 262, 11, 0, 7); z.fill()
PAL = [(.82, .24, .16), (.95, .7, .2), (.25, .5, .3), (.2, .38, .6), (.92, .88, .78), (.6, .3, .5), (.86, .48, .2)]
for i in range(4): # boutiques : étagères garnies sous une ampoule
    x0 = i * 512; y0 = 512; lin(x0, y0, 512, 512, (.3, .2, .13), (.1, .07, .05)); p = cairo.RadialGradient(x0 + 256, y0 + 70, 5, x0 + 256, y0 + 160, 330); p.add_color_stop_rgba(0, 1, .85, .5, .95); p.add_color_stop_rgba(.25, 1, .66, .3, .42); p.add_color_stop_rgba(1, 0, 0, 0, 0); z.set_source_rgb(.3, .3, .3); z.rectangle(x0, y0, 512, 512); z.fill()
    for s in range(4):
        y = y0 + 130 + s * 88; x = x0 + 14
        while x < x0 + 484:
            w, h = R.uniform(14, 40), R.uniform(26, 66); q = PAL[R.integers(7)]; k = R.uniform(.45, .9) * (1 - s * .1); kind = (i + s) % 3
            if kind == 0: g.set_source_rgb(*[v * k for v in q]); g.rectangle(x, y - h, w, h); g.fill(); g.set_source_rgba(1, 1, 1, .35); g.rectangle(x + 2, y - h * .62, w - 4, h * .22); g.fill()
            elif kind == 1: g.set_source_rgb(*[v * k for v in q]); g.arc(x + w / 2, y - w / 2, w / 2, 0, 7); g.fill()
            else: g.set_source_rgb(*[v * k for v in q]); g.rectangle(x + w * .2, y - h, w * .6, h); g.fill(); g.rectangle(x + w * .36, y - h - 9, w * .28, 10); g.fill()
            x += w + R.uniform(1, 6)
        box(x0, y, 512, 9, (.42, .28, .17), .7); g.set_source_rgba(0, 0, 0, .45); g.rectangle(x0, y + 9, 512, 14); g.fill()
    g.set_source(p); g.rectangle(x0, y0, 512, 512); g.fill()
arr = lambda s: np.frombuffer(s.get_data(), np.uint8).reshape(A // 2, A, 4)[..., :3].astype(np.float32)
o, hh = arr(sf)[..., ::-1].copy(), arr(hs)[..., 0] / 255; nz = np.tile(cv2.resize(mid, (1024, 1024)), (1, 2)); fz = np.tile(cv2.resize(fine, (1024, 1024)), (1, 2)); o *= (.86 + .2 * nz + .08 * fz)[..., None]
glass = np.zeros((A // 2, A), np.float32); glass[44:470, 54:458] = 1; ro = .78 - .1 * nz; ro = np.where((glass > 0) & (hh < .3), .1, ro)
save('ouvertures', o, cv2.GaussianBlur(hh, (0, 0), 1.1), 7, ro)
OP = o
# ---------- façades complètes (maisons des autres jeux) : 3 niveaux, brique ou enduit
def facade(name, src, hs, seed):
    r = np.random.default_rng(seed); wall = np.tile(cv2.resize(src, (512, 512), interpolation=cv2.INTER_AREA), (2, 2, 1)); hw = np.tile(cv2.resize(hs, (512, 512), interpolation=cv2.INTER_AREA), (2, 2)); rg = np.full((S, S), .88, np.float32)
    tint = [C(.45, .62, .42), C(.42, .56, .72), C(.72, .42, .3), C(.38, .6, .56)][seed % 4]
    ys = np.linspace(0, 1, S)[:, None]; wall = wall * (1 - .35 * ss(.8, 1., np.broadcast_to(ys, (S, S))))[..., None]
    for y in (330, 660): wall[y:y + 16] = C(226, 214, 192) * (.8 + .3 * mid[y:y + 16, :, None]); wall[y + 16:y + 30] *= .55; hw[y:y + 16] += .9
    def put(cell, x, y, w, h, t=None, top=0):
        q = cv2.resize(OP[cell[1] * 512:cell[1] * 512 + 512, cell[0] * 512:cell[0] * 512 + 512], (w, h), interpolation=cv2.INTER_AREA); wall[y + h:y + h + 22, x - 6:x + w + 10] *= .62; wall[y:y + h, x + w:x + w + 9] *= .6; wall[y:y + h, x:x + w] = q * (1 if t is None else t); hw[y:y + h, x:x + w] = .9 + .4 * (t is not None)
    for j in range(3):
        for i in range(3):
            x, y = 96 + i * 312, 74 + j * 330
            if j == 2 and i == 1: put((3, 0), x - 6, y - 16, 150, 300, tint)
            else:
                put((1 if r.random() < .3 else 0, 0), x, y, 140, 176); wall[y + 176:y + 190, x - 14:x + 154] = C(216, 204, 184); hw[y + 176:y + 190, x - 14:x + 154] += 1.1
                for sx in (x - 74, x + 144): put((2, 0), sx, y - 2, 70, 180, tint)
    save(name, wall, blur(hw, 1.), 4, rg, 82)
facade('facade_brique', BR, BH, 0); facade('facade_enduit', PL, PH, 1)
