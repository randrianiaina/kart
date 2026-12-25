// Realistic people: two scanned-looking bodies, real recorded movements, and clothes painted on the
// body by the shader (any kit colour, sleeves, socks, shirt number, face photo) without extra meshes.
// Falls back to the simple characters of gfx.js when the files are not loaded.
import { SKIN } from './light.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

let lib = null, loading = null;
export const humansReady = () => !!lib;
export function loadHumans() {
  if (lib) return Promise.resolve();
  const L = new GLTFLoader(), g = (n) => L.loadAsync(`assets/human/${n}.glb`);
  loading = loading || Promise.all([g('man0'), g('man1'), g('woman0'), g('woman1'), fetch('assets/human/anims.bin').then((r) => { if (!r.ok) throw new Error('anims'); return r.arrayBuffer(); })])
    .then(([m0, m1, w0, w1, a]) => { lib = { man: [m0.scene, m1.scene], woman: [w0.scene, w1.scene], clips: readClips(a) }; })
    .catch((e) => { loading = null; throw e; });
  return loading;
}

function readClips(buf) {
  const n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), out = {}, base = 4 + n, B = h.bones.length;
  for (const c of h.clips) {
    const q = new Int16Array(buf.slice(base + c.off, base + c.off + c.frames * B * 8)), p = new Float32Array(buf.slice(base + c.off + c.frames * B * 8, base + c.off + c.frames * B * 8 + c.frames * 12));
    const times = Float32Array.from({ length: c.frames }, (_, i) => Math.min(c.dur, i / h.fps)), tracks = [];
    h.bones.forEach((b, i) => { const v = new Float32Array(c.frames * 4); for (let f = 0; f < c.frames; f++) for (let k = 0; k < 4; k++) v[f * 4 + k] = q[(f * B + i) * 4 + k] / 32767; tracks.push(new THREE.QuaternionKeyframeTrack(b + '.quaternion', times, v)); });
    tracks.push(new THREE.VectorKeyframeTrack('pelvis.position', times, p));
    out[c.name] = new THREE.AnimationClip(c.name, c.dur, tracks);
  }
  return out;
}

/* ---------- clothes ---------- */
let digits = null;
function digitAtlas() {
  if (digits) return digits;
  const c = document.createElement('canvas'); c.width = 1280; c.height = 192; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 1280, 192); g.fillStyle = '#fff'; g.font = '800 180px "Bricolage Grotesque Variable", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < 10; i++) g.fillText(String(i), i * 128 + 64, 104);
  digits = new THREE.CanvasTexture(c); digits.anisotropy = 4; return digits;
}
const PARS_V = `
varying vec3 vB; varying vec3 vBN;
uniform vec4 uCut; // sleeve end, trouser hem, sock top, sex
float band(float v,float a,float b,float s){return smoothstep(a-s,a+s,v)*(1.-smoothstep(b-s,b+s,v));}`;
const MAIN_V = `
vB = position; vBN = normal;
{ float ax=abs(position.x), y=position.y;
  float torso=band(y,.93,1.5+.18*smoothstep(.06,.11,ax),.012)*(1.-smoothstep(uCut.x-.02,uCut.x+.01,ax));
  float hem=1.-smoothstep(.93,1.05,y), cuff=smoothstep(uCut.x-.13,uCut.x-.02,ax);
  float legs=band(y,uCut.y,1.,.015)*step(ax,.34);
  float flare=1.-smoothstep(uCut.y,uCut.y+.22,y);
  float g=torso*(.017+.016*hem+.014*cuff)+legs*(1.-torso)*(.014+.016*flare)+(1.-smoothstep(.095,.115,y))*.009+band(y,.11,uCut.z,.01)*.004;
  transformed += normalize(objectNormal)*g; }`;
const PARS_F = `
varying vec3 vB; varying vec3 vBN;
uniform vec3 uShirt,uSleeve,uShorts,uSocks,uShoes,uTrim,uSkin,uHair; uniform vec4 uCut; uniform vec4 uOpt; // number, gloves, lod, skin mix
uniform sampler2D uDigits, uFace; uniform float uHasFace;
float cloth=0., soft=0.;
float weave(vec2 p){return .5+.5*sin(p.x*900.)*sin(p.y*900.);}`;
const MAIN_F = `
{ float ax=abs(vB.x), y=vB.y; vec3 base=diffuseColor.rgb;
  if(uOpt.z>.5){ base=uSkin; bool hair=y>1.795||(y>1.65&&vB.z<.03+(y-1.65)*.35); if(hair) base=uHair; else if(vB.z>.05){ float ex=abs(ax-.034); if(ex<.016&&abs(y-1.715)<.007) base=vec3(.03); if(ex<.022&&abs(y-1.735)<.004) base*=.35; if(ax<.024&&abs(y-1.635)<.005) base*=.55; } }
  else { float mx=max(base.r,max(base.g,base.b)), mn=min(base.r,min(base.g,base.b)), sat=(mx-mn)/max(mx,.001);
    float sk=smoothstep(.16,.34,sat)*smoothstep(.05,.2,mx)*uOpt.w; float l=dot(base,vec3(.3,.59,.11));
    base=mix(base,uSkin*clamp(l/uCut.w,.25,1.75),sk*.9); }
  // a photo of a face, projected from the front
  if(uHasFace>.5&&y>1.5&&vBN.z>-.1){ vec2 f=vec2(vB.x/.172+.5,(y-1.585)/.225); float d=length((f-.5)*vec2(2.,2.)); float m=(1.-smoothstep(.72,.98,d))*smoothstep(.05,.4,vBN.z); base=mix(base,texture2D(uFace,f).rgb,m); }
  float neck=1.515-.03*exp(-vB.x*vB.x/.002)*step(0.,vB.z)+.2*smoothstep(.075,.125,ax);
  bool shirt=y>.955&&y<neck&&ax<uCut.x; bool shorts=!shirt&&y>uCut.y&&y<1.02&&ax<.36; bool socks=y>.095&&y<uCut.z&&!shorts; bool shoes=y<=.095&&vB.z<9.;
  if(shirt){ cloth=1.; base=ax>.215?uSleeve:uShirt;
    if(ax>uCut.x-.022||(y>neck-.014&&ax<.085)) base=uTrim;
    if(uOpt.x>.5){ float n=uOpt.x, two=step(9.5,n); // number on the back, small one on the chest
      vec2 q=vB.z<.03?vec2(-vB.x/.24,(y-1.16)/.21):vec2((vB.x-.075)/.07,(y-1.31)/.062); 
      if(abs(vBN.z)>.25&&q.y>0.&&q.y<1.){ float w=two>.5?.5:.55, x=q.x+(two>.5?.5:.275); if(x>0.&&x<(two>.5?1.:w)){ float i=two>.5?floor(x/w):0.; float d=two>.5?(i<.5?floor(n/10.):mod(n,10.)):n; float u=fract(x/w)*.72+.14; float a=texture2D(uDigits,vec2((d+u)/10.,q.y)).r; base=mix(base,uTrim,smoothstep(.4,.6,a)); } } } }
  else if(shorts){ cloth=1.; base=uShorts; if(abs(vBN.x)>.86&&uCut.y>.3) base=uTrim; }
  else if(shoes){ soft=1.; base=y<.022?vec3(.9):uShoes; }
  else if(socks){ cloth=1.; base=uSocks; if(y>uCut.z-.03) base=uTrim; }
  else if(uOpt.y>.5&&ax>.695){ cloth=1.; base=uTrim; }
  if(cloth>.5){ // creases and shade inside the folds
    float c=sin(y*46.+sin(vB.x*21.)*2.6+vB.z*17.)*sin(vB.x*31.+y*9.); base*=.93+.07*c; }
  diffuseColor.rgb=base; }`;

const LIN = (c) => new THREE.Color(c);
const cut = { short: 0.4, long: 0.665, none: 0.2 };
function dress(src, o) {
  const m = src.clone(); m.metalness = 0; m.roughness = 0.62; m.color.set(0xffffff); if (m.normalScale) m.normalScale.setScalar(0.8);
  const w = o.sex === 'woman', long = o.trousers;
  const U = m.userData.u = {
    uShirt: { value: LIN(o.color) }, uSleeve: { value: LIN(o.sleeve ?? o.color) }, uShorts: { value: LIN(o.shorts ?? 0xf4f4f0) }, uSocks: { value: LIN(o.socks ?? o.color) }, uShoes: { value: LIN(o.shoes ?? 0x1b1d22) }, uTrim: { value: LIN(o.trim ?? 0xffffff) },
    uSkin: { value: LIN(o.skin) }, uHair: { value: LIN(0x14100d) },
    uCut: { value: new THREE.Vector4(o.longSleeves ? cut.long : cut.short, long ? 0.1 : 0.66, long ? 0.09 : o.lowSocks ? 0.17 : 0.45, w ? 0.13 : 0.4) },
    uOpt: { value: new THREE.Vector4(o.number || 0, o.gloves ? 1 : 0, o.lod ? 1 : 0, 1) },
    uDigits: { value: digitAtlas() }, uFace: { value: null }, uHasFace: { value: 0 },
  };
  m.userData.bright = true;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + PARS_V).replace('#include <begin_vertex>', '#include <begin_vertex>' + MAIN_V);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + PARS_F).replace('#include <map_fragment>', '#include <map_fragment>' + MAIN_F)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nif(cloth>.5) roughnessFactor=.88; if(soft>.5) roughnessFactor=.35;')
      
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + SKIN('cloth<.5&&soft<.5'))
      .replace('#include <normal_fragment_maps>', 'vec3 plainN=normal;\n#include <normal_fragment_maps>\nif(cloth>.5) normal=normalize(mix(normal,plainN,.72));');
  };
  m.customProgramCacheKey = () => 'human' + (o.lod ? 1 : 0);
  if (o.face) new THREE.TextureLoader().load(o.face, (t) => { t.colorSpace = THREE.SRGBColorSpace; U.uFace.value = t; U.uHasFace.value = 1; });
  return m;
}

/* ---------- a person ---------- */
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const _a = V(), _b = V(), _c = V(), _q = Q(), _p = Q(), _r = Q();
const CHILD = { upperarm: 'lowerarm', lowerarm: 'hand', thigh: 'calf', calf: 'foot', foot: 'ball' };
export const SKINS = [0x8a5a3c, 0x6f452c, 0xa87148, 0x7b4e34, 0x99663f, 0xb98358];

export class Human {
  constructor(o) {
    this.o = o; const src = lib[o.sex === 'woman' ? 'woman' : 'man'][o.lod ? 1 : 0];
    this.root = cloneSkinned(src); this.bones = {}; this.raw = new Map();
    this.root.traverse((b) => { if (b.isBone) this.bones[b.name] = b; if (b.isMesh) { b.material = dress(b.material, o); b.castShadow = b.receiveShadow = true; b.frustumCulled = false; this.mesh = b; } });
    this.mixer = new THREE.AnimationMixer(this.root); this.acts = {}; this.now = null; this.post = null; this.phase = Math.random() * 3;
    this.mix({ Idle_Loop: 1 }, 1);
    this.act('Idle_Loop').time = this.phase;
  }
  act(n) { let a = this.acts[n]; if (!a) { a = this.acts[n] = this.mixer.clipAction(lib.clips[n]); a.setEffectiveWeight(0); a.play(); a.w = 0; } return a; }
  // target weights of several clips; the others fade out
  mix(w, k = 0.2) { let sum = 0; for (const n in w) this.act(n); for (const n in this.acts) { const a = this.acts[n]; a.w += ((w[n] || 0) - a.w) * k; if (a.w < 0.004) a.w = 0; sum += a.w; } for (const n in this.acts) { const a = this.acts[n]; a.enabled = a.w > 0; a.setEffectiveWeight(sum ? a.w / sum : 0); } }
  // walking and running: clips blended by speed, played at the pace that keeps the feet from sliding
  move(speed, dt, size = 1) {
    const s = speed / size, w = {};
    if (s < 0.25) w.Idle_Loop = 1; else if (s < 1.2) { const k = s / 1.2; w.Idle_Loop = 1 - k; w.Walk_Loop = k; } else if (s < 3) { const k = (s - 1.2) / 1.8; w.Walk_Loop = 1 - k; w.Jog_Fwd_Loop = k; } else { const k = Math.max(0, Math.min(1, (s - 5.6) / 1.8)); w.Jog_Fwd_Loop = 1 - k; w.Sprint_Loop = k; }
    this.mix(w, 1 - Math.exp(-dt * 10));
    const set = (n, natural) => { const a = this.acts[n]; if (a) a.timeScale = Math.max(0.6, Math.min(1.9, s / natural)); };
    set('Walk_Loop', 1.15); set('Jog_Fwd_Loop', 5); set('Sprint_Loop', 7.6);
  }
  // one clip shown at a chosen moment (seconds), driven by the game rather than by the clock
  pose(n, time, dt, speed = 22) { const a = this.act(n); this.mix({ [n]: 1 }, 1 - Math.exp(-dt * speed)); a.timeScale = 0; a.time = Math.max(0, Math.min(lib.clips[n].duration - 0.01, time)); }
  update(dt) {
    // the mixer leaves a bone alone when its clip does not move: undo our own gestures first, or they would add up
    for (const [b, q] of this.raw) b.quaternion.copy(q); this.raw.clear();
    this.mixer.update(dt); if (this.post) this.post(this);
  }
  keep(b) { if (!this.raw.has(b)) this.raw.set(b, b.quaternion.clone()); }
  // turns a limb so that it points along a direction of the body (x: left, y: up, z: forward)
  point(name, x, y, z, w = 1) {
    const b = this.bones[name], k = name.slice(0, -2), c = this.bones[CHILD[k] + name.slice(-2)]; if (!b || !c || w <= 0) return; this.keep(b);
    b.updateWorldMatrix(true, false); c.updateWorldMatrix(false, false); this.root.getWorldQuaternion(_r);
    _a.setFromMatrixPosition(b.matrixWorld); _b.setFromMatrixPosition(c.matrixWorld).sub(_a).normalize(); _c.set(x, y, z).normalize().applyQuaternion(_r);
    _q.setFromUnitVectors(_b, _c); if (w < 1) _q.slerp(_p.identity(), 1 - w);
    b.parent.getWorldQuaternion(_p); b.quaternion.premultiply(_p).premultiply(_q).premultiply(_p.invert());
  }
  // tilts the head: forward when positive, in radians
  nod(a) { this.root.getWorldQuaternion(_r); const ax = V().set(1, 0, 0).applyQuaternion(_r), turn = Q().setFromAxisAngle(ax, a / 2); for (const n of ['neck_01', 'Head']) { const b = this.bones[n]; this.keep(b); b.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(_p); b.quaternion.premultiply(_p).premultiply(turn).premultiply(_p.invert()); } }
  // leans the trunk: forward and sideways, in radians
  lean(forward, side = 0) {
    this.root.getWorldQuaternion(_r); const ax = V().set(1, 0, 0).applyQuaternion(_r), az = V().set(0, 0, 1).applyQuaternion(_r), turn = Q().setFromAxisAngle(ax, forward / 3).multiply(Q().setFromAxisAngle(az, side / 3));
    for (const n of ['spine_01', 'spine_02', 'spine_03']) { const b = this.bones[n]; this.keep(b); b.updateWorldMatrix(true, false); b.parent.getWorldQuaternion(_p); b.quaternion.premultiply(_p).premultiply(turn).premultiply(_p.invert()); }
  }
}

// A person in the same frame as the simple characters: faces +X, about 1.4 units tall before scaling.
export function makeHuman(color, opts = {}) {
  const P = new THREE.Group(), h = new Human({ color, skin: opts.tone ?? opts.skin ?? SKINS[0], ...opts });
  h.root.rotation.y = Math.PI / 2; h.root.scale.setScalar(1.4 / 1.88); P.add(h.root); P.scale.setScalar(1.25);
  P.userData = { human: h }; return P;
}

// Head at the given place: a seated driver holding a wheel, for the vehicles.
export function seatDriver(P, x, y, z) {
  const h = P.userData.human; h.pose('Driving_Loop', 0.5, 1, 99); P.updateMatrixWorld(true); h.update(0); P.updateMatrixWorld(true);
  const q = new THREE.Vector3().setFromMatrixPosition(h.bones.Head.matrixWorld); P.position.set(x - q.x + P.position.x, y - 0.09 - q.y + P.position.y, z - q.z + P.position.z);
  return P;
}

// Spectators: a dozen real people photographed once by the renderer, then shown as cheap cards.
let crowdTex = null;
export function crowdAtlas(renderer) {
  if (crowdTex) return crowdTex;
  const N = 12, W = 128, Ht = 256, rt = new THREE.WebGLRenderTarget(N * W, Ht, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace });
  const s = new THREE.Scene(); s.add(new THREE.HemisphereLight(0xffffff, 0x8a8478, 2.2)); const d = new THREE.DirectionalLight(0xfff1dc, 2.4); d.position.set(3, 6, 8); s.add(d);
  const cam = new THREE.OrthographicCamera(-0.5, 0.5, 2.06, 0.06, 0.1, 10); cam.position.z = 5;
  const COL = [0xe0483a, 0xffc93c, 0x2f7df6, 0xf2f0ea, 0x2e9e6a, 0xf28c28, 0x3a4250, 0xd98a9a, 0x18b5c4, 0xf2f0ea, 0xb5422c, 0x6f8f3a], PANT = [0x2b3a55, 0x3a3f46, 0x5a4a3a, 0x26303a];
  const old = renderer.getRenderTarget(), tm = renderer.toneMapping, ac = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
  renderer.toneMapping = THREE.NoToneMapping; renderer.setClearColor(0x000000, 0); renderer.autoClear = true; rt.scissorTest = true;
  for (let i = 0; i < N; i++) {
    const P = makeHuman(COL[i], { sex: i % 2 ? 'woman' : 'man', lod: 0, trousers: i % 3 !== 0, shorts: PANT[i % 4], skin: SKINS[i % 6], longSleeves: i % 4 === 1, trim: COL[i] }), h = P.userData.human;
    P.scale.setScalar(1.42); P.rotation.y = -Math.PI / 2 + ((i % 5) - 2) * 0.16; h.pose(['Idle_Loop', 'Idle_Talking_Loop', 'Dance_Loop'][i % 3], (i * 0.37) % 1.8, 1, 99);
    if (i % 4 < 2) h.post = (q) => { q.point('upperarm_l', 0.5, 1, 0.2); q.point('lowerarm_l', 0.1 + (i % 3) * 0.2, 1, 0.1); if (i % 4 === 0) { q.point('upperarm_r', -0.5, 1, 0.2); q.point('lowerarm_r', -0.2, 1, 0.1); } };
    s.add(P); P.updateMatrixWorld(true); h.update(0); rt.viewport.set(i * W, 0, W, Ht); rt.scissor.set(i * W, 0, W, Ht); renderer.setRenderTarget(rt); renderer.render(s, cam); s.remove(P); h.mesh.material.dispose();
  }
  renderer.setRenderTarget(old); renderer.toneMapping = tm; renderer.autoClear = ac; renderer.setClearColor(cc, ca);
  crowdTex = rt.texture; crowdTex.userData = { keep: true }; return crowdTex;
}
// places: [[x, y, z], …]; the cards turn towards the camera around the vertical axis and can cheer
export function makeCrowd(renderer, places, rnd = Math.random, calm = false) {
  const g = new THREE.PlaneGeometry(0.95, 1.9); g.translate(0, 0.95, 0); const n = places.length, a = new Float32Array(n * 3);
  const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ map: crowdAtlas(renderer), alphaTest: 0.45, roughness: 0.95 }), n), M = new THREE.Matrix4();
  places.forEach(([x, y, z], i) => { const s = 0.9 + rnd() * 0.14; M.makeScale(s, s, s).setPosition(x, y, z); m.setMatrixAt(i, M); a[i * 3] = calm ? [2, 3, 6, 7, 10, 11][Math.floor(rnd() * 6)] : Math.floor(rnd() * 12); a[i * 3 + 1] = rnd() * 6.28; a[i * 3 + 2] = rnd(); });
  g.setAttribute('aWho', new THREE.InstancedBufferAttribute(a, 3));
  const u = { uT: { value: 0 }, uJoy: { value: 0.12 } }; m.userData.u = u; m.userData.noCast = true; m.material.userData.bright = true;
  m.material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aWho; uniform float uT, uJoy;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2((aWho.x + uv.x) / 12., uv.y);')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., .35, .94);')
      .replace('#include <begin_vertex>', `vec3 at = (modelMatrix * instanceMatrix * vec4(0.,0.,0.,1.)).xyz; vec2 to = normalize(cameraPosition.xz - at.xz);
        vec3 transformed = vec3(position.x * to.y, position.y + max(0., sin(uT * (6. + aWho.z * 3.) + aWho.y)) * uJoy * (.4 + aWho.z), -position.x * to.x);`);
  };
  m.material.customProgramCacheKey = () => 'crowd'; m.frustumCulled = false; return m;
}
