// Graphic styles. Each style changes lighting, materials, geometry detail and post-processing
// of an already built scene, so every game mode gets every style for free.
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { level } from '../core/quality';
import * as THREE from 'three';
import { skyDome, skyLight, SKIES } from './sky.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';

// Remember how each geometry was transformed, so its low-poly twin can be transformed the same way.
for (const fn of ['rotateX', 'rotateY', 'rotateZ', 'translate', 'scale']) {
  const orig = THREE.BufferGeometry.prototype[fn];
  THREE.BufferGeometry.prototype[fn] = function (...a) { (this.userData.ops ||= []).push([fn, a]); return orig.apply(this, a); };
}

export const STYLES = {
  realistic: { name: 'Réaliste', hint: 'Briques, tuiles et pavés en relief, habitants animés, vraie lumière de fin de journée.', ciel: 'soir', bloom: [0.22, 0.5, 0.92], shadow: 2048 },
  lowpoly: { name: 'Low poly', hint: 'Formes à facettes et lumière de fin de journée. Le plus léger.', lowpoly: true, flat: true, simple: true, grad: [0x6d8fb3, 0xffd191], sky: 0xf2cf9f, sun: 3.5, sunColor: 0xffbf7d, sunDir: [58, 40, 34], hemi: 0.95 },
  cartoon: { name: 'Cartoon', hint: 'Couleurs vives et ombres franches, façon jeu de plateforme.', simple: true, grad: [0x2f9bee, 0xbfeaff], toon: 3, sat: 1.35, sky: 0x6ec9ff, sun: 3.2, hemi: 1.6 },
  cyberpunk: { name: 'Cyberpunk', hint: 'Nuit de néons et reflets mouillés.', night: true, hdri: 'night', hdriLevel: 0.6, bloom: [0.85, 0.45, 0.72], sky: 0x0b0820, fog: 0.009, sat: 1.25 },
  voxel: { name: 'Cubes', hint: 'Rendu pixelisé à gros blocs.', simple: true, grad: [0x5fb4ea, 0xd8f0fb], pixel: 0.28, flat: true, toon: 6, lowpoly: true, sat: 1.15 },
  racing: { name: 'Plein jour', hint: 'Le rendu réaliste sous un grand soleil.', ciel: 'jour', bloom: [0.16, 0.4, 0.94], shadow: 2048 },
  ultra: { name: 'Ultra réaliste', hint: 'Le rendu réaliste avec ombres de contact et image plus fine. Demande une carte graphique récente.', ciel: 'soir', bloom: [0.26, 0.5, 0.9], ao: true, shadow: 4096, smaa: true, ratio: 2 },
};

// réaliste d'office ; le low-poly prend le relais sur les appareils modestes
export const defaultStyle = () => (level() === 'low' ? 'lowpoly' : 'realistic');
export const resolveStyle = (id) => (STYLES[id] ? id : defaultStyle());
export const isReal = (id) => !!STYLES[resolveStyle(id)].ciel;
// simple : personnages, arbres et sols dessinés par le code, sans télécharger les modèles réalistes
export const needsArt = (id) => !STYLES[resolveStyle(id)].simple;

/* ---------- photo skies (CC0 HDRIs from Poly Haven, 512 px) ---------- */
const skies = {};
function loadSky(renderer, name) {
  if (!skies[name]) skies[name] = new Promise((ok, ko) => new EXRLoader().load(`assets/hdri/${name}.exr`, (t) => {
    t.mapping = THREE.EquirectangularReflectionMapping;
    const pm = new THREE.PMREMGenerator(renderer), env = pm.fromEquirectangular(t).texture; pm.dispose();
    ok({ raw: t, env });
  }, undefined, ko));
  return skies[name];
}

/* ---------- materials ---------- */
function toonify(mat, steps) {
  if (mat.userData.toon === steps) return;
  mat.userData.toon = steps;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, r) => {
    if (prev) prev(shader, r);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      { float l = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
        float q = (floor(l * ${steps.toFixed(1)}) + 0.6) / ${steps.toFixed(1)};
        outgoingLight *= q / max(l, 1e-4); }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'toon' + steps + (mat.userData.macro ? 'm' : '');
  mat.needsUpdate = true;
}
function saturate(color, k) { const h = {}; color.getHSL(h); color.setHSL(h.h, Math.min(1, h.s * k), h.l); }

/* ---------- geometry: swap smooth shapes for low-poly versions ---------- */
const lowCache = new Map();
function lowGeo(g) {
  if (lowCache.has(g)) return lowCache.get(g);
  const p = g.parameters || {};
  let out = null;
  switch (g.type) {
    case 'SphereGeometry': out = new THREE.SphereGeometry(p.radius, 8, 6, p.phiStart, p.phiLength, p.thetaStart, p.thetaLength); break;
    case 'CylinderGeometry': out = new THREE.CylinderGeometry(p.radiusTop, p.radiusBottom, p.height, 7, 1, p.openEnded); break;
    case 'CapsuleGeometry': out = new THREE.CapsuleGeometry(p.radius, p.length, 2, 6); break;
    case 'TorusGeometry': out = new THREE.TorusGeometry(p.radius, p.tube, 4, 10, p.arc); break;
    case 'CircleGeometry': out = new THREE.CircleGeometry(p.radius, 10); break;
    case 'RoundedBoxGeometry': out = new THREE.BoxGeometry(p.width, p.height, p.depth); break;
    default: if (g.userData && g.userData.blob) out = new THREE.IcosahedronGeometry(1, 1);
  }
  if (out && g.userData && g.userData.ops) for (const [fn, a] of g.userData.ops) out[fn](...a);
  lowCache.set(g, out);
  return out;
}

export function applyStyle(scene, renderer, id) {
  const st = STYLES[id] || STYLES.realistic;
  scene.userData.style = id;
  const sun = scene.userData.sun;
  // sky, fog and light
  if (st.sky) { scene.background = new THREE.Color(st.sky); scene.fog.color.set(st.sky); }
  if (st.fog) scene.fog.density = st.fog;
  scene.traverse((o) => {
    if (o.isHemisphereLight) {
      if (st.night) { o.color.set(0x5a3cff); o.groundColor.set(0x0a1630); o.intensity = 0.35; }
      else if (st.hemi) o.intensity = st.hemi;
    }
    if (o.isDirectionalLight) {
      if (st.night) { o.color.set(0xff3cac); o.intensity = 0.6; }
      else { if (st.sun) o.intensity = st.sun; if (st.warm) o.color.set(0xffd29a); }
      if (st.sunColor) o.color.setHex(st.sunColor);
      if (st.shadow && renderer.capabilities.maxTextureSize >= st.shadow) { o.shadow.mapSize.set(st.shadow, st.shadow); o.shadow.map && o.shadow.map.dispose(); o.shadow.map = null; }
    }
    if (st.night && (o.userData.sky || o.userData.cloud)) o.visible = false; // no sun or clouds at night
  });
  if (st.night) scene.environmentIntensity = 0.25;
  styleObject(scene, id);
  // cyberpunk: a few coloured lights that follow the action
  if (st.night && !scene.userData.neon) {
    const g = new THREE.Group();
    [[0xff3cac, -8], [0x2de2e6, 8]].forEach(([c, x]) => { const l = new THREE.PointLight(c, 28, 36, 1.6); l.position.set(x, 6, 0); g.add(l); });
    scene.add(g); scene.userData.neon = g;
  }
  // ciel en dégradé, plus chaud vers l'horizon
  if (st.ciel) {
    const S = SKIES[st.ciel]; scene.userData.sunDir = S.dir.map((v) => v * 1.35); scene.add(skyDome(st.ciel)); scene.background = null;
    scene.environment = skyLight(renderer, st.ciel); scene.environmentIntensity = 1.55; scene.fog.color.setHex(S.fog); scene.fog.density *= 0.62;
    scene.traverse((o) => { if (o.isHemisphereLight) o.intensity = 0.5; if (o.isDirectionalLight) { o.color.setHex(S.light); o.intensity = S.power; } if (o.userData.sky || o.userData.cloud) o.visible = false; });
  }
  if (st.sunDir) scene.userData.sunDir = st.sunDir;
  if (st.grad) {
    const [top, low] = st.grad.map((c) => new THREE.Color(c));
    const dome = new THREE.Mesh(new THREE.SphereGeometry(840, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: low }, b: { value: top } }, vertexShader: 'varying float h; void main(){ h=normalize(position).y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'uniform vec3 a,b; varying float h; void main(){ gl_FragColor=vec4(mix(a,b,smoothstep(-.02,.42,h)),1.);\n#include <colorspace_fragment>\n}' }));
    dome.renderOrder = -10; dome.frustumCulled = false; dome.userData.noCast = true; dome.onBeforeRender = (r, sc, cam) => { dome.matrixWorld.setPosition(cam.position); dome.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, dome.matrixWorld); };
    scene.add(dome);
    if (st.sunDir) scene.traverse((o) => { if (o.userData.sky) { const d = new THREE.Vector3(...st.sunDir).setY(st.sunDir[1] * 0.45).normalize().multiplyScalar(760); o.position.copy(d); o.scale.setScalar(1.5); o.lookAt(0, 0, 0); o.material.color.setHex(0xfff0c8); } });
  }
  renderer.toneMappingExposure = st.ciel ? 1.12 : st.grad ? 0.92 : st.photoSky ? 0.9 : 0.92;
  // real sky light and reflections; the two most realistic styles also show the photo sky
  if (st.hdri) loadSky(renderer, st.hdri).then(({ raw, env }) => {
    if (scene.userData.style !== id) return;
    scene.environment = env; scene.environmentIntensity = st.hdriLevel ?? 0.9;
    if (st.photoSky) {
      scene.traverse((o) => { if (o.isHemisphereLight) o.intensity *= 0.45; }); // the photo sky already lights the shadows
      scene.background = raw; scene.backgroundIntensity = 1;
      scene.fog.color.set(st.photoSky); scene.fog.density *= 0.7;
      scene.traverse((o) => { if (o.userData.sky || o.userData.cloud) o.visible = false; });
    }
  }).catch(() => {});
}

// Materials and shapes of a subtree (also used for scenery that loads after the game starts).
export function styleObject(root, id) {
  const st = STYLES[id] || STYLES.realistic;
  const seen = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (st.lowpoly) { const lg = lowGeo(o.geometry); if (lg) o.geometry = lg; }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || seen.has(m) || !m.isMeshStandardMaterial) continue;
      seen.add(m);
      if (st.flat && !m.userData.smooth) { m.flatShading = true; m.needsUpdate = true; }
      // surface relief: procedural normal and roughness maps that travel with the colour texture
      else if (m.map && m.map.userData && m.map.userData.normal && !m.normalMap) {
        const n = m.map.userData.normal.clone(); n.repeat.copy(m.map.repeat); n.needsUpdate = true;
        m.normalMap = n; m.normalScale.setScalar(st.ciel ? 1.1 : 0.9);
        if (m.map.userData.rough) { const rr = m.map.userData.rough.clone(); rr.repeat.copy(m.map.repeat); rr.needsUpdate = true; m.roughnessMap = rr; m.roughness = 1; }
        m.needsUpdate = true;
      }
      if (st.sat) saturate(m.color, st.sat);
      if (st.toon) toonify(m, st.toon);
      if (st.pixel && m.map) { m.map.magFilter = THREE.NearestFilter; m.map.minFilter = THREE.NearestFilter; m.map.needsUpdate = true; }
      if (st.night) {
        // wet streets: shiny dark surfaces; coloured objects glow a little
        if (m.userData.bright) { m.color.multiplyScalar(1.5); m.roughness = Math.min(m.roughness, 0.6); continue; } // floodlit: a match must stay readable
        const h = {}; m.color.getHSL(h);
        if (h.s > 0.45 && h.l > 0.3 && h.l < 0.8) { m.emissive.copy(m.color); m.emissiveIntensity = Math.max(m.emissiveIntensity, 0.35); }
        else { m.color.multiplyScalar(0.3); m.roughness = Math.min(m.roughness, 0.35); m.metalness = Math.max(m.metalness, 0.3); }
      }
      if (st.ciel && m.metalness > 0.3) m.roughness = Math.min(m.roughness, 0.25);
    }
  });
}

// Keeps the neon lights next to the player (cyberpunk only).
export function followStyle(scene, x, y, z) { const g = scene.userData.neon; if (g) g.position.set(x, y, z); }

// last touch: blur that grows with speed towards the edges, soft vignette, a little contrast
const FINAL = {
  uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uGrade: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uBlur,uGrade; varying vec2 vUv;
void main(){ vec2 d=vUv-vec2(.5,.52); float r=length(d*vec2(1.,.8)); vec3 c=texture2D(tDiffuse,vUv).rgb; float k=uBlur*smoothstep(.2,.75,r);
 if(k>.001){ float w=1.; for(int i=1;i<8;i++){ float f=float(i)/8.; c+=texture2D(tDiffuse,vUv-d*k*f).rgb; w+=1.; } c/=w; }
 c=mix(c,c*c*(3.-2.*c),.22*uGrade); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.+.1*uGrade); c*=1.-.34*smoothstep(.42,.9,r)*uGrade; gl_FragColor=vec4(c,1.); }`,
};
// Post-processing chain for a single full-screen view (bloom, ambient occlusion, anti-aliasing).
export function makeComposer(renderer, scene, camera, id, w, h) {
  const st = STYLES[id] || STYLES.realistic;
  if (!st.bloom && !st.ao && !st.smaa) return null;
  const comp = new EffectComposer(renderer, new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: st.ao ? 0 : 4 }));
  comp.addPass(new RenderPass(scene, camera));
  if (st.ao) { const ao = new GTAOPass(scene, camera, w, h); ao.output = GTAOPass.OUTPUT.Default; ao.blendIntensity = 1; comp.addPass(ao); }
  if (st.bloom) comp.addPass(new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), ...st.bloom));
  comp.addPass(new OutputPass());
  if (st.smaa && st.ao) comp.addPass(new SMAAPass(w * renderer.getPixelRatio(), h * renderer.getPixelRatio()));
  if (!st.night && !st.toon && !st.flat) { const f = new ShaderPass(FINAL); comp.addPass(f); comp.final = f.uniforms; }
  return comp;
}

export function pixelRatioFor(id, base) { const st = STYLES[id] || {}; return st.pixel ? st.pixel : st.ratio ? Math.max(base, Math.min(devicePixelRatio, st.ratio)) : base; }
