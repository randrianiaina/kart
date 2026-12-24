// Input devices: two keyboard layouts, touch controls and any number of gamepads
// (Bluetooth or USB controllers appear through the browser Gamepad API once paired).
// Every device reads to the same shape: { x, y, a, b, c, start } with x/y in [-1, 1].

const DEAD = 0.18;
const KB = {
  kb1: { left: ['KeyA', 'KeyQ'], right: ['KeyD'], up: ['KeyW', 'KeyZ'], down: ['KeyS'], a: ['Space'], b: ['ShiftLeft'], c: ['KeyE'], start: ['Escape'], camL: ['KeyJ'], camR: ['KeyL'], view: ['KeyV'] },
  kb2: { left: ['ArrowLeft'], right: ['ArrowRight'], up: ['ArrowUp'], down: ['ArrowDown'], a: ['Enter', 'Numpad0'], b: ['ShiftRight', 'ControlRight'], c: ['Slash', 'Numpad1', 'Period'], view: ['KeyO'], start: ['Backspace'] },
};
export const DEVICE_LABEL = { kb1: 'Clavier (ZQSD / WASD)', kb2: 'Clavier (flèches)', touch: 'Écran tactile' };

export class Input {
  constructor() {
    this.down = new Set();
    this.tap = new Set(); // keys pressed since the last frame, so quick taps are never missed
    this.prev = {};
    this.touch = { x: 0, y: 0, a: false, b: false, c: false, start: false, active: false };
    addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      this.down.add(e.code); this.tap.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    this.padNames = {};
    addEventListener('gamepadconnected', (e) => { this.padNames[e.gamepad.index] = e.gamepad.id; this.onPads && this.onPads(); });
    addEventListener('gamepaddisconnected', (e) => { delete this.padNames[e.gamepad.index]; this.onPads && this.onPads(); });
  }

  endFrame() { this.tap.clear(); }

  pads() { return Array.from(navigator.getGamepads ? navigator.getGamepads() : []).filter(Boolean); }

  devices() {
    const list = ['kb1', 'kb2'];
    if (this.touch.active) list.push('touch');
    for (const p of this.pads()) list.push('gp' + p.index);
    return list;
  }

  label(dev) {
    if (DEVICE_LABEL[dev]) return DEVICE_LABEL[dev];
    const p = this.pads().find((q) => 'gp' + q.index === dev);
    return p ? 'Manette · ' + p.id.replace(/\(.*?\)/g, '').trim().slice(0, 28) : 'Manette';
  }

  read(dev) {
    if (!dev) return { x: 0, y: 0, a: false, b: false, c: false, start: false };
    if (dev === 'any') { // single-player online: merge every device
      const out = { x: 0, y: 0, a: false, b: false, c: false, start: false };
      for (const d of this.devices()) { const s = this.read(d); out.x += s.x; out.y += s.y; out.cx = (out.cx || 0) + (s.cx || 0); out.a ||= s.a; out.b ||= s.b; out.c ||= s.c; out.start ||= s.start; out.view ||= s.view; if (s.pad) { out.gas = Math.max(out.gas || 0, s.gas); out.lt = Math.max(out.lt || 0, s.lt); out.a0 ||= s.a0; out.b0 ||= s.b0; out.pad ||= s.gas > 0.03 || s.lt > 0.03 || s.a0 || s.b0 || Math.abs(s.x) > 0.2; } }
      out.x = Math.max(-1, Math.min(1, out.x)); out.y = Math.max(-1, Math.min(1, out.y));
      return out;
    }
    if (dev === 'touch') return { ...this.touch };
    if (KB[dev]) {
      const k = KB[dev], has = (arr) => arr.some((c) => this.down.has(c) || this.tap.has(c));
      return { x: (has(k.right) ? 1 : 0) - (has(k.left) ? 1 : 0), y: (has(k.down) ? 1 : 0) - (has(k.up) ? 1 : 0), a: has(k.a), b: has(k.b), c: has(k.c), start: has(k.start), view: !!(k.view && has(k.view)), cx: k.camL ? (has(k.camR) ? 1 : 0) - (has(k.camL) ? 1 : 0) : 0 };
    }
    const p = this.pads().find((q) => 'gp' + q.index === dev);
    if (!p) return { x: 0, y: 0, a: false, b: false, c: false, start: false };
    const btn = (i) => !!(p.buttons[i] && (p.buttons[i].pressed || p.buttons[i].value > 0.4));
    let x = p.axes[0] || 0, y = p.axes[1] || 0;
    if (Math.abs(x) < DEAD) x = 0; if (Math.abs(y) < DEAD) y = 0;
    if (btn(14)) x = -1; if (btn(15)) x = 1; if (btn(12)) y = -1; if (btn(13)) y = 1;
    // A / RT = accelerate or jump, B / LT = brake or drift, X / RB = item or action
    let cx = p.axes[2] || 0; if (Math.abs(cx) < DEAD) cx = 0;
    return { x, y, a: btn(0) || btn(7), b: btn(1) || btn(6), c: btn(2) || btn(5) || btn(3), start: btn(9), view: btn(8), cx, pad: true, gas: (p.buttons[7] && p.buttons[7].value) || 0, lt: (p.buttons[6] && p.buttons[6].value) || 0, a0: btn(0), b0: btn(1) };
  }

  // Edge detection: returns true once per press.
  pressed(dev, key) {
    const id = dev + ':' + key, now = this.read(dev)[key], was = this.prev[id];
    this.prev[id] = now;
    return now && !was;
  }

  // Which device just pressed "a" or "start"? Used to join a local game.
  joinPress() {
    for (const d of this.devices()) { if (this.pressed(d, 'a') | this.pressed(d, 'start')) return d; }
    return null;
  }

  rumble(dev, strength = 0.6, ms = 160) {
    if (dev === 'any') { for (const p of this.pads()) this.rumble('gp' + p.index, strength, ms); if (this.touch.active) this.rumble('touch', strength, ms); return; }
    if (!dev || !dev.startsWith('gp')) { if (dev === 'touch' && navigator.vibrate) navigator.vibrate(ms); return; }
    const p = this.pads().find((q) => 'gp' + q.index === dev);
    const act = p && p.vibrationActuator;
    if (act && act.playEffect) act.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => {});
  }

  // On-screen joystick and buttons for phones and tablets.
  bindTouch(root) {
    const stick = root.querySelector('.stick'), knob = stick.querySelector('i');
    let sid = null;
    const move = (e) => {
      const r = stick.getBoundingClientRect();
      let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
      const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
      this.touch.x = x; this.touch.y = y; knob.style.transform = `translate(${x * 38}px,${y * 38}px)`;
    };
    stick.addEventListener('pointerdown', (e) => { sid = e.pointerId; stick.setPointerCapture(sid); this.touch.active = true; move(e); e.preventDefault(); });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === sid) move(e); });
    const end = (e) => { if (e.pointerId !== sid) return; sid = null; this.touch.x = this.touch.y = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    root.querySelectorAll('[data-k]').forEach((b) => {
      const k = b.dataset.k;
      const on = (e) => { e.preventDefault(); this.touch.active = true; this.touch[k] = true; };
      const off = (e) => { e.preventDefault(); this.touch[k] = false; };
      b.addEventListener('pointerdown', on); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('pointerleave', off);
    });
  }
}
