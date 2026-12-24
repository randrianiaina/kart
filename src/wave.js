// The flood that chases the runners of the platform race: a curling sheet of water, its foam and
// the water left behind.
import { THREE } from './gfx.js';

const W = 120, HIGH = 34, NX = 44, NY = 18;
export function makeWave() {
  const g = new THREE.Group(); g.userData.keep = true;
  const geo = new THREE.PlaneGeometry(W, HIGH, NX, NY).rotateY(Math.PI / 2), base = geo.attributes.position.array.slice(), mat = new THREE.MeshStandardMaterial({ color: 0x2c7f86, roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  const sheet = new THREE.Mesh(geo, mat); sheet.frustumCulled = false; sheet.userData.noCast = true; g.add(sheet);
  const back = new THREE.Mesh(new THREE.BoxGeometry(260, 2, W * 1.3), new THREE.MeshStandardMaterial({ color: 0x2c7f86, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.85 })); back.position.set(-132, -9, 0); back.userData.noCast = true; g.add(back);
  const n = 560, foam = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xf4fbfa, roughness: 0.8 }), n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(); foam.frustumCulled = false; foam.userData.noCast = true; g.add(foam);
  const seeds = Array.from({ length: n }, (_, i) => [((i * 0.618) % 1) * W - W / 2, (i * 0.377) % 1, 0.28 + ((i * 0.713) % 1) ** 2 * 0.95]);
  // the crest leans forward over the runners; y runs from the ground far below to the top
  const shape = (z, u, t) => { const c = 0.5 + 0.5 * Math.sin(z * 0.16 + t * 0.9), top = 13 + c * 5 + Math.sin(z * 0.43 - t * 1.7) * 1.1; return [-7 * (1 - u) ** 1.2 + 6.5 * u ** 5 + Math.sin(z * 0.6 + t * 2.4 + u * 5) * 0.45, -40 + (top + 40) * (0.5 + 0.5 * u)]; };
  let tick = 0;
  g.userData.flow = (x, t, dt) => {
    g.position.x = x; const P = geo.attributes.position; for (let i = 0; i < P.count; i++) { const z = base[i * 3 + 2], u = base[i * 3 + 1] / HIGH + 0.5, [dx, y] = shape(z, u, t); P.setXYZ(i, dx, y, z); } P.needsUpdate = true; if (tick++ % 3 === 0) geo.computeVertexNormals();
    seeds.forEach(([z, f, r], i) => { const low = i % 5 < 2, u = low ? 0.35 + ((f + t * 0.35) % 1) * 0.6 : 0.95 + f * 0.05, [dx, y] = shape(z, u, t), k = r * (low ? 0.55 : 1) * (1 + Math.sin(t * 5 + i) * 0.18); p.set(dx + (low ? 0.5 : (f - 0.5) * 2.4), y + (low ? 0 : Math.sin(t * 4 + i * 1.7) * 0.6), z); s.set(k, k * 0.72, k * 1.25); foam.setMatrixAt(i, m.compose(p, q, s)); }); foam.instanceMatrix.needsUpdate = true;
  };
  g.userData.flow(-40, 0, 0); return g;
}
