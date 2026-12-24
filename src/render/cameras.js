// Camera views and player settings. Each game mode keeps computing its own follow camera (the
// "rig"); the camera that is actually drawn is derived from it, so every mode gets every view.
export const VIEWS = {
  chase: { name: 'Poursuite', k: 1 },
  close: { name: 'Proche', k: 0.65 },
  far: { name: 'Large', k: 1.7 },
  cockpit: { name: 'Pilote' },
  top: { name: 'Dessus' },
};
export const SLIDERS = [
  { key: 'dist', label: 'Distance', min: 0.6, max: 1.8, step: 0.05 },
  { key: 'height', label: 'Hauteur', min: 0.5, max: 2, step: 0.05 },
  { key: 'fov', label: 'Champ de vision', min: -12, max: 24, step: 1 },
];
const DEFAULTS = { view: 'chase', dist: 1, height: 1, fov: 0 };

export const cam = { ...DEFAULTS };
try {
  const saved = JSON.parse(localStorage.getItem('tr-cam') || '{}');
  if (VIEWS[saved.view]) cam.view = saved.view;
  for (const s of SLIDERS) if (Number.isFinite(saved[s.key])) cam[s.key] = Math.min(s.max, Math.max(s.min, saved[s.key]));
} catch (e) {}
export const saveCam = () => { try { localStorage.setItem('tr-cam', JSON.stringify(cam)); } catch (e) {} };
export const resetCam = () => { Object.assign(cam, DEFAULTS); saveCam(); };
export const nextView = (v) => { const k = Object.keys(VIEWS); return k[(k.indexOf(v) + 1) % k.length]; };

// Position `out` from the mode's rig camera, the player and the chosen view.
export function applyCamera(out, rig, p, view, mode) {
  const kart = p.k, s = kart || p.b;
  if (!s) { out.position.copy(rig.position); out.quaternion.copy(rig.quaternion); if (out.fov !== rig.fov) { out.fov = rig.fov; out.updateProjectionMatrix(); } return; }
  const y = s.y || 0;
  let fx = 1, fz = 0;
  if (kart) { const yaw = kart.yaw - (kart.look || 0); fx = Math.cos(yaw); fz = -Math.sin(yaw); } else if (p.camYaw != null) { fx = -Math.sin(p.camYaw); fz = -Math.cos(p.camYaw); }
  let fov = rig.fov + cam.fov;
  if (view === 'cockpit') {
    const e = (kart && p.mesh.userData.eye) || [0.45, 1.65, 0], side = e[2] || 0; // e: forward, up, sideways
    out.position.set(s.x + fx * e[0] - fz * side, y + e[1], s.z + fz * e[0] + fx * side);
    out.lookAt(out.position.x + fx * 12, y + e[1] - 0.6 + (kart ? (kart.pitch || 0) * 12 : 0), out.position.z + fz * 12);
    fov += 8;
  } else if (view === 'top') {
    out.position.set(s.x - fx * 14 * cam.dist, y + 38 * cam.height, s.z - fz * 14 * cam.dist);
    out.lookAt(s.x + fx * 6, y, s.z + fz * 6);
  } else {
    const k = (VIEWS[view] || VIEWS.chase).k, ty = y + 1.2;
    out.position.set(s.x + (rig.position.x - s.x) * k * cam.dist, ty + (rig.position.y - ty) * k * cam.height, s.z + (rig.position.z - s.z) * k * cam.dist);
    if (mode.groundAt) out.position.y = Math.max(out.position.y, mode.groundAt(out.position.x, out.position.z) + 0.8);
    out.lookAt(s.x + fx * 5, ty, s.z + fz * 5);
  }
  fov = Math.min(105, Math.max(40, fov));
  if (Math.abs(out.fov - fov) > 0.05) { out.fov = fov; out.updateProjectionMatrix(); }
}
