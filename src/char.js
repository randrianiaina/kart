// Third-person character controller shared by the platform and adventure modes.
// Solids are axis-aligned boxes { x0, x1, y0, y1, z0, z1, vx?, vz?, vy? } (moving platforms set velocities).

export const R = 0.38, HEIGHT = 1.9;

export function newBody(x, y, z) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, face: 0, on: false, coyote: 0, jumps: 0, jumpHeld: false, walk: 0, ground: null, inv: 0, buf: 0, dash: 0, dashCd: 0, dashHeld: false };
}

// cam: yaw of the camera, so stick "up" moves away from the camera.
export function stepBody(b, input, dt, solids, groundH, opts = {}) {
  const speed = (opts.speed || 8) * (input.b ? 1.4 : 1) * (opts.rush || 1);
  let fx = -input.y, sx = input.x;
  const len = Math.hypot(fx, sx); if (len > 1) { fx /= len; sx /= len; }
  const yaw = opts.yaw || 0;
  const fwX = -Math.sin(yaw), fwZ = -Math.cos(yaw), rtX = Math.cos(yaw), rtZ = -Math.sin(yaw);
  const mx = fwX * fx + rtX * sx, mz = fwZ * fx + rtZ * sx, mag = Math.hypot(mx, mz);
  const acc = b.on ? 14 : 5;
  b.vx += (mx * speed - b.vx) * Math.min(1, acc * dt);
  b.vz += (mz * speed - b.vz) * Math.min(1, acc * dt);
  if (mag > 0.1) b.face = Math.atan2(-mz, mx);

  // a short dash forward, on the ground or in the air
  b.dashCd = Math.max(0, b.dashCd - dt); b.dash = Math.max(0, b.dash - dt);
  if (opts.dash && input.c && !b.dashHeld && b.dashCd <= 0) { b.dash = 0.2; b.dashCd = 1.1; b.dvx = Math.cos(b.face); b.dvz = -Math.sin(b.face); opts.onDash && opts.onDash(); }
  b.dashHeld = input.c;
  // jump with coyote time, a double jump, and a press remembered just before landing
  b.buf = input.a && !b.jumpHeld ? 0.13 : Math.max(0, b.buf - dt);
  b.coyote = b.on ? 0.12 : Math.max(0, b.coyote - dt);
  if (b.buf > 0) {
    if (b.on || b.coyote > 0) { b.buf = 0; b.vy = opts.jump || 11.5; b.on = false; b.coyote = 0; b.jumps = 1; opts.onJump && opts.onJump(1); }
    else if (b.jumps < 2 && opts.double !== false && !b.jumpHeld) { b.buf = 0; b.vy = (opts.jump || 11.5) * 0.85; b.jumps = 2; opts.onJump && opts.onJump(2); }
  }
  b.jumpHeld = input.a;
  if (b.vy <= 3 || b.on) b.spring = false; // a bounce keeps its full height without holding the button
  if (!input.a && b.vy > 3 && !b.spring) b.vy -= 38 * dt;
  b.vy = Math.max(-34, b.vy - 30 * dt);
  if (b.dash > 0) { const v = (opts.speed || 8) * 2.3; b.vx = b.dvx * v; b.vz = b.dvz * v; if (!b.on) b.vy = Math.max(b.vy, 0); }

  // ride moving platforms
  if (b.on && b.ground && (b.ground.vx || b.ground.vz || b.ground.vy)) { b.x += (b.ground.vx || 0) * dt; b.z += (b.ground.vz || 0) * dt; b.y += (b.ground.vy || 0) * dt; }

  b.x += b.vx * dt; b.z += b.vz * dt;
  // side collisions
  for (const s of solids) {
    if (b.y + HEIGHT <= s.y0 || b.y >= s.y1 - 0.4) continue;
    const cx = Math.max(s.x0, Math.min(b.x, s.x1)), cz = Math.max(s.z0, Math.min(b.z, s.z1));
    const dx = b.x - cx, dz = b.z - cz, d = Math.hypot(dx, dz);
    if (d >= R) continue;
    if (d > 1e-5) { b.x += (dx / d) * (R - d); b.z += (dz / d) * (R - d); }
    else { const pen = [b.x - s.x0, s.x1 - b.x, b.z - s.z0, s.z1 - b.z], m = Math.min(...pen), k = pen.indexOf(m); if (k === 0) b.x = s.x0 - R; else if (k === 1) b.x = s.x1 + R; else if (k === 2) b.z = s.z0 - R; else b.z = s.z1 + R; }
  }
  const prevY = b.y;
  b.y += b.vy * dt;
  // ceilings
  if (b.vy > 0) for (const s of solids) {
    if (b.x > s.x0 && b.x < s.x1 && b.z > s.z0 && b.z < s.z1 && prevY + HEIGHT <= s.y0 + 0.01 && b.y + HEIGHT > s.y0) { b.y = s.y0 - HEIGHT; b.vy = 0; }
  }
  // ground: terrain and box tops
  let g = groundH ? groundH(b.x, b.z) : -1e9, gs = null;
  for (const s of solids) {
    if (b.x > s.x0 - 0.15 && b.x < s.x1 + 0.15 && b.z > s.z0 - 0.15 && b.z < s.z1 + 0.15 && s.y1 <= Math.max(prevY, b.y) + 0.45 && s.y1 > g) { g = s.y1; gs = s; }
  }
  if (b.y <= g) { b.y = g; b.vy = 0; b.on = true; b.jumps = 0; b.ground = gs; }
  else if (b.on && b.y - g < 0.6 && b.vy <= 0) { b.y = g; b.vy = 0; b.ground = gs; }
  else { b.on = false; b.ground = null; }
  const spd = Math.hypot(b.vx, b.vz);
  if (b.on && spd > 0.5) b.walk += spd * dt;
  if (b.inv > 0) b.inv -= dt;
  return spd;
}

// Smooth follow camera behind the body.
export function followCam(cam, b, st, dt, dist = 8, height = 3.6) {
  const tx = b.x - Math.sin(st.yaw) * -dist, tz = b.z - Math.cos(st.yaw) * -dist;
  const k = 1 - Math.exp(-dt * 7);
  cam.position.x += (b.x + Math.sin(st.yaw) * dist - cam.position.x) * k;
  cam.position.y += (b.y + height - cam.position.y) * k;
  cam.position.z += (b.z + Math.cos(st.yaw) * dist - cam.position.z) * k;
  cam.lookAt(b.x, b.y + 1.4, b.z);
  return [tx, tz];
}
