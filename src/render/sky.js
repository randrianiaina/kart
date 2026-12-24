// Ciel calculé : dégradé d'atmosphère, soleil bas et nuages éclairés par le côté. Il sert aussi de
// lumière d'ambiance et de reflets pour toute la scène.
import * as THREE from 'three';

export const SKIES = {
  // fin d'après-midi dorée, comme sur les maquettes
  soir: { dir: [50, 40, 42], zenith: 0x5a80ac, mid: 0xb9b6b4, low: 0xffc98a, sun: 0xffb066, cloud: 0xffe0b8, shade: 0x8b7f92, ground: 0x6d5440, cover: 0.5, fog: 0xd9b48c, light: 0xffc48a, power: 5.2 },
  jour: { dir: [-42, 66, 34], zenith: 0x2f6fc0, mid: 0x86b6e2, low: 0xd8e4ea, sun: 0xfff2d8, cloud: 0xffffff, shade: 0x9fb0c2, ground: 0x7a6a52, cover: 0.52, fog: 0xc4d4e0, light: 0xfff0d6, power: 3.6 },
};
const lin = (h) => new THREE.Color(h);
export function skyDome(id) {
  const S = SKIES[id], m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uS: { value: new THREE.Vector3(...S.dir).normalize() }, uZ: { value: lin(S.zenith) }, uM: { value: lin(S.mid) }, uL: { value: lin(S.low) }, uSun: { value: lin(S.sun) }, uC: { value: lin(S.cloud) }, uD: { value: lin(S.shade) }, uG: { value: lin(S.ground) }, uCov: { value: S.cover }, uDisc: { value: 1 } },
    vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform vec3 uS,uZ,uM,uL,uSun,uC,uD,uG; uniform float uCov,uDisc; varying vec3 vD;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }
void main(){
  vec3 d=normalize(vD); float h=max(d.y,0.), c=max(dot(d,uS),0.);
  vec3 col=mix(uL,uM,smoothstep(0.,.2,h)); col=mix(col,uZ,smoothstep(.1,.75,h));
  // l'horizon est plus chaud du côté du soleil, plus froid à l'opposé
  float side=.5+.5*dot(normalize(d.xz+1e-4),normalize(uS.xz)); col=mix(col,mix(uM*.8,uL*1.25,side),exp(-h*7.)*.8);
  col+=uSun*(pow(c,6.)*.28+pow(c,48.)*.7+pow(c,420.)*2.2)*(.25+.75*uDisc);
  if(d.y>.015){ vec2 p=d.xz/(d.y+.16)*1.15; vec2 w=vec2(fbm(p*.7+3.1),fbm(p*.7+9.7)); float n=fbm(p+w*1.1), n2=fbm(p+w*1.1+normalize(uS.xz)*.22);
    float dens=smoothstep(uCov,uCov+.2,n), thin=smoothstep(uCov+.02,uCov+.42,n), lit=clamp((n-n2)*3.4+.55,0.,1.);
    vec3 cl=mix(uD,uC*1.25,lit)*mix(1.,.72,thin); cl+=uSun*pow(c,10.)*(1.-thin)*1.2; col=mix(col,cl,dens*.92*smoothstep(.015,.16,d.y)); }
  col+=uSun*uDisc*smoothstep(.99955,.99985,dot(d,uS))*26.;
  if(d.y<0.) col=mix(uL*.75,uG*.55,smoothstep(0.,-.18,d.y));
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const o = new THREE.Mesh(new THREE.SphereGeometry(820, 32, 20), m); o.frustumCulled = false; o.renderOrder = -10; o.userData.noCast = true;
  o.onBeforeRender = (r, sc, cam) => { o.matrixWorld.setPosition(cam.position); o.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, o.matrixWorld); };
  return o;
}
const envs = {};
export function skyLight(renderer, id) {
  if (envs[id]) return envs[id];
  const s = new THREE.Scene(), d = skyDome(id); d.material.uniforms.uDisc.value = 0; s.add(d); // le disque du soleil est déjà la lumière directe
  const pm = new THREE.PMREMGenerator(renderer), t = pm.fromScene(s, 0, 1, 1000).texture; pm.dispose(); d.geometry.dispose(); d.material.dispose();
  return (envs[id] = t);
}
