// Real districts cut from 3D-printable city maps (terraprinter.com, OpenStreetMap data).
// Files in assets/real/: buildings, streets and water as triangles, tree points, and for hilly
// districts a terrain height grid. Positions are int16 in steps of 2 cm.
const Q = 0.02;
const cache = {};

export function loadReal(name) {
  if (!cache[name]) {
    cache[name] = { promise: fetch(new URL(`../assets/real/${name}.bin`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then((buf) => (cache[name].data = parse(buf))) };
    cache[name].promise.catch(() => { delete cache[name]; });
  }
  return cache[name].promise;
}
export const realData = (name) => (cache[name] && cache[name].data) || null;

function parse(buf) {
  const v2 = new TextDecoder().decode(new Uint8Array(buf, 0, 4)) === 'TRR2';
  let off = v2 ? 4 : 0;
  const head = new Uint32Array(buf.slice(off, off + (v2 ? 20 : 16))); off += v2 ? 20 : 16;
  const [nb, nr, nw, nt] = head, G = v2 ? head[4] : 0;
  let gx0 = 0, gz0 = 0, gsize = 0;
  if (v2) { [gx0, gz0, gsize] = new Float32Array(buf.slice(off, off + 12)); off += 12; }
  const take = (n) => { const a = new Int16Array(buf.slice(off, off + n * 2)); off += n * 2; const f = new Float32Array(n); for (let i = 0; i < n; i++) f[i] = a[i] * Q; return f; };
  const B = take(nb * 9), R = take(nr * 9), W = take(nw * 9), T = take(nt * 3);
  const C = new Uint8Array(buf.slice(off, off + nb)); off += nb + (nb % 2);
  const grid = G ? take(G * G) : null;
  return { nb, nr, nw, nt, B, R, W, T, C, G, gx0, gz0, gsize, grid };
}

// Bilinear terrain height (0 for flat districts).
export function heightAt(d, x, z) {
  if (!d || !d.grid) return 0;
  const G = d.G, cell = d.gsize / (G - 1);
  const fx = Math.max(0, Math.min(G - 1.001, (x - d.gx0) / cell)), fz = Math.max(0, Math.min(G - 1.001, (z - d.gz0) / cell));
  const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, g = d.grid;
  return (g[j * G + i] * (1 - tx) + g[j * G + i + 1] * tx) * (1 - tz) + (g[(j + 1) * G + i] * (1 - tx) + g[(j + 1) * G + i + 1] * tx) * tz;
}
