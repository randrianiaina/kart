// Small synthesized sound kit (no audio files): engine hum, start lights, pickups, hits.
let ctx = null, master = null, engine = null;

function ac() {
  if (!ctx) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
    ctx = new A(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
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
  // engine follows the speed of the first kart on this screen
  engine(speed) {
    const c = ac(); if (!c) return;
    if (!engine) {
      const o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain();
      o.type = 'sawtooth'; o2.type = 'square'; f.type = 'lowpass'; f.frequency.value = 700; g.gain.value = 0;
      o.connect(f); o2.connect(f); f.connect(g); g.connect(master); o.start(); o2.start();
      engine = { o, o2, g };
    }
    const t = c.currentTime, s = Math.max(0, Math.min(1, Math.abs(speed) / 45));
    engine.o.frequency.setTargetAtTime(55 + s * 140, t, 0.08); engine.o2.frequency.setTargetAtTime(27 + s * 70, t, 0.08);
    engine.g.gain.setTargetAtTime(speed == null ? 0 : 0.035 + s * 0.05, t, 0.15);
  },
  silence() { if (engine && ctx) engine.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1); },
};
