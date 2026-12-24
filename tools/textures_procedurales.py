"""Textures dessinées par le code (aucune photo) : pelouse, latérite, pavés, écorce, feuillages.
usage : python3 -I tools/textures_procedurales.py public/assets/nature"""
import sys, math, numpy as np, cv2, cairocffi as cairo
D = sys.argv[1] + '/'; R = np.random.default_rng(11)
def noise(S, base, octv, seed):
    r = np.random.default_rng(seed); o = np.zeros((S, S), np.float32); amp = 1; tot = 0
    for k in range(octv):
        n = base * 2 ** k; g = r.random((n, n)).astype(np.float32); g = np.pad(g, ((0, 1), (0, 1)), 'wrap'); c = np.arange(S) * n / S; i = c.astype(int); f = c - i; f = f * f * (3 - 2 * f)
        a = g[i][:, i] * (1 - f)[None] + g[i][:, i + 1] * f[None]; b = g[i + 1][:, i] * (1 - f)[None] + g[i + 1][:, i + 1] * f[None]; o += amp * (a * (1 - f)[:, None] + b * f[:, None]); tot += amp; amp *= .55
    o /= tot; return (o - o.min()) / (o.max() - o.min())
def ramp(v, cols): x = np.linspace(0, 1, len(cols)); return np.stack([np.interp(v, x, [c[2 - k] for c in cols]) for k in range(3)], -1).astype(np.uint8)
def normal(h, k): gx = (np.roll(h, 1, 1) - np.roll(h, -1, 1)) * k; gy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * k; l = np.sqrt(gx * gx + gy * gy + 1); return np.stack([1 / l, gy / l, gx / l], -1) * 127.5 + 127.5
save = lambda n, im, q=82: cv2.imwrite(D + n + '.webp', np.clip(im, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, q])
S = 1024
# pelouse : des milliers de brins, raccordés sur les bords
sf = cairo.ImageSurface(cairo.FORMAT_RGB24, S, S); c = cairo.Context(sf); c.set_source_rgb(.2, .27, .11); c.paint(); c.set_line_cap(cairo.LINE_CAP_ROUND); patch = noise(S, 4, 4, 3); hh = np.zeros((S, S), np.float32)
for i in range(52000):
    x, y = R.random(2) * S; p = patch[int(y), int(x)]; t = i / 52000; l = R.uniform(7, 19); a = R.uniform(0, 6.28); d = R.random()
    c.set_source_rgb(*(np.array([.26, .36, .13]) * (1 - p) + np.array([.42, .47, .2]) * p) * (.55 + .6 * t) * (.8 + .4 * d)); c.set_line_width(R.uniform(1, 2.2))
    for ox in ((0, S) if x < 20 else (0, -S) if x > S - 20 else (0,)):
        for oy in ((0, S) if y < 20 else (0, -S) if y > S - 20 else (0,)): c.move_to(x + ox, y + oy); c.rel_curve_to(math.cos(a) * l * .4, math.sin(a) * l * .4, math.cos(a + .3) * l * .7, math.sin(a + .3) * l * .7, math.cos(a + .5) * l, math.sin(a + .5) * l); c.stroke()
g = np.frombuffer(sf.get_data(), np.uint8).reshape(S, S, 4)[..., :3].copy(); save('grass', g, 74); save('grass_n', normal(cv2.GaussianBlur(cv2.cvtColor(g, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255, (0, 0), 1.2, borderType=cv2.BORDER_WRAP if False else cv2.BORDER_REFLECT), 5), 78)
# latérite : terre rouge et cailloux
a, b, f = noise(S, 4, 7, 21), noise(S, 24, 4, 22), noise(S, 160, 2, 23); h = a * .5 + b * .3 + f * .2; im = ramp(h, [(104, 48, 28), (146, 74, 44), (170, 98, 62), (190, 128, 88)]).astype(np.float32); peb = (f > .8) * 1.; im += peb[..., None] * 26; save('laterite', im); save('laterite_n', normal(h + peb * .12, 9))
# pavés : pierres irrégulières en rangs décalés
N = 12; y, x = np.mgrid[0:S, 0:S].astype(np.float32); w = noise(S, 10, 3, 31) * 22 - 11; yy = (y + w) / S * N; row = np.floor(yy); xx = (x + np.roll(w, 90, 1)) / S * N * .75 + (row % 2) * .5; col = np.floor(xx); fx, fy = xx - col, yy - row
e = np.minimum(np.minimum(fx, 1 - fx) * 1.33, np.minimum(fy, 1 - fy)); st = np.clip(e / .16, 0, 1); st = st * st * (3 - 2 * st); tone = np.modf(np.abs(np.sin((row % N) * 12.9 + (col % 9) * 78.2)) * 437.5)[0]; det = noise(S, 32, 4, 32)
im = ramp(np.clip(tone * .6 + det * .4, 0, 1), [(118, 110, 98), (158, 148, 132), (192, 182, 164)]).astype(np.float32) * (.42 + .58 * st)[..., None]; save('paving', im)
# écorce : crevasses verticales
y, x = np.mgrid[0:512, 0:512]; n = noise(512, 6, 5, 41); v = np.abs(np.sin((x / 512 * 11 + n * 2.2) * math.pi)) * .7 + noise(512, 20, 4, 42) * .3; save('bark', ramp(v, [(44, 32, 24), (92, 72, 56), (138, 116, 94)]))
# rameaux : deux dessins côte à côte, base au bas de l'image
def branch(name, violet):
    W, Hh = 1024, 512; sf = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, Hh); c = cairo.Context(sf); c.set_line_cap(cairo.LINE_CAP_ROUND)
    for half in (0, 1):
        cx = 256 + 512 * half; leaves = []
        for s in range(9 if violet else 8):
            t = s / 8; sd = -1 if s % 2 else 1; a = -math.pi / 2 + sd * (1.15 - .75 * t) + R.uniform(-.1, .1); x0, y0 = cx + math.sin(t * 3 + half) * 14, 500 - t * 330; l = 215 * (1 - .35 * t); x1, y1 = x0 + math.cos(a) * l, y0 + math.sin(a) * l
            c.set_source_rgb(.27, .19, .12); c.set_line_width(5 - 3 * t); c.move_to(cx, 510); c.curve_to(cx, 420, x0, y0 + 40, x0, y0); c.stroke(); c.set_line_width(3); c.move_to(x0, y0); c.line_to(x1, y1); c.stroke()
            for q in range(15): z = (q + 2) / 16; leaves.append((x0 + (x1 - x0) * z, y0 + (y1 - y0) * z, a + (1 if q % 2 else -1) * R.uniform(.5, 1.1)))
        R.shuffle(leaves)
        for x, y, a in leaves:
            L, w = (R.uniform(26, 40), R.uniform(11, 16)) if violet else (R.uniform(34, 54), R.uniform(12, 18)); d = R.uniform(.7, 1.15); c.save(); c.translate(min(max(x, cx - 214), cx + 214), max(y, 46)); c.rotate(a)
            col = np.array([.56, .44, .82]) * d if violet else np.array([.3 + R.uniform(-.04, .08), .44, .16]) * d
            c.set_source_rgb(*np.clip(col, 0, 1)); c.move_to(0, 0); c.curve_to(L * .3, -w, L * .8, -w * .7, L, 0); c.curve_to(L * .8, w * .7, L * .3, w, 0, 0); c.fill(); c.set_source_rgba(1, 1, 1, .16); c.set_line_width(1.4); c.move_to(2, 0); c.line_to(L * .9, 0); c.stroke(); c.restore()
    p = np.frombuffer(sf.get_data(), np.uint8).reshape(Hh, W, 4).astype(np.float32); al = p[..., 3:]; rgb = np.where(al > 0, p[..., :3] * 255 / np.maximum(al, 1), 0); m = (al[..., 0] > 8).astype(np.uint8)
    rgb = cv2.inpaint(np.clip(rgb, 0, 255).astype(np.uint8), (1 - m) * cv2.dilate(m, np.ones((9, 9), np.uint8)), 3, cv2.INPAINT_TELEA); base = rgb[m > 0].mean(0); rgb = np.where((cv2.dilate(m, np.ones((9, 9), np.uint8)) > 0)[..., None], rgb, base)
    save(name, np.dstack([rgb, al[..., 0]]), 84)
branch('branch', False); branch('jacaranda', True)
