// Light and air shared by every game: soft shadows that sharpen near their object, mist lying on
// the ground, sunbeams, light through skin and leaves, edges lit from behind, water with a bed,
// caustics and reflections, puddles. Everything is computed, no picture is downloaded.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const PHONE = matchMedia('(pointer:coarse)').matches;

/* ---------- how much the device can take ---------- */
export const QUALITY = { auto: 'Auto', high: 'Élevée', low: 'Légère' };
let wanted = 'auto', tier = null; try { const q = localStorage.getItem('tr-fx'); if (QUALITY[q]) wanted = q; } catch (e) {}
export const quality = () => wanted;
export function setQuality(q) { wanted = QUALITY[q] ? q : 'auto'; tier = null; try { localStorage.setItem('tr-fx', wanted); } catch (e) {} }
let kind = null;
export function gpuClass(renderer) {
  if (kind) return kind; let gpu = '';
  try { const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'); gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch (e) {}
  if (/swiftshader|llvmpipe|software|mali-[gt]?[0-7]\d?\b|adreno \(tm\) [1-5]\d\d|powervr|intel\(r\) hd graphics [2-5]/i.test(gpu)) return (kind = 'weak');
  return (kind = /nvidia|geforce|rtx|radeon rx|apple (m|gpu)|adreno \(tm\) [7-9]\d\d|mali-g7[1-9]\d|immortalis/i.test(gpu) ? 'strong' : 'mid');
}
// 0: materials only; 1: sunbeams and glow; 2: reflections and ambient occlusion as well
export function fxTier(renderer) {
  if (tier == null) { const k = gpuClass(renderer); tier = wanted === 'low' ? 0 : wanted === 'high' ? (PHONE ? 1 : 2) : PHONE || k === 'weak' ? 0 : k === 'strong' ? 2 : 1; }
  return tier;
}
// too slow for a while: gives something up. Returns whether there was anything left to give.
export function stepDown() { if (wanted === 'high' || !tier) return false; tier--; return true; }
export const phoneShadows = (renderer) => PHONE && wanted !== 'low' && (wanted === 'high' || gpuClass(renderer) === 'strong');

/* ---------- values shared by all materials ---------- */
function noiseTexture(S = 128) {
  const H = new Float32Array(S * S); let s = 7; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  for (let o = 0, per = 4, amp = 1; o < 5; o++, per *= 2, amp *= 0.52) { const g = Array.from({ length: per * per }, r), c = S / per, f = (t) => t * t * (3 - 2 * t); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const X = x / c, Y = y / c, a = X | 0, b = Y | 0, u = f(X - a), v = f(Y - b), i = (q, w) => g[(w % per) * per + (q % per)]; H[y * S + x] += amp * ((i(a, b) * (1 - u) + i(a + 1, b) * u) * (1 - v) + (i(a, b + 1) * (1 - u) + i(a + 1, b + 1) * u) * v); } }
  const lo = Math.min(...H), hi = Math.max(...H), d = new Uint8Array(S * S * 4); for (let i = 0; i < S * S; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = ((H[i] - lo) / (hi - lo)) * 255; d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
export const U = {
  fxN: { value: noiseTexture() }, fxT: { value: 0 },
  fxMist: { value: new THREE.Vector4(0, 0, 0.2, 0) }, // density, height of the ground, how fast it thins out, share of sunlight in it
  fxSunD: { value: new THREE.Vector3(0, 1, 0) }, fxSunC: { value: new THREE.Color(1, 1, 1) }, fxRim: { value: new THREE.Color(0, 0, 0) },
  fxMir: { value: blank }, fxMirM: { value: new THREE.Matrix4() }, fxMirOn: { value: 0 }, fxWet: { value: 0 },
};
const PARS = `
#ifndef FXP
#define FXP
varying vec3 vWp; uniform sampler2D fxN,fxMir; uniform float fxT,fxMirOn,fxWet; uniform vec4 fxMist; uniform vec3 fxSunD,fxSunC,fxRim; uniform mat4 fxMirM;
float fxn(vec2 p){ return texture2D(fxN,p).r; }
#endif`;
const PARS_V = `
#ifndef FXP
#define FXP
varying vec3 vWp;
#endif`;
const MAIN_V = `
{ vec4 fxw=vec4(transformed,1.);
#ifdef USE_INSTANCING
 fxw=instanceMatrix*fxw;
#endif
 vWp=(modelMatrix*fxw).xyz; }`;
const after = (s, name, code) => s.replace(`#include <${name}>`, `#include <${name}>\n${code}`);
const before = (s, name, code) => s.replace(`#include <${name}>`, `${code}\n#include <${name}>`);
function base(s) { for (const k in U) s.uniforms[k] = U[k]; s.vertexShader = after(after(s.vertexShader, 'common', PARS_V), 'project_vertex', MAIN_V); s.fragmentShader = after(s.fragmentShader, 'common', PARS); }

// mist: thicker near the ground, drifting, and brighter when looking towards the sun
const FOG = `#ifdef USE_FOG
{ vec3 fv=vWp-cameraPosition; float fl=length(fv), ff=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth), fk=fv.y*fxMist.z;
 float fo=fxMist.x*fl*exp(-max(-1.5,(cameraPosition.y-fxMist.y)*fxMist.z))*(abs(fk)<.01?1.:(1.-exp(-fk))/fk);
 fo*=.45+1.1*fxn(vWp.xz*.0042+fxT*vec2(.0016,.0009)); float fs=pow(max(dot(fv/max(fl,.001),fxSunD),0.),6.);
 vec3 fc=fogColor*mix(vec3(1.),fxSunC,fs*fxMist.w); gl_FragColor.rgb=mix(gl_FragColor.rgb,fc,clamp(1.-(1.-ff)*exp(-max(fo,0.)),0.,1.)); }
#endif`;
// surfaces are never evenly smooth: worn, dusty and polished patches, and joints rougher than the stone
const ROUGH = `{ float fr1=fxn(vWp.xz*.31+vWp.y*.23), fr2=fxn(vWp.zx*1.7+vWp.y*1.3); float fk=smoothstep(.22,.5,roughnessFactor);
 roughnessFactor*=1.+fk*(.34*(fr1-.5)+.2*(fr2-.5));
#ifdef USE_MAP
 roughnessFactor+=fk*.2*(.42-dot(diffuseColor.rgb,vec3(.3,.59,.11)));
#endif
 roughnessFactor=clamp(roughnessFactor,.04,1.); }`;
// Fresnel: the outline of people and vehicles catches the sky, and the sun when it is behind them
const RIM = `{ vec3 fv=normalize(vViewPosition); float fe=pow(1.-clamp(dot(normal,fv),0.,1.),3.6); vec3 fsd=normalize((viewMatrix*vec4(fxSunD,0.)).xyz);
 outgoingLight+=fxRim*fe*(.3+1.5*pow(clamp(dot(-fv,fsd)*.5+.5,0.,1.),2.))*(.55+.45*clamp((inverseTransformDirection(normal,viewMatrix)).y+.4,0.,1.)); }`;
// light that enters the skin comes out a little further, redder; thin parts glow from behind
export const SKIN = (mask) => `
#if NUM_DIR_LIGHTS > 0
if(${mask}){ vec3 fl=directionalLights[0].direction, fv=normalize(vViewPosition); float fnl=dot(normal,fl), fw=clamp((fnl+.5)/1.5,0.,1.)-clamp(fnl,0.,1.), fb=pow(clamp(dot(fv,-normalize(fl+normal*.4)),0.,1.),3.);
 reflectedLight.directDiffuse+=directionalLights[0].color*RECIPROCAL_PI*diffuseColor.rgb*(vec3(.72,.2,.09)*fw*.75+vec3(1.,.28,.12)*fb*.6); }
#endif`;
export const LEAF = `
#if NUM_DIR_LIGHTS > 0
{ float fb=pow(clamp(dot(normalize(vViewPosition),-directionalLights[0].direction),0.,1.),3.); reflectedLight.directDiffuse+=directionalLights[0].color*RECIPROCAL_PI*diffuseColor.rgb*vShade*vec3(1.05,1.,.55)*fb*.85; }
#endif`;
// water left by the rain: smooth, dark, and showing the street upside down
const PUDDLE_C = `float fxP=0.; { float a=fxn(vWp.xz*.021)*.62+fxn(vWp.xz*.083+.37)*.38, b=1.-fxWet; fxP=smoothstep(b,b+.035,a); float damp=smoothstep(b-.1,b+.02,a); diffuseColor.rgb*=mix(1.,.62,damp)*mix(1.,.6,fxP); }`;
const PUDDLE_R = `roughnessFactor=mix(roughnessFactor,.07,fxP);`;
const PUDDLE_N = `normal=normalize(mix(normal,nonPerturbedNormal,fxP));`;
const PUDDLE_O = `if(fxP>.01&&fxMirOn>.5){ vec4 q=fxMirM*vec4(vWp,1.); vec2 m=q.xy/q.w+(vec2(fxn(vWp.xz*.6+fxT*.02),fxn(vWp.zx*.6-fxT*.02))-.5)*.006; float f=.1+.9*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.); outgoingLight=mix(outgoingLight,texture2D(fxMir,m).rgb,fxP*f*.92); }`;

// adds all this to a material that may already have its own shader
export function dressMaterial(m) {
  if (m.userData.fx || !m.isMeshStandardMaterial) return; m.userData.fx = true;
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey === THREE.Material.prototype.customProgramCacheKey ? null : m.customProgramCacheKey.bind(m), rim = !!m.userData.u || m.isMeshPhysicalMaterial, wet = !!m.userData.puddle, water = !!m.userData.water;
  m.onBeforeCompile = (s, r) => {
    if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev.call(m, s, r); base(s); let f = s.fragmentShader;
    if (wet) { f = after(f, 'color_fragment', PUDDLE_C); f = after(f, 'normal_fragment_maps', PUDDLE_N); f = before(f, 'opaque_fragment', PUDDLE_O); }
    if (!water) f = after(f, 'roughnessmap_fragment', ROUGH + (wet ? PUDDLE_R : '')); if (rim) f = before(f, 'opaque_fragment', RIM);
    s.fragmentShader = f.replace('#include <fog_fragment>', FOG);
  };
  m.customProgramCacheKey = () => `fx${+rim}${+wet}${+water}|${key ? key() : ''}`; m.needsUpdate = true;
}

/* ---------- water ---------- */
const WATER = `
#ifndef FXW
#define FXW
uniform vec3 uBed,uDeep; uniform float uRipple; float fxD=0.;
vec2 fxh(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
// light gathered by the waves draws bright lines on the bed: borders of moving cells
float fxvor(vec2 p,float t){ vec2 i=floor(p),f=fract(p); float a=9.,b=9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)),o=fxh(i+g); vec2 r=g+.5+.42*sin(t+6.2831*o)-f; float d=dot(r,r); if(d<a){b=a;a=d;} else if(d<b) b=d; } return sqrt(b)-sqrt(a); }
float fxcaus(vec2 p,float t){ p+=.35*vec2(fxn(p*.09+t*.01),fxn(p.yx*.09-t*.01)); float a=fxvor(p,t), b=fxvor(p*1.33+4.7,t*1.17+2.); return pow(1.-smoothstep(0.,.42,a),2.4)*.75+pow(1.-smoothstep(0.,.42,b),2.4)*.55; }
float fxwave(vec2 p){ return fxn(p*vec2(.045,.07)+fxT*vec2(.011,.017))+fxn(p*vec2(.13,.19)-fxT*vec2(.021,.013))*.5+fxn(p*.41+fxT*vec2(.03,-.04))*.2; }
#endif`;
const wetNormal = (own) => own || `{ float e=.3,h=fxwave(vWp.xz),k=uRipple/(1.+length(vViewPosition)*.02); vec3 n=normalize(vec3((h-fxwave(vWp.xz+vec2(e,0.)))*k,1.,(h-fxwave(vWp.xz+vec2(0.,e)))*k)); normal=normalize((viewMatrix*vec4(n,0.)).xyz); }`;
const MIRROR_O = `{ vec3 fv=normalize(vViewPosition), wn=inverseTransformDirection(normal,viewMatrix); float f=.03+.97*pow(1.-clamp(dot(normal,fv),0.,1.),4.); if(fxMirOn>.5){ vec4 q=fxMirM*vec4(vWp,1.); vec2 m=clamp(q.xy/q.w+wn.xz*vec2(.055,.09),.002,.998); outgoingLight=mix(outgoingLight,texture2D(fxMir,m).rgb,f); } }`;
// depth: GLSL giving the depth in metres from w, a point of the surface
export function waterMaterial({ depth = '3.', bed = 0xc9a877, deep = 0x0f4a4c, ripple = 0.9, uniforms = {}, pars = '', key = '', clear = 0.55, foam = 0.8 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.09, metalness: 0 }), own = { uBed: { value: new THREE.Color(bed) }, uDeep: { value: new THREE.Color(deep) }, uRipple: { value: ripple }, ...uniforms }; m.userData.water = true;
  m.onBeforeCompile = (s) => {
    base(s); Object.assign(s.uniforms, own); let f = s.fragmentShader; f = after(f, 'common', `${PARS}${WATER}\n${pars}`);
    f = after(f, 'color_fragment', `{ vec3 w=vWp, v=normalize(w-cameraPosition); fxD=max(0.,${depth}); vec2 b=w.xz+v.xz/max(.3,-v.y)*fxD*.7; vec3 sand=uBed*(.7+.55*fxn(b*.13)); sand*=.6+1.75*fxcaus(b*.62,fxT*1.1)*exp(-fxD*.55)*smoothstep(.02,.35,fxD);
 vec3 c=mix(sand,uDeep*(.8+.4*fxn(w.xz*.012)),1.-exp(-fxD*vec3(1.5,.82,.7)*${clear.toFixed(2)}));
 float foam=smoothstep(.34,.05,abs(fxD-.16-.13*sin(fxT*.8+fxn(w.xz*.03)*9.)))*smoothstep(.4,.7,fxn(w.xz*.23+fxT*.012)+.12); diffuseColor.rgb=mix(c,vec3(.88,.86,.8),foam*${foam.toFixed(2)}); }`);
    f = after(f, 'normal_fragment_maps', wetNormal()); s.fragmentShader = before(f, 'opaque_fragment', MIRROR_O);
  };
  m.customProgramCacheKey = () => `water${key}${depth}${clear}${foam}`; return m;
}

/* ---------- planar reflection ---------- */
// One mirror per scene, at the height of its water or its road.
export function mirrorSurface(scene, mesh, y) { const M = scene.userData.mirror || (scene.userData.mirror = { y, list: [] }); if (Math.abs(M.y - y) < 0.25) M.list.push(mesh); return mesh; }
const mir = { rt: null, cam: new THREE.PerspectiveCamera(), n: new THREE.Vector3(0, 1, 0), plane: new THREE.Plane(), clip: new THREE.Vector4(), q: new THREE.Vector4(), p: new THREE.Vector3(), l: new THREE.Vector3(), t: new THREE.Vector3(), f: new THREE.Frustum(), m: new THREE.Matrix4() };
export function renderMirror(renderer, scene, cam) {
  const M = scene.userData.mirror; U.fxMirOn.value = 0; if (!M || !M.list.length || cam.position.y < M.y + 0.05) return;
  cam.updateMatrixWorld(); mir.f.setFromProjectionMatrix(mir.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse.copy(cam.matrixWorld).invert())); if (!M.list.some((o) => o.visible && mir.f.intersectsObject(o))) return;
  const s = renderer.getDrawingBufferSize(new THREE.Vector2()), W = Math.max(64, Math.round(s.x * 0.5)), H = Math.max(64, Math.round(s.y * 0.5));
  if (!mir.rt) { mir.rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType }); U.fxMir.value = mir.rt.texture; } else if (mir.rt.width !== W || mir.rt.height !== H) mir.rt.setSize(W, H);
  const c = mir.cam, e = cam.matrixWorld.elements, y = M.y; mir.p.setFromMatrixPosition(cam.matrixWorld); mir.l.set(-e[8], -e[9], -e[10]).add(mir.p);
  c.position.set(mir.p.x, 2 * y - mir.p.y, mir.p.z); mir.t.set(mir.l.x, 2 * y - mir.l.y, mir.l.z); c.up.set(e[4], -e[5], e[6]).negate(); c.lookAt(mir.t); c.near = cam.near; c.far = cam.far; c.projectionMatrix.copy(cam.projectionMatrix); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert();
  U.fxMirM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  // nothing below the surface may show: the near plane of the mirrored view is the surface itself
  mir.plane.setFromNormalAndCoplanarPoint(mir.n, mir.t.set(0, y - 0.02, 0)).applyMatrix4(c.matrixWorldInverse); const k = mir.clip.set(mir.plane.normal.x, mir.plane.normal.y, mir.plane.normal.z, mir.plane.constant), P = c.projectionMatrix, q = mir.q; q.x = (Math.sign(k.x) + P.elements[8]) / P.elements[0]; q.y = (Math.sign(k.y) + P.elements[9]) / P.elements[5]; q.z = -1; q.w = (1 + P.elements[10]) / P.elements[14]; k.multiplyScalar(2 / k.dot(q)); P.elements[2] = k.x; P.elements[6] = k.y; P.elements[10] = k.z + 1; P.elements[14] = k.w;
  const auto = renderer.shadowMap.autoUpdate, seen = M.list.map((o) => o.visible), rt = renderer.getRenderTarget(), sc = renderer.getScissorTest(); renderer.shadowMap.autoUpdate = false; M.list.forEach((o) => (o.visible = false)); renderer.setScissorTest(false);
  renderer.setRenderTarget(mir.rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(rt); renderer.setScissorTest(sc); renderer.shadowMap.autoUpdate = auto; M.list.forEach((o, i) => (o.visible = seen[i])); U.fxMirOn.value = 1;
}

/* ---------- shadows ---------- */
// A real shadow is sharp where the object touches the ground and soft far from it: the first
// samples find how far the object is, the others blur by that much.
export function softShadows() {
  const C = THREE.ShaderChunk, s = C.shadowmap_pars_fragment, a = s.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'), b = s.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', a); if (a < 0 || b < 0 || s.includes('fxpen')) return;
  C.shadowmap_pars_fragment = `${s.slice(0, a)}#elif defined( SHADOWMAP_TYPE_PCF_SOFT )
			{ vec2 tx = vec2( 1.0 ) / shadowMapSize; float an = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), far = 0.0042, z = shadowCoord.z, bz = 0.0, bn = 0.0;
			for ( int i = 0; i < 13; i ++ ) { float r = sqrt( float( i ) / 12.0 ), t = float( i ) * 2.3999632 + an * 0.25, d = unpackRGBAToDepth( texture2D( shadowMap, shadowCoord.xy + vec2( cos( t ), sin( t ) ) * r * far ) ); if ( d < z ) { bz += d; bn += 1.0; } }
			if ( bn > 0.5 ) { float fxpen = clamp( ( z - bz / bn ) * 0.11, 1.4 * tx.x, far ); shadow = 0.0;
				for ( int i = 0; i < 20; i ++ ) { float r = sqrt( ( float( i ) + 0.5 ) / 20.0 ), t = an + float( i ) * 2.3999632; shadow += texture2DCompare( shadowMap, shadowCoord.xy + vec2( cos( t ), sin( t ) ) * r * fxpen, z ); } shadow *= 0.05; } }
		${s.slice(b)}`;
}
if (!PHONE) softShadows();

/* ---------- sunbeams ---------- */
// Walks along each line of sight through the mist and asks the shadow map which parts of the air
// are lit: beams appear between houses and under trees.
export class SunBeams extends Pass {
  constructor(scene, camera, w, h) {
    super(); this.scene = scene; this.camera = camera; this.depth = null; this.quad = new FullScreenQuad(); this.rt = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { type: THREE.HalfFloatType, depthBuffer: false });
    const V = 'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}';
    this.u = { tD: { value: null }, tS: { value: null }, uInv: { value: new THREE.Matrix4() }, uSh: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color() }, uK: { value: 1 }, ...U };
    this.march = new THREE.ShaderMaterial({ uniforms: this.u, depthWrite: false, depthTest: false, vertexShader: V, fragmentShader: `#include <common>
#include <packing>
varying vec2 vUv; uniform sampler2D tD,tS,fxN; uniform mat4 uInv,uSh; uniform vec3 uCam,uCol,fxSunD; uniform vec4 fxMist; uniform float fxT,uK;
void main(){ float z=texture2D(tD,vUv).r; vec4 q=uInv*vec4(vUv*2.-1.,z*2.-1.,1.); vec3 e=q.xyz/q.w-uCam; float L=min(length(e),95.); vec3 d=normalize(e); float st=L/22., j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), a=0.,tr=1.;
 for(int i=0;i<22;i++){ vec3 p=uCam+d*st*(float(i)+j); float h=max(0.,p.y-fxMist.y), n=exp(-h*.085)*(.35+1.3*texture2D(fxN,p.xz*.011+p.y*.017+fxT*vec2(.004,.0022)).r); vec3 s=(uSh*vec4(p,1.)).xyz; float lit=1.; if(s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.&&s.z<1.) lit=step(s.z-.0006,unpackRGBAToDepth(texture2D(tS,s.xy))); a+=lit*n*tr*st; tr*=exp(-n*st*.006); }
 float c=dot(d,fxSunD), g=.62, ph=(1.-g*g)/pow(1.+g*g-2.*g*c,1.5)*.0796+.02; gl_FragColor=vec4(uCol*a*ph*uK,1.); }` });
    this.mix = new THREE.ShaderMaterial({ uniforms: { tC: { value: null }, tB: { value: null }, tD: this.u.tD, uPx: { value: new THREE.Vector2() } }, depthWrite: false, depthTest: false, vertexShader: V, fragmentShader: `varying vec2 vUv; uniform sampler2D tC,tB,tD; uniform vec2 uPx;
void main(){ float z=texture2D(tD,vUv).r, w=0.; vec3 b=vec3(0.); for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ vec2 o=vUv+vec2(float(x),float(y))*uPx; float k=1./(1.+abs(texture2D(tD,o).r-z)*4000.*(1.0001-z)*60.)+.02; b+=texture2D(tB,o).rgb*k; w+=k; } gl_FragColor=vec4(texture2D(tC,vUv).rgb+b/w,1.); }` });
  }
  setSize(w, h) { this.rt.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); this.mix.uniforms.uPx.value.set(2 / w, 2 / h); }
  render(renderer, write, read) {
    const sun = this.scene.userData.sun, map = sun && sun.shadow.map; this.mix.uniforms.tC.value = read.texture; this.u.tD.value = this.depth; const on = map && this.depth && fxK(this.scene) > 0;
    if (on) { const c = this.camera; this.u.tS.value = map.texture; this.u.uInv.value.copy(c.matrixWorld).multiply(c.projectionMatrixInverse); this.u.uSh.value.copy(sun.shadow.matrix); this.u.uCam.value.setFromMatrixPosition(c.matrixWorld); this.u.uCol.value.copy(sun.color).multiplyScalar(sun.intensity * 0.016); this.u.uK.value = fxK(this.scene); this.quad.material = this.march; renderer.setRenderTarget(this.rt); this.quad.render(renderer); this.mix.uniforms.tB.value = this.rt.texture; } else this.mix.uniforms.tB.value = blank;
    this.quad.material = this.mix; renderer.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(renderer);
  }
  dispose() { this.rt.dispose(); this.march.dispose(); this.mix.dispose(); this.quad.dispose(); }
}
const fxK = (scene) => scene.userData.beams || 0;
// remembers the depth of the picture just drawn, for the pass above
export class KeepDepth extends Pass { constructor(beams) { super(); this.needsSwap = false; this.beams = beams; } render(renderer, write, read) { this.beams.depth = read.depthTexture; } }

/* ---------- setting a scene ---------- */
const AIR = {
  realistic: { mist: 0.0014, thin: 0.13, sun: 0.35, rim: 0.34, beams: 0.16, wet: 0.29 },
  racing: { mist: 0.0028, thin: 0.11, sun: 0.6, rim: 0.6, beams: 0.26, wet: 0.27 },
  ultra: { mist: 0.0028, thin: 0.1, sun: 0.6, rim: 0.75, beams: 0.32, wet: 0.31 },
  cyberpunk: { mist: 0.013, thin: 0.16, sun: 0, rim: 0.9, beams: 0, wet: 0.5 },
};
export const airy = (id) => !!AIR[id];
const day = new THREE.Vector3();
export function setAir(scene, id) {
  const A = AIR[id], sun = scene.userData.sun; scene.userData.air = A || null; scene.userData.beams = A ? A.beams : 0; if (!A) { U.fxMist.value.set(0, 0, 0.2, 0); U.fxRim.value.setRGB(0, 0, 0); U.fxWet.value = 0; return; }
  U.fxMist.value.set(A.mist, scene.userData.floor || 0, A.thin, A.sun); if (sun) { day.copy(scene.userData.sunDir || day.set(-40, 80, 30)).normalize(); U.fxSunD.value.copy(day); const c = sun.color, k = 1 / Math.max(c.r, c.g, c.b); U.fxSunC.value.setRGB(1.25 * c.r * k, 1.12 * c.g * k, 0.95 * c.b * k); }
  if (id === 'cyberpunk') U.fxRim.value.setRGB(0.5 * A.rim, 0.12 * A.rim, 0.62 * A.rim); else U.fxRim.value.copy(sun ? sun.color : day).multiplyScalar(A.rim * 0.55); U.fxWet.value = A.wet;
}
