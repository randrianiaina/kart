// The installed app: offline play, updates, install button and shortcuts.
// The worker (sw.js) keeps the files; this side downloads the scenery with a visible progress,
// waits while a game is running, and decides when an update may take over.
const $ = (id) => document.getElementById(id);
const mo = (b) => `${Math.max(0.1, b / 1048576).toFixed(b < 10485760 ? 1 : 0).replace('.', ',')} Mo`;
const net = navigator.connection || {}, thrifty = () => !!net.saveData || /(^|-)2g$/.test(net.effectiveType || '');
const later = (ms) => new Promise((ok) => setTimeout(ok, ms));

// what: 'wait' | 'none' | 'ask' | 'load' | 'stop' | 'ready'
const S = { what: 'wait', done: 0, total: 0, busy: false, asked: false, touched: false, reg: null };
let hooks = { playing: () => false, online: () => false, toast() {} };

function draw() {
  const off = !navigator.onLine, pc = S.total ? Math.floor((S.done / S.total) * 100) : 0, rest = mo(S.total - S.done);
  $('offlineMsg').textContent = S.what === 'none' ? 'Ce navigateur ne garde pas le jeu hors ligne.'
    : S.what === 'ready' ? (off ? 'Hors ligne : tout marche, sauf le jeu en ligne.' : 'Prêt hors ligne : les huit jeux marchent sans Internet, en solo ou à plusieurs sur cet écran.')
      : off ? `Hors ligne. Téléchargement arrêté à ${pc} %, il reprendra avec la connexion.`
        : S.what === 'ask' ? `Pour jouer sans Internet, il reste ${rest} à télécharger.`
          : S.what === 'stop' ? `Téléchargement interrompu à ${pc} %. Il reste ${rest}.`
            : S.what === 'load' ? `Téléchargement pour jouer hors ligne : ${pc} %` : 'Préparation du jeu hors ligne…';
  const chip = $('offline'); chip.classList.toggle('ok', S.what === 'ready'); chip.querySelector('use').setAttribute('href', S.what === 'ready' ? '#i-check' : '#i-down'); chip.style.setProperty('--pc', S.what === 'load' || S.what === 'stop' ? `${pc}%` : '0%');
  $('offlineShort').textContent = S.what === 'none' ? 'Hors ligne indisponible' : S.what === 'ready' ? (off ? 'Vous jouez hors ligne' : 'Prêt hors ligne') : off ? `Hors ligne : ${pc} % gardés` : S.what === 'ask' ? `Télécharger (${rest})` : S.what === 'stop' ? `Interrompu à ${pc} %` : S.what === 'load' ? `Hors ligne : ${pc} %` : 'Hors ligne : préparation…';
  const load = S.what === 'load' || (S.what === 'stop' && !off), bar = $('offlineBar'); bar.hidden = !load; bar.setAttribute('aria-valuenow', pc); bar.firstElementChild.style.width = `${pc}%`;
  const b = $('offlineGo'); b.hidden = off || !(S.what === 'ask' || S.what === 'stop'); b.textContent = S.what === 'ask' ? 'Télécharger' : 'Reprendre';
  $('goOnline').classList.toggle('off', off);
}
const ask = (t, w = navigator.serviceWorker.controller) => new Promise((ok) => { if (!w) return ok(null); const c = new MessageChannel(); c.port1.onmessage = (e) => ok(e.data); w.postMessage({ t }, [c.port2]); setTimeout(() => ok(null), 4000); });

// Scenery, characters and skies: four files at a time, in the menu only so that a game keeps the
// connection and the processor for itself. What is already there is never downloaded again.
async function fill() {
  if (S.busy) return; S.busy = true;
  try {
    const st = await ask('state'); if (!st || !Array.isArray(st.files)) return;
    S.total = st.files.reduce((a, f) => a + f[1], 0); S.done = st.files.reduce((a, f) => a + (f[2] ? f[1] : 0), 0);
    const todo = st.files.filter((f) => !f[2]);
    if (!todo.length) { ready(); return; }
    if (!navigator.onLine) { S.what = 'stop'; return; }
    if (thrifty() && !S.asked) { S.what = 'ask'; return; }
    S.what = 'load'; draw(); let failed = 0;
    const run = async () => {
      while (todo.length && failed < 4) {
        while (hooks.playing()) await later(1500);
        const f = todo.shift(); if (!f) return;
        try { const r = await fetch(f[0]); if (!r.ok) throw 0; await r.arrayBuffer(); S.done += f[1]; draw(); } catch (e) { failed++; todo.push(f); await later(1200); }
      }
    };
    await Promise.all([run(), run(), run(), run()]);
    const now = await ask('state'), left = now && now.files ? now.files.filter((f) => !f[2]) : todo;
    if (!left.length) { if (S.asked) hooks.toast('Jeu téléchargé', 'Il marche maintenant sans Internet.', 3000); ready(); } else S.what = 'stop';
  } finally { S.busy = false; draw(); }
}
function ready() {
  S.what = 'ready'; S.done = S.total; navigator.serviceWorker.controller?.postMessage({ t: 'tidy' });
  // asks the browser not to throw the game away when the device runs out of room
  try { navigator.storage?.persisted?.().then((ok) => ok || navigator.storage.persist()); } catch (e) {}
}

/* ---------- updates ---------- */
// A new version is taken at once when the player has only just opened the menu; otherwise a button
// offers it, and a game under way is never interrupted.
let reloading = false;
function take() { const w = S.reg && S.reg.waiting; if (!w) return; reloading = true; $('update').disabled = true; w.postMessage({ t: 'use' }); setTimeout(() => location.reload(), 4000); }
function offer() { if (!S.reg || !S.reg.waiting || !navigator.serviceWorker.controller) return; if (!S.touched && !hooks.playing() && !hooks.online()) take(); else { $('update').hidden = false; if (!hooks.playing()) hooks.toast('Nouvelle version prête', 'Le bouton est en bas du menu.', 3000); } }
function follow(reg) {
  S.reg = reg; offer(); const see = (w) => w && w.addEventListener('statechange', () => { if (w.state === 'installed') offer(); }); see(reg.installing); reg.addEventListener('updatefound', () => see(reg.installing));
  if (reg.active && navigator.onLine) reg.update().catch(() => {}); // browsers may put this check off for a while
  let last = Date.now(); const look = () => { if (document.hidden || !navigator.onLine || Date.now() - last < 30 * 60e3) return; last = Date.now(); reg.update().catch(() => {}); };
  document.addEventListener('visibilitychange', look); setInterval(look, 5 * 60e3); // an installed app may stay open for days
}

export function startOffline(h) {
  hooks = { ...hooks, ...h };
  for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => { S.touched = true; }, { once: true, capture: true });
  $('offlineGo').addEventListener('click', () => { S.asked = true; fill(); }); $('update').addEventListener('click', take);
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') { S.what = 'none'; draw(); } else {
    draw(); const sw = navigator.serviceWorker, had = !!sw.controller;
    sw.addEventListener('controllerchange', () => { if (reloading) location.reload(); else fill(); });
    const go = () => sw.register('sw.js').then((reg) => { follow(reg); if (had) fill(); }).catch(() => { if (sw.controller) fill(); else { S.what = navigator.onLine ? 'none' : 'stop'; draw(); } });
    // the page first gets everything it needs to show the menu
    if (document.readyState === 'complete') setTimeout(go, 1200); else addEventListener('load', () => setTimeout(go, 1200));
  }
  addEventListener('online', () => { draw(); fill(); }); addEventListener('offline', draw); net.addEventListener?.('change', () => { if (S.what === 'ask') fill(); });

  /* ---------- installing ---------- */
  // The button is always there outside the installed app. Chrome, Edge and Samsung Internet give a
  // real install window; the other browsers get the steps to follow.
  const standalone = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true, box = $('appBox');
  const open = () => { $('how').innerHTML = steps().map((t) => `<li>${t}</li>`).join(''); if (!box.open) box.showModal(); };
  $('install').hidden = standalone; $('howBox').hidden = standalone;
  addEventListener('appinstalled', () => { window.installPrompt = null; $('install').hidden = true; S.asked = true; fill(); hooks.toast('Application installée', 'Tana Rush est sur votre écran d’accueil.', 3000); });
  $('install').addEventListener('click', async () => {
    const p = window.installPrompt; if (!p) { open(); return; } window.installPrompt = null;
    try { p.prompt(); await p.userChoice; } catch (e) { open(); }
  });
  $('offline').addEventListener('click', () => { if (S.what === 'ask') { S.asked = true; fill(); } open(); });
  $('appClose').addEventListener('click', () => box.close()); box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
}
function steps() {
  const u = navigator.userAgent, ios = /iP(hone|ad|od)/.test(u) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1), droid = /Android/.test(u);
  if (ios) return ['Touchez Partager, le carré avec une flèche vers le haut.', 'Choisissez « Sur l’écran d’accueil ».', 'Touchez « Ajouter ».'];
  if (droid && /Firefox/.test(u)) return ['Ouvrez le menu ⋮ de Firefox.', 'Choisissez « Ajouter à l’écran d’accueil ».'];
  if (droid) return ['Ouvrez le menu ⋮ du navigateur.', 'Choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».'];
  if (/Firefox/.test(u)) return ['Firefox sur ordinateur n’installe pas toujours les applications web : ouvrez le jeu dans Chrome ou Edge.', 'Cliquez sur l’icône d’installation, à droite de la barre d’adresse.'];
  if (/^((?!Chrome|Chromium).)*Safari/.test(u)) return ['Ouvrez le menu Fichier de Safari.', 'Choisissez « Ajouter au Dock ».'];
  return ['Cliquez sur l’icône d’installation, à droite de la barre d’adresse.', 'Sinon, ouvrez le menu du navigateur et cherchez « Installer Tana Rush ».'];
}
