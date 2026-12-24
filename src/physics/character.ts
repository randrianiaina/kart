// Contrôleur de personnage sur Rapier : course, saut avec tolérance, marches et pentes.
// Mêmes réglages de sauts que les modes existants ; il servira aussi au parkour et à l'aventure.
import type { World, RigidBody, Collider, KinematicCharacterController } from '@dimforge/rapier3d-compat';
import type { Rapier } from './world';

export interface Move { x: number; y: number; jump: boolean; run: boolean; yaw: number }
export const HALF = 0.5, RADIUS = 0.36, FEET = HALF + RADIUS;
const WALK = 4.6, RUN = 9.2, JUMP = 9.4, GRAVITY = 26;

export class Character {
  x = 0; y = 0; z = 0; face = 0; speed = 0; on = false;
  private vx = 0; private vy = 0; private vz = 0; private coyote = 0; private buffer = 0; private held = false;
  private body: RigidBody; private col: Collider; private ctl: KinematicCharacterController;
  onJump: () => void = () => {};
  onLand: (v: number) => void = () => {};
  constructor(private R: Rapier, world: World) {
    this.body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased());
    this.col = world.createCollider(R.ColliderDesc.capsule(HALF, RADIUS), this.body);
    const c = (this.ctl = world.createCharacterController(0.03));
    c.setUp({ x: 0, y: 1, z: 0 }); c.enableAutostep(0.45, 0.2, true); c.enableSnapToGround(0.4); c.setMaxSlopeClimbAngle((50 * Math.PI) / 180); c.setMinSlopeSlideAngle((55 * Math.PI) / 180); c.setSlideEnabled(true);
  }
  teleport(x: number, y: number, z: number, face = this.face) { Object.assign(this, { x, y, z, face }); this.vx = this.vy = this.vz = 0; this.body.setTranslation({ x, y: y + FEET, z }, true); this.body.setNextKinematicTranslation({ x, y: y + FEET, z }); }
  step(m: Move, dt: number) {
    const l = Math.max(1, Math.hypot(m.x, m.y)), sp = m.run ? RUN : WALK, fx = -m.y / l, sx = m.x / l;
    const wx = (-Math.sin(m.yaw) * fx + Math.cos(m.yaw) * sx) * sp, wz = (-Math.cos(m.yaw) * fx - Math.sin(m.yaw) * sx) * sp;
    const k = 1 - Math.exp(-dt * (this.on ? 13 : 4.5));
    this.vx += (wx - this.vx) * k; this.vz += (wz - this.vz) * k;
    if (Math.hypot(wx, wz) > 0.4) { const d = Math.atan2(-wz, wx) - this.face; this.face += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt * 14)); }
    // saut : accepté juste après avoir quitté un bord, ou pressé juste avant de toucher le sol
    this.coyote = this.on ? 0.12 : this.coyote - dt; this.buffer = m.jump && !this.held ? 0.12 : this.buffer - dt;
    if (this.buffer > 0 && this.coyote > 0) { this.vy = JUMP; this.on = false; this.buffer = this.coyote = 0; this.onJump(); }
    this.held = m.jump;
    this.vy = Math.max(-40, this.vy - GRAVITY * (this.vy > 0 && !m.jump ? 1.9 : 1) * dt);
    const want = { x: this.vx * dt, y: this.vy * dt, z: this.vz * dt };
    if (this.vy > 0) this.ctl.disableSnapToGround(); else this.ctl.enableSnapToGround(0.4);
    this.ctl.computeColliderMovement(this.col, want, this.R.QueryFilterFlags.EXCLUDE_SENSORS);
    const got = this.ctl.computedMovement(), was = this.on, fall = this.vy; this.on = this.ctl.computedGrounded();
    if (this.on && this.vy < 0) { if (!was) this.onLand(-fall); this.vy = -1; }
    if (this.vy > 0 && got.y < want.y * 0.3) this.vy = 0; // plafond
    if (Math.hypot(want.x, want.z) > 1e-4) { const r = Math.hypot(got.x, got.z) / Math.hypot(want.x, want.z); if (r < 0.5) { this.vx *= 0.8; this.vz *= 0.8; } }
    this.x += got.x; this.y += got.y; this.z += got.z; this.speed = Math.hypot(got.x, got.z) / dt;
    this.body.setNextKinematicTranslation({ x: this.x, y: this.y + FEET, z: this.z });
  }
}
