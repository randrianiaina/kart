// Graphic styles. Each style changes lighting, materials, geometry detail and post-processing
// of an already built scene, so every game mode gets every style for free.
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import * as THREE from 'three';
import { goldenHour } from './ultra.js';
import { dressMaterial, airy, setAir, fxTier, gpuClass, SunBeams, KeepDepth } from './light.js';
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
  auto: { name: 'Auto', hint: '' },
  realistic: { name: 'Réaliste', hint: 'Vrai ciel photo, relief des matériaux, herbe et feuillage détaillés.', hdri: 'sky', photoSky: 0xc7d6e2, bloom: [0.16, 0.5, 0.95], ao: true, smaa: true, grade: 0.45, plain: true, sun: 5.2, hdriLevel: 0.3, hemi: 0.75 },
  lowpoly: { name: 'Low poly', hint: 'Formes à facettes, couleurs douces.', lowpoly: true, flat: true, sat: 0.75, toon: 5, sky: 0xbfe3f2, hemi: 1.7 },
  cartoon: { name: 'Cartoon', hint: 'Couleurs vives et ombres franches, façon jeu de plateforme.', toon: 3, sat: 1.35, sky: 0x6ec9ff, sun: 3.2, hemi: 1.6 },
  cyberpunk: { name: 'Cyberpunk', hint: 'Nuit de néons et reflets mouillés.', night: true, hdri: 'night', hdriLevel: 0.6, bloom: [0.85, 0.45, 0.72], sky: 0x0b0820, fog: 0.009, sat: 1.25 },
  voxel: { name: 'Cubes', hint: 'Rendu pixelisé à gros blocs.', pixel: 0.28, flat: true, toon: 6, lowpoly: true, sat: 1.15 },
  racing: { name: 'Course réaliste', hint: 'Soleil de fin de journée, reflets et éclat sur la carrosserie.', bloom: [0.35, 0.4, 0.85], sun: 3.4, warm: true, shadow: 4096, smaa: true, ao: true, dome: true },
  ultra: { name: 'Ultra réaliste', hint: 'Heure dorée, rues pavées, maisons à balcons et lanternes, avec son propre affichage. Demande une carte graphique récente.', bloom: [0.34, 0.55, 0.86], ao: true, warm: true, golden: true, shadow: 4096, smaa: true, ratio: 1.5 },
};

/* ---------- automatic choice ---------- */
// Picks a style the device can draw smoothly, from what the browser tells about it.
let autoPick = null;
export function autoStyle(renderer, mobile) {
  if (autoPick) return autoPick;
  const cores = navigator.hardwareConcurrency || 4, strong = gpuClass(renderer) === 'strong';
  // always a realistic look; slow devices keep up thanks to the dynamic resolution
  autoPick = !mobile && strong && cores >= 8 ? 'ultra' : 'realistic';
  return autoPick;
}
export const resolveStyle = (id, renderer, mobile) => (id === 'auto' || !STYLES[id] ? autoStyle(renderer, mobile) : id);

/* ---------- photo skies (CC0 HDRIs from Poly Haven, 512 px) ---------- */
const skies = {};
function loadSky(renderer, name) {
  if (!skies[name]) skies[name] = new Promise((ok, ko) => new EXRLoader().load(new URL(`../assets/hdri/${name}.exr`, import.meta.url).href, (t) => {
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
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? null : mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (shader, r) => {
    if (prev) prev(shader, r);
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      { float l = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
        float q = (floor(l * ${steps.toFixed(1)}) + 0.6) / ${steps.toFixed(1)};
        outgoingLight *= q / max(l, 1e-4); }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `toon${steps}|${key ? key() : ''}`; // a material keeps its own shader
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
  scene.userData.style = id; scene.userData.renderer = renderer;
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
      if (st.shadow && renderer.capabilities.maxTextureSize >= st.shadow) { o.shadow.mapSize.set(st.shadow, st.shadow); o.shadow.map && o.shadow.map.dispose(); o.shadow.map = null; }
    }
    if (st.night && (o.userData.sky || o.userData.cloud)) o.visible = false; // no sun or clouds at night
    if (st.night && o.isPoints) o.material.opacity *= 0.3;
  });
  if (st.golden || st.dome) goldenHour(scene, renderer, scene.userData.moodId);
  if (st.night) scene.environmentIntensity = 0.25;
  styleObject(scene, id); setAir(scene, id);
  // cyberpunk: a few coloured lights that follow the action
  if (st.night && !scene.userData.neon) {
    const g = new THREE.Group();
    [[0xff3cac, -8], [0x2de2e6, 8]].forEach(([c, x]) => { const l = new THREE.PointLight(c, 28, 36, 1.6); l.position.set(x, 6, 0); g.add(l); });
    scene.add(g); scene.userData.neon = g;
  }
  renderer.toneMappingExposure = st.golden ? 1.08 : st.dome ? 0.96 : st.photoSky ? 1 : 0.92;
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
      if (st.flat) { m.flatShading = true; m.needsUpdate = true; }
      // surface relief: procedural normal and roughness maps that travel with the colour texture
      else if (m.map && m.map.userData && m.map.userData.normal && !m.normalMap) {
        const n = m.map.userData.normal.clone(); n.repeat.copy(m.map.repeat); n.needsUpdate = true;
        m.normalMap = n; m.normalScale.setScalar(st.warm || st.ao ? 1.2 : 0.9);
        if (m.map.userData.rough) { const rr = m.map.userData.rough.clone(); rr.repeat.copy(m.map.repeat); rr.needsUpdate = true; m.roughnessMap = rr; m.roughness = 1; }
        m.needsUpdate = true;
      }
      if (st.sat) saturate(m.color, st.sat);
      if (st.toon) toonify(m, st.toon);
      if (st.pixel && m.map) { m.map.magFilter = THREE.NearestFilter; m.map.minFilter = THREE.NearestFilter; m.map.needsUpdate = true; }
      if (st.night) {
        // wet streets: shiny dark surfaces; coloured objects glow a little
        if (airy(id)) dressMaterial(m); if (m.userData.water) continue;
        if (m.userData.bright) { m.color.multiplyScalar(1.5); m.roughness = Math.min(m.roughness, 0.6); continue; } // floodlit: a match must stay readable
        if (m.vertexColors && m.emissiveIntensity > 0.8) { m.emissiveIntensity = 0.55; m.color.multiplyScalar(0.3); continue; } // street lamps: the night bloom does the rest
        const h = {}; m.color.getHSL(h);
        if (h.s > 0.45 && h.l > 0.3 && h.l < 0.55 && !m.alphaTest) { m.emissive.copy(m.color); m.emissiveIntensity = Math.max(m.emissiveIntensity, 0.35); }
        else { m.color.multiplyScalar(0.3); m.roughness = Math.min(m.roughness, 0.35); m.metalness = Math.max(m.metalness, 0.3); }
      }
      if (st.warm && m.metalness > 0.3) m.roughness = Math.min(m.roughness, 0.25);
      if (airy(id)) dressMaterial(m); else if (m.userData.water) m.roughness = 0.6; // drawn styles: no mirror-like glare
    }
  });
}

// Keeps the neon lights next to the player (cyberpunk only).
export function followStyle(scene, x, y, z) { const g = scene.userData.neon; if (g) g.position.set(x, y, z); }

// last touch: blur that grows with speed towards the edges, soft vignette, a little contrast
const FINAL = {
  uniforms: { tDiffuse: { value: null }, uBlur: { value: 0 }, uGrade: { value: 1 }, uWarm: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uBlur,uGrade,uWarm; varying vec2 vUv;
void main(){ vec2 d=vUv-vec2(.5,.52); float r=length(d*vec2(1.,.8)); vec3 c=texture2D(tDiffuse,vUv).rgb; float k=uBlur*smoothstep(.2,.75,r);
 if(k>.001){ float w=1.; for(int i=1;i<8;i++){ float f=float(i)/8.; c+=texture2D(tDiffuse,vUv-d*k*f).rgb; w+=1.; } c/=w; }
 c=mix(c,c*c*(3.-2.*c),(.22-.16*uWarm)*uGrade); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.+.1*uGrade-.26*uWarm); c=mix(c,mix(c*vec3(1.,.88,.8)+vec3(.024,.014,.01),c*vec3(1.05,1.,.9),smoothstep(.0,.55,l)),uWarm); c*=1.-.34*smoothstep(.42,.9,r)*uGrade; c*=1.-uWarm*.3*(smoothstep(.3,-.05,vUv.y)+.6*smoothstep(.86,1.05,vUv.y)); gl_FragColor=vec4(c,1.); }`,
};
// Post-processing chain for a single full-screen view (bloom, ambient occlusion, anti-aliasing).
export function makeComposer(renderer, scene, camera, id, w, h) {
  const st = STYLES[id] || STYLES.realistic;
  const phone = matchMedia('(pointer:coarse)').matches, tier = fxTier(renderer); if (!st.bloom && !st.ao && !st.smaa) return null; if (st.plain && !tier) return null;
  const ao_ = st.ao && !phone && tier > 1, beams = tier > 0 && !phone && scene.userData.beams ? new SunBeams(scene, camera, w, h) : null; // both too heavy for phones
  const comp = new EffectComposer(renderer, new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: ao_ ? 0 : 4 }));
  // each of the two pictures keeps its own depth (a clone would share it)
  if (beams) { const p = renderer.getPixelRatio(); for (const t of [comp.renderTarget1, comp.renderTarget2]) t.depthTexture = new THREE.DepthTexture(Math.round(w * p), Math.round(h * p), THREE.UnsignedIntType); }
  comp.addPass(new RenderPass(scene, camera));
  if (beams) comp.addPass(new KeepDepth(beams)), comp.addPass(beams); // right after the scene: the other passes write over its depth
  if (ao_) { const ao = new GTAOPass(scene, camera, w, h); ao.output = GTAOPass.OUTPUT.Default; ao.blendIntensity = st.golden ? 0.8 : 1; comp.addPass(ao);
    // leaves are cut-out cards: the occlusion pass would shade their invisible corners
    const hide = ao.overrideVisibility.bind(ao); ao.overrideVisibility = () => { hide(); scene.traverse((o) => { if (o.isSprite || o.userData.noAO || o.userData.noCast && o.material && (o.material.transparent || o.material.alphaTest)) { if (!ao._visibilityCache.has(o)) ao._visibilityCache.set(o, o.visible); o.visible = false; } }); }; }
  if (st.bloom) comp.addPass(new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), ...st.bloom));
  comp.addPass(new OutputPass());
  if (st.smaa && ao_) comp.addPass(new SMAAPass(w * renderer.getPixelRatio(), h * renderer.getPixelRatio()));
  if (!st.night && !st.toon && !st.flat) { const f = new ShaderPass(FINAL); comp.addPass(f); comp.final = f.uniforms; if (st.grade != null) f.uniforms.uGrade.value = st.grade; if (st.golden) f.uniforms.uWarm.value = 0.8 * (scene.userData.mood || { warm: 1 }).warm; }
  return comp;
}

export function pixelRatioFor(id, base) { const st = STYLES[id] || {}; return st.pixel ? st.pixel : st.ratio ? Math.max(base, Math.min(devicePixelRatio, st.ratio)) : base; }
