// 1コマを何十回も少しずつずらして描き、平均する（レンズのぼけ・動きのぼけ・やわらかい影・空からの光の陰りが一度に出る）
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export interface Cam { pos: [number, number, number]; look: [number, number, number]; fov: number; roll?: number; focus?: number; aperture?: number; far?: number; near?: number }
export interface Light {
  sunDir: [number, number, number]; sun: number; sunI: number; sunSoft: number;
  zenith: number; horizon: number; skyI: number; bounce: number; bounceI: number;
  exposure: number; warm: number; fogNear: number; fogFar: number; envI: number;
}
export interface Stage { scene: THREE.Scene; light: Light; radius: number; center: [number, number, number] }

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const quad = (fs: string, uniforms: any, extra: any = {}) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra }));

export class Accum {
  r: THREE.WebGLRenderer; cam = new THREE.OrthographicCamera(); one; sum; blur: THREE.WebGLRenderTarget[] = [];
  add; down; gauss; final; sunL = new THREE.DirectionalLight(); skyL = new THREE.DirectionalLight(); hemi = new THREE.HemisphereLight();
  constructor(canvas: HTMLCanvasElement, public w: number, public h: number) {
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }));
    r.setPixelRatio(1); r.setSize(w, h, false); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.SRGBColorSpace;
    r.getContext().getExtension('EXT_float_blend');
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.one = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true });
    this.sum = new THREE.WebGLRenderTarget(w, h, { ...o, type: THREE.FloatType, depthBuffer: false });
    for (let i = 0; i < 6; i++) { const k = 4 << (i >> 1); this.blur.push(new THREE.WebGLRenderTarget(Math.ceil(w / k), Math.ceil(h / k), { ...o, depthBuffer: false })); }
    this.add = quad('uniform sampler2D t; uniform float k; varying vec2 vUv; void main(){ gl_FragColor=vec4(min(texture2D(t,vUv).rgb,vec3(24.))*k,1.); }', { t: { value: null }, k: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
    this.gauss = quad(`uniform sampler2D t; uniform vec2 d; uniform float th; varying vec2 vUv; void main(){ vec3 c=vec3(0.); float w=0.; for(int i=-8;i<=8;i++){ float g=exp(-float(i*i)/22.); vec3 s=texture2D(t,vUv+d*float(i)).rgb; s=max(s-th,0.); c+=s*g; w+=g;} gl_FragColor=vec4(c/w,1.); }`, { t: { value: null }, d: { value: new THREE.Vector2() }, th: { value: 0 } });
    this.final = quad(`uniform sampler2D t,b0,b1,b2; uniform float ex,warm,fade,seed; varying vec2 vUv;
      vec3 neutral(vec3 c){ float s=0.72,d=0.12; float x=min(c.r,min(c.g,c.b)); float o=x<0.08? x-6.25*x*x:0.04; c-=o; float p=max(c.r,max(c.g,c.b)); if(p<s) return c; float k=1.-s; float n=1.-k*k/(p+k-s); c*=n/p; float g=1.-1./(d*(p-n)+1.); return mix(c,vec3(n),g); }
      float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+seed)*43758.5453); }
      void main(){ vec3 c=texture2D(t,vUv).rgb; vec3 bl=texture2D(b0,vUv).rgb*.5+texture2D(b1,vUv).rgb*.35+texture2D(b2,vUv).rgb*.3; c+=bl*.32;
        c*=ex; c*=mix(vec3(1.),vec3(1.05,1.,.9),warm);
        vec2 q=vUv-.5;  c=neutral(c);
        float l=dot(c,vec3(.2126,.7152,.0722)); c=max(mix(vec3(l),c,.86),0.);
        c=pow(c,vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),.22);
        c=mix(vec3(1.,.98,.94),c,fade); c+=(h(gl_FragCoord.xy)-.5)/170.; gl_FragColor=vec4(c,1.); }`,
      { t: { value: null }, b0: { value: null }, b1: { value: null }, b2: { value: null }, ex: { value: 1 }, warm: { value: 0 }, fade: { value: 1 }, seed: { value: 0 } });
    for (const [l, size] of [[this.sunL, 4096], [this.skyL, 2048]] as const) { l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.bias = -0.0012; l.shadow.normalBias = 0.05; }
  }
  async frame(stage: Stage, cam: Cam, N: number, update: (dt: number) => void, fade = 1, seed = 0) {
    const { r, w, h } = this, L = stage.light, s = stage.scene;
    for (const l of [this.sunL, this.skyL]) { s.add(l, l.target); }
    s.add(this.hemi);
    const cx = new THREE.Vector3(...stage.center), R = stage.radius;
    for (const l of [this.sunL, this.skyL]) { const c = l.shadow.camera; c.left = c.bottom = -R; c.right = c.top = R; c.near = 1; c.far = 700; c.updateProjectionMatrix(); l.target.position.copy(cx); l.target.updateMatrixWorld(); }
    this.sunL.color.setHex(L.sun); this.sunL.intensity = L.sunI; this.hemi.color.setHex(L.zenith); this.hemi.groundColor.setHex(L.bounce); this.hemi.intensity = L.bounceI;
    const sd = new THREE.Vector3(...L.sunDir).normalize(), t1 = new THREE.Vector3(0, 1, 0).cross(sd).normalize(), t2 = sd.clone().cross(t1);
    const zen = new THREE.Color(L.zenith), hor = new THREE.Color(L.horizon);
    const c = this.cam; c.left = -cam.fov / 2; c.right = cam.fov / 2; c.top = (cam.fov / 2) * h / w; c.bottom = -c.top; c.near = 1; c.far = 1200; c.up.set(0, 1, 0);
    const P = new THREE.Vector3(...cam.pos), T = new THREE.Vector3(...cam.look), foc = cam.focus ?? P.distanceTo(T), ap = cam.aperture ?? 0.12;
    c.position.copy(P); c.lookAt(T); if (cam.roll) c.rotateZ(cam.roll); c.updateMatrixWorld();
    const right = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(c.matrixWorld, 1);
    r.setRenderTarget(this.sum); r.setClearColor(0, 1); r.clear();
    const G = 2.399963;
    // 互いに相関しないように並べ替える
    const perm = (m: number) => { let k = m; const g = (a: number, b: number): number => (b ? g(b, a % b) : a); while (g(k, N) !== 1) k++; return k; };
    const p1 = perm(Math.round(N * 0.382) | 1), p2 = perm(Math.round(N * 0.618) | 1), p3 = perm(Math.round(N * 0.27) | 1);
    for (let i = 0; i < N; i++) {
      const it = (i * p1) % N, is = (i * p2) % N, ik = (i * p3) % N;
      update(((it + 0.5) / N - 0.5) * 0.5);
      const lr = ap * Math.sqrt((i + 0.5) / N), la = i * G, dx = lr * Math.cos(la), dy = lr * Math.sin(la);
      c.position.copy(P).addScaledVector(right, dx).addScaledVector(up, dy);
      c.updateProjectionMatrix(); const e = c.projectionMatrix.elements;
      const jx = ((i * 0.7548776662) % 1) - 0.5, jy = ((i * 0.5698402909) % 1) - 0.5;
      e[12] += jx * 2 / w; e[13] += jy * 2 / h;
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); c.updateMatrixWorld();
      const sr = L.sunSoft * Math.sqrt((is + 0.5) / N), sa = is * G;
      this.sunL.position.copy(sd).addScaledVector(t1, sr * Math.cos(sa)).addScaledVector(t2, sr * Math.sin(sa)).normalize().multiplyScalar(300).add(cx);
      const z = 0.12 + 0.88 * (ik + 0.5) / N, ka = ik * G, kr = Math.sqrt(1 - z * z);
      this.skyL.position.set(kr * Math.cos(ka), z, kr * Math.sin(ka)).multiplyScalar(300).add(cx);
      this.skyL.color.copy(hor).lerp(zen, z); this.skyL.intensity = L.skyI;
      r.setRenderTarget(this.one); r.setClearColor(L.horizon, 1); r.clear(); r.render(s, c);
      const m = this.add.material as THREE.ShaderMaterial; m.uniforms.t.value = this.one.texture; m.uniforms.k.value = 1 / N;
      r.autoClear = false; r.setRenderTarget(this.sum); this.add.render(r); r.autoClear = true; r.getContext().finish(); const px = new Uint8Array(4); r.setRenderTarget(this.one); await new Promise((q) => setTimeout(q, 5)); void px; if (r.getContext().isContextLost()) throw new Error("描画が止まった");
    }
    const g = this.gauss.material as THREE.ShaderMaterial; let src = this.sum.texture;
    for (let i = 0; i < 3; i++) {
      const a = this.blur[i * 2], b = this.blur[i * 2 + 1];
      g.uniforms.t.value = src; g.uniforms.d.value.set(1 / a.width, 0); g.uniforms.th.value = i === 0 ? 0.85 / L.exposure : 0; r.setRenderTarget(a); this.gauss.render(r);
      g.uniforms.t.value = a.texture; g.uniforms.d.value.set(0, 1 / a.height); g.uniforms.th.value = 0; r.setRenderTarget(b); this.gauss.render(r); src = b.texture;
    }
    const m = this.final.material as THREE.ShaderMaterial, u = m.uniforms;
    u.t.value = this.sum.texture; u.b0.value = this.blur[1].texture; u.b1.value = this.blur[3].texture; u.b2.value = this.blur[5].texture; u.ex.value = L.exposure; u.warm.value = L.warm; u.fade.value = fade; u.seed.value = seed % 97;
    r.setRenderTarget(null); this.final.render(r); r.getContext().finish();
  }
}
/** 映り込み用の空（自作の簡単な環境） */
export function makeEnv(r: THREE.WebGLRenderer, L: Light) {
  const s = new THREE.Scene(); s.add(skyDome(L, 50));
  const box = new THREE.Mesh(new THREE.PlaneGeometry(26, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(L.sun).multiplyScalar(5), side: THREE.DoubleSide }));
  box.position.set(...(new THREE.Vector3(...L.sunDir).normalize().multiplyScalar(30).toArray() as [number, number, number])); box.lookAt(0, 0, 0); s.add(box);
  const g = new THREE.Mesh(new THREE.CircleGeometry(48, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(L.bounce).multiplyScalar(0.7) })); g.rotation.x = -Math.PI / 2; g.position.y = -4; s.add(g);
  const pm = new THREE.PMREMGenerator(r); const t = pm.fromScene(s, 0.02).texture; pm.dispose(); return t;
}
export function skyDome(L: Light, R = 300) {
  return new THREE.Mesh(new THREE.SphereGeometry(R, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { a: { value: new THREE.Color(L.zenith) }, b: { value: new THREE.Color(L.horizon) }, s: { value: new THREE.Color(L.sun) }, d: { value: new THREE.Vector3(...L.sunDir).normalize() }, ex: { value: 1 / L.exposure } },
    vertexShader: 'varying vec3 p; void main(){ p=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec3 p; uniform vec3 a,b,s,d; uniform float ex; void main(){ vec3 n=normalize(p); float h=clamp(n.y,0.,1.); vec3 c=mix(b,a,pow(h,.55)); float k=max(dot(n,d),0.); c+=s*(pow(k,6.)*.22+pow(k,60.)*.5); gl_FragColor=vec4(c*ex,1.); }' }));
}
