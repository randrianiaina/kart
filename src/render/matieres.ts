// Matières des bâtiments pour les styles réalistes : couleur, relief et rugosité (voir tools/textures_batiments.py).
import * as THREE from 'three';

export type Mat = 'divers' | 'brique' | 'enduit' | 'tuile' | 'bois' | 'pave' | 'ouvertures' | 'lampe';
/** taille d'un motif, en mètres */
export const SCALE: Record<Mat, number> = { divers: 1, brique: 1.9, enduit: 4.2, tuile: 2.3, bois: 1.5, pave: 2.4, ouvertures: 1, lampe: 1 };
const FILES = ['brique', 'enduit', 'tuile', 'bois', 'pave', 'ouvertures', 'facade_brique', 'facade_enduit'] as const;
type File = (typeof FILES)[number];
let tex: Record<File, { map: THREE.Texture; n: THREE.Texture }> | null = null, loading: Promise<void> | null = null;
let on = true;
export const useMatieres = (v: boolean) => { on = v; };
export const matieresLoaded = () => !!tex;
export const matieresReady = () => on && !!tex;
export function loadMatieres(): Promise<void> {
  const L = new THREE.TextureLoader(), get = async (f: string, srgb: boolean) => { const t = await L.loadAsync(`assets/batiments/${f}.webp`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.userData = { keep: true }; return t; };
  loading ??= Promise.all(FILES.map(async (f) => [f, { map: await get(f, true), n: await get(f + '_n', false) }] as const)).then((l) => { tex = Object.fromEntries(l) as typeof tex; }).catch((e) => { loading = null; throw e; });
  return loading;
}
/** Relief dont le bleu porte la rugosité ; la composante z est recalculée. */
export function packed(m: THREE.MeshStandardMaterial, n: THREE.Texture, scale = 1) {
  m.normalMap = n; m.roughnessMap = n; m.roughness = 1; m.normalScale.setScalar(scale);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * texture2D( roughnessMap, vRoughnessMapUv ).b;')
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.z = sqrt( max( .05, 1. - dot( mapN.xy, mapN.xy ) ) ); mapN.xy *= normalScale;'));
  };
  const key = m.customProgramCacheKey(); m.customProgramCacheKey = () => 'packed' + key;
  return m;
}
export function material(k: Mat): THREE.MeshStandardMaterial {
  const base = { vertexColors: true } as const;
  if (k === 'divers' || !tex) return new THREE.MeshStandardMaterial({ ...base, roughness: 0.82 });
  if (k === 'lampe') return new THREE.MeshStandardMaterial({ ...base, roughness: 1, emissive: 0xffb45a, emissiveIntensity: 1.5 });
  const t = tex[k as File], m = packed(new THREE.MeshStandardMaterial({ ...base, map: t.map }), t.n, k === 'ouvertures' ? 0.8 : 1.15);
  if (k === 'ouvertures') { // les fenêtres allumées et les boutiques éclairent un peu
    m.emissive = new THREE.Color(0xffffff); m.emissiveMap = t.map; m.emissiveIntensity = 1;
    const prev = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { prev.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '{ vec2 q=vMapUv; float lit=(q.y>.5&&q.x>.25&&q.x<.5)?.95:(q.y<.5?.5:0.); totalEmissiveRadiance=texture2D(emissiveMap,vEmissiveMapUv).rgb*lit; }'); };
    m.customProgramCacheKey = () => 'ouvertures';
  }
  return m;
}
export const facade = (brick: boolean) => (matieresReady() ? tex![brick ? 'facade_brique' : 'facade_enduit'] : null);
export const surface = (k: 'tuile' | 'brique' | 'enduit' | 'bois' | 'pave') => (matieresReady() ? tex![k] : null);

export interface SoilFiles { mask: THREE.Texture; ao: THREE.Texture; asphalt: THREE.Texture; asphaltN: THREE.Texture; grass: THREE.Texture; earth: THREE.Texture }
/** Sol du quartier : chaussée, pavés, herbe et latérite mélangés selon un masque. */
export function soilMaterial(f: SoilFiles): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ map: f.mask, roughness: 0.92 }), p = tex!.pave;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { tAo: { value: f.ao }, tAs: { value: f.asphalt }, tAn: { value: f.asphaltN }, tGr: { value: f.grass }, tEa: { value: f.earth }, tPa: { value: p.map }, tPn: { value: p.n } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW; uniform sampler2D tAo,tAs,tAn,tGr,tEa,tPa,tPn; vec3 soilN=vec3(0.); float soilR=.95;
float sh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5); } float sn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(sh(i),sh(i+vec2(1,0)),f.x),mix(sh(i+vec2(0,1)),sh(i+vec2(1,1)),f.x),f.y); }`)
      .replace('#include <map_fragment>', `{ vec2 w=vW.xz; vec3 k=texture2D(map,vMapUv).rgb; float big=sn(w*.11)*.6+sn(w*.43)*.4, small=sn(w*1.7);
  // les bords des matières sont irréguliers
  float road=smoothstep(.28,.42,k.r+(small-.5)*.12), walk=smoothstep(.3,.5,k.g+k.r*1.5+(small-.5)*.12), gr=smoothstep(.3,.7,k.b+(small-.5)*.55)*(1.-road)*(1.-walk);
  vec3 ea=mix(vec3(dot(texture2D(tEa,w*.21).rgb,vec3(.33))),texture2D(tEa,w*.21).rgb,.72)*vec3(1.02,.95,.86)*(.78+.55*big), g1=texture2D(tGr,w*.24).rgb, g2=texture2D(tGr,w*.057+.3).rgb, gc=mix(g1,g2,.35)*(.9+.9*big)*vec3(1.2,1.06,.8);
  vec3 as=(texture2D(tAs,w*.31).rgb*.6+texture2D(tAs,w*.083+.4).rgb*.4)*vec3(.86,.8,.74)*(.6+.42*big); vec3 pa=texture2D(tPa,w/2.4).rgb*(.8+.42*big);
  vec3 c=mix(ea,gc,gr); c=mix(c,pa,walk); c=mix(c,as,road);
  float ln=smoothstep(.82,.93,k.r)*(.55+.45*small); c=mix(c,vec3(.62,.6,.55),ln*.8);
  // caniveau sombre et poussière de latérite au bord de la chaussée
  float edge=road*(1.-smoothstep(.45,.66,k.r)); c*=1.-.35*edge; c=mix(c,ea,smoothstep(.62,.9,sn(w*.27+4.))*.22*max(road,walk));
  float ao=texture2D(tAo,vMapUv).r; c*=mix(.42,1.,smoothstep(.35,1.,ao)); diffuseColor.rgb=c;
  vec2 na=texture2D(tAn,w*.31).xy*2.-1., np=texture2D(tPn,w/2.4).xy*2.-1.; soilN=vec3(mix(na*.42*road,np*1.1,walk*(1.-road)),0.); soilR=mix(.96,mix(texture2D(tPn,w/2.4).b,.78+.15*small,road),max(road,walk)); }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=soilR;')
      .replace('#include <normal_fragment_maps>', 'normal=normalize(normal+(viewMatrix*vec4(soilN.x,0.,-soilN.y,0.)).xyz);');
  };
  m.customProgramCacheKey = () => 'soil'; m.userData.smooth = true; return m;
}
