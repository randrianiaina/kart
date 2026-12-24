// Fewer, larger meshes: what never moves against its neighbours is joined, one mesh per material.
// A phone draws a few hundred meshes comfortably, not thousands.
import * as THREE from 'three';

const MOBILE = matchMedia('(pointer:coarse)').matches;

// scenery cut into squares: those far from the camera are not drawn (the haze hides them)
const REACH = MOBILE ? 210 : 640;
export function distant(m) { m.userData.far = true; if (m.isInstancedMesh) m.computeBoundingSphere(); else m.geometry.computeBoundingSphere(); return m; }
export function cullFar(scene, cam) {
  let L = scene.userData.farList; if (!L) { L = scene.userData.farList = []; scene.traverse((o) => { if (o.userData.far) L.push(o); }); }
  const p = cam.position; for (const o of L) { const s = o.boundingSphere || o.geometry.boundingSphere, d = Math.hypot(s.center.x - p.x, s.center.y - p.y, s.center.z - p.z) - s.radius; o.visible = d < REACH; }
}

const plain = (o) => o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && o.geometry.attributes.position && !o.geometry.morphAttributes?.position;
// two materials that look the same share one mesh; those with textures or shaders of their own are kept apart
function looks(m, unify) {
  if (!unify || m.map || m.normalMap || m.emissiveMap || m.roughnessMap || m.alphaMap || m.userData.u || m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey) return m.uuid;
  return [m.type, m.color?.getHex(), m.roughness, m.metalness, m.emissive?.getHex(), m.emissiveIntensity, m.opacity, m.transparent, m.side, m.depthWrite, m.clearcoat, m.envMapIntensity, m.vertexColors, m.flatShading, m.userData.bright].join('|');
}
function join(list, root) {
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), M = new THREE.Matrix4(), N = new THREE.Matrix3(), v = new THREE.Vector3(); let nv = 0, ni = 0, col = false; for (const o of list) { const g = o.geometry, n = g.attributes.position.count; nv += n; ni += g.index ? g.index.count : n; if (g.attributes.color) col = true; }
  const p = new Float32Array(nv * 3), nn = new Float32Array(nv * 3), u = new Float32Array(nv * 2), c = col ? new Float32Array(nv * 3).fill(1) : null, idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let a = 0, b = 0;
  for (const o of list) {
    const g = o.geometry, P = g.attributes.position, Q = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color, n = P.count; M.multiplyMatrices(inv, o.matrixWorld); N.getNormalMatrix(M); const flip = M.determinant() < 0;
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M).toArray(p, (a + i) * 3); if (Q) v.fromBufferAttribute(Q, i).applyMatrix3(N).normalize().toArray(nn, (a + i) * 3); if (U) { u[(a + i) * 2] = U.getX(i); u[(a + i) * 2 + 1] = U.getY(i); } if (C) { c[(a + i) * 3] = C.getX(i); c[(a + i) * 3 + 1] = C.getY(i); c[(a + i) * 3 + 2] = C.getZ(i); } }
    const k = g.index ? g.index.count : n; for (let i = 0; i < k; i += 3) for (let j = 0; j < 3; j++) { const e = i + (flip ? 2 - j : j); idx[b + i + j] = a + (g.index ? g.index.getX(e) : e); } a += n; b += k;
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); if (c) g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); return g;
}
// joins the still meshes under root; `stop` lists nodes that move by themselves
export function mergeUnder(root, { stop = null, cell = 0, unify = true } = {}) {
  root.updateMatrixWorld(true); const sets = new Map(), v = new THREE.Vector3();
  const visit = (o) => {
    if (o !== root && ((stop && stop.has(o)) || o.userData.keep || o.userData.sky || o.userData.far || !o.visible)) return;
    if (o !== root && plain(o) && !o.children.length) { const m = o.material; let k = looks(m, unify) + '|' + (o.userData.noCast ? 1 : 0) + (o.userData.noAO ? 1 : 0) + (o.castShadow ? 1 : 0) + o.renderOrder; if (cell) { v.setFromMatrixPosition(o.matrixWorld); k += `|${Math.floor(v.x / cell)},${Math.floor(v.z / cell)}`; } if (!sets.has(k)) sets.set(k, []); sets.get(k).push(o); }
    for (const q of o.children) visit(q);
  };
  visit(root); let saved = 0;
  for (const list of sets.values()) { if (list.length < 2) continue; const f = list[0], m = new THREE.Mesh(join(list, root), f.material); Object.assign(m.userData, f.userData); m.castShadow = f.castShadow; m.receiveShadow = f.receiveShadow; m.renderOrder = f.renderOrder; for (const o of list) o.removeFromParent(); root.add(m); saved += list.length - 1; }
  return saved;
}
// a vehicle: each part that turns, steers or hides stays free, the rest is joined part by part
export function compact(G, unify = true) {
  const u = G.userData, nodes = [], moving = new Set(), snap = () => nodes.map((o) => [...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()].join());
  G.traverse((o) => nodes.push(o)); const a = snap(); if (u.spin) u.spin(1.234); if (u.steer) u.steer(0.31); if (u.ride) u.ride({ crouch: 0.9, back: 0.4, pedal: 1.3 }, 1); const b = snap(); nodes.forEach((o, i) => { if (a[i] !== b[i]) moving.add(o); }); if (u.spin) u.spin(0); if (u.steer) u.steer(0); if (u.ride) u.ride({}, 1);
  for (const o of [u.body, u.lift, u.flip, u.flame, u.steering, ...(u.hide || []), ...(u.wheels || []).map((w) => w.spin || w)]) if (o && o.isObject3D && o !== G) moving.add(o); G.traverse((o) => { if (o.isSkinnedMesh || o.isBone || o.isSprite) moving.add(o); });
  let n = 0; for (const r of [G, ...moving]) if (!r.isBone && !r.isMesh) n += mergeUnder(r, { stop: moving, unify }); return n;
}
