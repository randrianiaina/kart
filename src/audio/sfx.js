// Small synthesized sound kit (no audio files): engine hum, start lights, pickups, hits.
let ctx = null, master = null, engine = null, volume = 0.7;
export const setVolume = (v) => { volume = v; if (master) master.gain.value = v * 0.72; };
// sans clic, touche ni toucher, certains navigateurs gardent le son coupé, même si une manette est utilisée
export const soundBlocked = () => !!ctx && ctx.state === 'suspended';

function ac() {
  if (!ctx) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
    ctx = new A(); master = ctx.createGain(); master.gain.value = volume * 0.72; master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
// browsers only allow sound after a gesture
['pointerdown', 'keydown', 'gamepadconnected'].forEach((e) => addEventListener(e, () => ac(), { once: false, passive: true }));

function tone(freq, dur = 0.12, type = 'square', vol = 0.12, slide = 0) {
  const c = ac(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain(), t = c.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur = 0.25, vol = 0.15, freq = 900) {
  const c = ac(); if (!c) return;
  const b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master); s.start();
}

export const sfx = {
  move: () => tone(520, 0.05, 'sine', 0.05),
  ok: () => tone(720, 0.09, 'triangle', 0.09, 160),
  back: () => tone(420, 0.09, 'triangle', 0.08, -140),
  step: (p = 0.4) => noise(0.05, 0.05 + p * 0.05, 300),
  horn: () => { tone(392, 0.32, 'sawtooth', 0.07); tone(494, 0.32, 'sawtooth', 0.06); },
  light: () => tone(440, 0.28, 'sine', 0.18),
  go: () => tone(880, 0.6, 'sine', 0.2),
  pick: () => { tone(660, 0.08, 'triangle', 0.12); setTimeout(() => tone(990, 0.14, 'triangle', 0.12), 70); },
  boost: () => { tone(220, 0.5, 'sawtooth', 0.08, 500); noise(0.4, 0.08, 1800); },
  hit: () => { noise(0.35, 0.25, 500); tone(160, 0.3, 'square', 0.08, -90); },
  jump: () => tone(380, 0.14, 'triangle', 0.08, 240),
  gem: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.16, 'triangle', 0.1), i * 70)),
  stomp: () => { tone(200, 0.12, 'square', 0.1, -120); noise(0.12, 0.12, 700); },
  kick: (p = 0.6) => { noise(0.09, 0.12 + p * 0.14, 420); tone(150, 0.09, 'sine', 0.2 * p + 0.06, -70); },
  post: () => tone(520, 0.4, 'triangle', 0.16, -60),
  whistle: (n = 1) => { for (let i = 0; i < n; i++) setTimeout(() => { tone(2350, i === n - 1 && n > 1 ? 0.7 : 0.28, 'square', 0.035); tone(2420, i === n - 1 && n > 1 ? 0.7 : 0.28, 'square', 0.03); }, i * 420); },
  crowd: (p = 1) => { noise(1.6 * p + 0.4, 0.2 * p, 900); noise(1.1 * p + 0.3, 0.14 * p, 1700); },
  swing: () => noise(0.09, 0.05, 1500),
  punch: (p = 0.4) => { noise(0.1 + p * 0.1, 0.2 + p * 0.15, 330); tone(120, 0.12, 'sine', 0.22, -60); },
  block: () => { noise(0.06, 0.12, 1200); tone(260, 0.07, 'triangle', 0.1, -60); },
  finish: () => [523, 659, 784, 1046, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.2, 'triangle', 0.12), i * 120)),
  // engine note, wind, tyre squeal and loose ground, all following the player's car
  drive({ rpm = 0, gas = 0, speed = 0, skid = 0, off = 0, size = 1 }) {
    const c = ac(); if (!c) return;
    if (!engine) {
      const G = (v) => { const g = c.createGain(); g.gain.value = v; return g; }, B = (type, f, q) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
      const out = G(0), low = B('lowpass', 600, 1.2), sh = c.createWaveShaper(), cv = new Float32Array(257); for (let i = 0; i < 257; i++) { const x = i / 128 - 1; cv[i] = Math.tanh(x * 2.6); } sh.curve = cv;
      const osc = [['sawtooth', 1, 0.5], ['sawtooth', 0.5, 0.55], ['square', 0.25, 0.35], ['sawtooth', 1.503, 0.22]].map(([type, m, v]) => { const o = c.createOscillator(), g = G(v); o.type = type; o.connect(g); g.connect(sh); o.start(); return [o, m]; });
      const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource(); src.buffer = n; src.loop = true; src.start();
      const ch = (f) => { const g = G(0); src.connect(f); f.connect(g); g.connect(master); return g; };
      sh.connect(low); low.connect(out); out.connect(master); engine = { out, low, osc, wind: ch(B('bandpass', 900, 0.5)), tyre: ch(B('bandpass', 1050, 9)), dirt: ch(B('lowpass', 260, 0.7)) };
    }
    const t = c.currentTime, to = (p, v, k = 0.06) => p.setTargetAtTime(v, t, k), f = (62 + rpm * 190) / size * (1 + Math.sin(t * 37) * 0.006), v = Math.min(1, Math.abs(speed) / 50);
    for (const [o, m] of engine.osc) to(o.frequency, f * m, 0.045);
    to(engine.low.frequency, 260 + rpm * 900 + gas * 1500, 0.07); to(engine.out.gain, 0.028 + rpm * 0.028 + gas * 0.035);
    to(engine.wind.gain, v * v * 0.1); to(engine.tyre.gain, off ? 0 : Math.min(1, skid) * 0.32, 0.05); to(engine.dirt.gain, off ? Math.min(1, v * 2.5) * 0.4 : 0, 0.08);
  },
  silence() { if (engine && ctx) for (const g of [engine.out, engine.wind, engine.tyre, engine.dirt]) g.gain.setTargetAtTime(0, ctx.currentTime, 0.1); },
};
