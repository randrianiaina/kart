// Photos of a person (face on the character and the kart driver) or of a car (stickers and paint on the kart).
// Photos are shrunk to a few kilobytes. In local play they never leave the device;
// in online play they are sent only to the players of the room, over the direct connection.

const MAX_BYTES = 60000;
let stream = null;
const stopCam = () => { if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; } };

function loadImage(src) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; }); }

// face: oval crop 200x244 and the skin tone of the cheeks; car: 4:3 crop 256x192 and its main colour
async function process(src, kind) {
  const im = await loadImage(src);
  const c = document.createElement('canvas'), g = c.getContext('2d');
  if (kind === 'face') {
    c.width = 200; c.height = 244; const ar = 200 / 244, sw = Math.min(im.width, im.height * ar) * 0.82, sh = sw / ar;
    g.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2 - sh * 0.04, sw, sh, 0, 0, 200, 244);
    const px = g.getImageData(40, 150, 120, 40).data; let r = 0, gg = 0, b = 0, n = 0;
    for (let i = 0; i < px.length; i += 4) { r += px[i]; gg += px[i + 1]; b += px[i + 2]; n++; }
    return { data: c.toDataURL('image/jpeg', 0.82), tone: (Math.round(r / n) << 16) | (Math.round(gg / n) << 8) | Math.round(b / n) };
  }
  c.width = 256; c.height = 192; const ar = 4 / 3; let sw = im.width, sh = sw / ar; if (sh > im.height) { sh = im.height; sw = sh * ar; }
  g.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, 0, 0, 256, 192);
  // main paint colour: average of the most saturated pixels in the middle of the picture
  const px = g.getImageData(48, 48, 160, 96).data, picks = [];
  for (let i = 0; i < px.length; i += 16) { const r = px[i], gg = px[i + 1], b = px[i + 2], mx = Math.max(r, gg, b), mn = Math.min(r, gg, b); picks.push([mx ? (mx - mn) / mx : 0, r, gg, b]); }
  picks.sort((a, b) => b[0] - a[0]); const top = picks.slice(0, Math.max(10, picks.length / 6));
  const avg = [1, 2, 3].map((k) => Math.round(top.reduce((s, p) => s + p[k], 0) / top.length));
  return { data: c.toDataURL('image/jpeg', 0.8), tone: (avg[0] << 16) | (avg[1] << 8) | avg[2] };
}

// Opens the photo dialog. Resolves with { data, tone } or null (removed) or undefined (cancelled).
export function askPhoto(kind, current) {
  const dlg = document.getElementById('photo'), vid = dlg.querySelector('video'), msg = dlg.querySelector('.pmsg');
  dlg.dataset.kind = kind;
  dlg.querySelector('h2').textContent = kind === 'face' ? 'Votre visage dans le jeu' : 'Votre voiture dans le jeu';
  dlg.querySelector('.plead').textContent = kind === 'face'
    ? 'Photo de face, visage dans l’ovale. Il apparaît sur la tête de votre personnage et sur le pilote du kart. Ne photographiez une autre personne qu’avec son accord.'
    : 'Photographiez une voiture de côté, dans le cadre. Elle devient la décoration et la couleur de votre kart.';
  dlg.querySelector('[data-act="del"]').hidden = !current;
  dlg.classList.add('on');
  msg.textContent = 'Ouverture de la caméra…';
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    navigator.mediaDevices.getUserMedia({ video: { facingMode: kind === 'face' ? 'user' : 'environment', width: { ideal: 960 }, height: { ideal: 720 } }, audio: false })
      .then((s) => { stream = s; vid.srcObject = s; vid.play(); msg.textContent = ''; vid.classList.toggle('mirror', kind === 'face'); })
      .catch(() => { msg.textContent = 'Caméra indisponible : choisissez une image.'; });
  } else msg.textContent = 'Caméra indisponible : choisissez une image.';
  return new Promise((resolve) => {
    const file = dlg.querySelector('input[type=file]');
    file.setAttribute('capture', kind === 'face' ? 'user' : 'environment');
    const done = async (src) => {
      cleanup();
      if (src === null || src === undefined) { resolve(src); return; }
      try { const out = await process(src, kind); resolve(out.data.length < MAX_BYTES ? out : undefined); } catch (e) { resolve(undefined); }
    };
    const onClick = (e) => {
      const act = e.target.closest('[data-act]'); if (!act) return;
      if (act.dataset.act === 'shot') {
        if (!stream || !vid.videoWidth) { msg.textContent = 'Caméra indisponible : choisissez une image.'; return; }
        const c = document.createElement('canvas'); c.width = vid.videoWidth; c.height = vid.videoHeight; c.getContext('2d').drawImage(vid, 0, 0); done(c.toDataURL('image/jpeg', 0.9));
      } else if (act.dataset.act === 'del') done(null);
      else if (act.dataset.act === 'close') done(undefined);
    };
    const onFile = () => { const f = file.files && file.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => done(rd.result); rd.readAsDataURL(f); };
    const onKey = (e) => { if (e.key === 'Escape') done(undefined); };
    function cleanup() { stopCam(); dlg.classList.remove('on'); dlg.removeEventListener('click', onClick); file.removeEventListener('change', onFile); removeEventListener('keydown', onKey); file.value = ''; }
    dlg.addEventListener('click', onClick); file.addEventListener('change', onFile); addEventListener('keydown', onKey);
  });
}

// Accepts only small JPEG data URLs coming from other players.
export function safePhoto(v) { return typeof v === 'string' && v.length < MAX_BYTES && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null; }
