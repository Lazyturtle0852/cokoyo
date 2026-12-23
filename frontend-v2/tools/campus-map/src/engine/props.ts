// 立体の小道具：建物・円い館・木・生け垣・草・雲・池・カモ・スマホ・立体文字
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng, lerp } from './util';

export const std = (color: number, o: any = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, envMapIntensity: 0.25, ...o });
export const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, cast = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; return o; };
export const rbox = (w: number, h: number, d: number, r = 0.06, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
export function inst(g: THREE.BufferGeometry, m: THREE.Material, ms: THREE.Matrix4[], cols?: THREE.Color[], cast = true) {
  const o = new THREE.InstancedMesh(g, m, ms.length); ms.forEach((x, i) => { o.setMatrixAt(i, x); if (cols) o.setColorAt(i, cols[i]); });
  o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; return o;
}
const M = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const WALL = 0xeeeae2, TRIM = 0xd3cfc6;
const glass = () => new THREE.MeshPhysicalMaterial({ color: 0x4a6078, roughness: 0.12, metalness: 0.1, envMapIntensity: 1.1, clearcoat: 1 });

/** 箱型の館。原点は足元の中央 */
export function building(w: number, h: number, d: number, floors: number, cols: number, o: { door?: boolean; rail?: boolean; lit?: number; seed?: number; side?: number; wall?: number } = {}) {
  const g = new THREE.Group(), wall = std(o.wall ?? WALL), trim = std(TRIM);
  g.add(mesh(rbox(w, h, d, 0.12), wall, 0, h / 2, 0)); g.add(mesh(rbox(w + 0.24, 0.22, d + 0.24, 0.08), trim, 0, h + 0.05, 0)); g.add(mesh(rbox(w + 0.12, 0.3, d + 0.12, 0.05), trim, 0, 0.15, 0));
  const fh = (h - 0.7) / floors, win: THREE.Matrix4[] = [], fr: THREE.Matrix4[] = [], lit: THREE.Matrix4[] = [], R = rng(o.seed ?? 1);
  const face = (len: number, n: number, place: (u: number, y: number) => THREE.Matrix4) => {
    const cw = (len - 0.6) / n; for (let f = 0; f < floors; f++) for (let c = 0; c < n; c++) {
      const u = -len / 2 + 0.3 + cw * (c + 0.5), y = 0.55 + fh * (f + 0.5); if (o.door && f === 0 && Math.abs(u) < cw) continue;
      const m = place(u, y), s = new THREE.Matrix4().makeScale(cw * 0.72, fh * 0.6, 1); (R() < (o.lit ?? 0) ? lit : win).push(m.clone().multiply(s)); fr.push(m.clone().multiply(new THREE.Matrix4().makeTranslation(0, -fh * 0.34, 0.03)).multiply(new THREE.Matrix4().makeScale(cw * 0.84, 0.09, 1)));
    }
  };
  const sc = o.side ?? Math.max(2, Math.round((cols * d) / w));
  face(w, cols, (u, y) => M(u, y, d / 2 + 0.005)); face(w, cols, (u, y) => M(u, y, -d / 2 - 0.005, 0, Math.PI)); face(d, sc, (u, y) => M(w / 2 + 0.005, y, u, 0, Math.PI / 2)); face(d, sc, (u, y) => M(-w / 2 - 0.005, y, u, 0, -Math.PI / 2));
  g.add(inst(rbox(1, 1, 0.06, 0.03, 1), glass(), win), inst(rbox(1, 1, 0.16, 0.03, 1), trim, fr));
  if (lit.length) g.add(inst(rbox(1, 1, 0.06, 0.03, 1), std(0xffd58a, { emissive: 0xffb84d, emissiveIntensity: 1.1 }), lit));
  if (o.door) { g.add(mesh(rbox(1.5, 1.9, 0.12, 0.05), glass(), 0, 1.0, d / 2 + 0.02)); g.add(mesh(rbox(2.1, 0.16, 1.0, 0.05), std(0xe8590c), 0, 2.15, d / 2 + 0.45)); g.add(mesh(rbox(2.0, 0.12, 0.9, 0.04), trim, 0, 0.06, d / 2 + 0.45)); }
  if (o.rail) { const p: THREE.Matrix4[] = []; for (let i = 0; i <= 10; i++) for (const z of [-1, 1]) p.push(M(lerp(-w / 2 + 0.2, w / 2 - 0.2, i / 10), h + 0.4, z * (d / 2 - 0.2))); g.add(inst(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 6), trim, p)); for (const z of [-1, 1]) g.add(mesh(rbox(w - 0.3, 0.07, 0.07, 0.02), trim, 0, h + 0.7, z * (d / 2 - 0.2))); }
  return g;
}
/** 円い館（縦のひれ） */
export function drum(r: number, h: number) {
  const g = new THREE.Group(), trim = std(TRIM); g.add(mesh(new THREE.CylinderGeometry(r * 0.93, r * 0.93, h, 72), glass(), 0, h / 2, 0));
  const fins: THREE.Matrix4[] = [], n = 40; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; fins.push(M(Math.sin(a) * r * 0.95, h / 2, Math.cos(a) * r * 0.95, 0, a)); }
  g.add(inst(rbox(r * 0.075, h, r * 0.1, 0.03, 2), std(WALL), fins));
  g.add(mesh(new THREE.CylinderGeometry(r * 1.08, r * 1.05, 0.34, 72), std(WALL), 0, h + 0.1, 0)); g.add(mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.95, 0.24, 72), trim, 0, h + 0.36, 0)); g.add(mesh(new THREE.CylinderGeometry(r * 1.03, r * 1.06, 0.4, 72), trim, 0, 0.2, 0));
  g.add(mesh(new THREE.CylinderGeometry(r * 0.3, r * 0.32, 0.4, 40), std(WALL), 0, h + 0.6, 0));
  return g;
}
const leafGeo = (far = false) => { const g = new THREE.IcosahedronGeometry(1, far ? 0 : 1); g.scale(1, 0.42, 0.8); return g; };
const leafMat = () => std(0xffffff, { roughness: 0.75, envMapIntensity: 0.3 });
/** 木。葉は小さな粒の集まり */
export function tree(o: { r?: number; trunk?: number; h?: number; seed?: number; leaves?: number; col?: [number, number]; roots?: boolean; far?: boolean } = {}) {
  const r = o.r ?? 1.6, h = o.h ?? 2.2, t = o.trunk ?? 0.2, R = rng(o.seed ?? 3), g = new THREE.Group();
  const pts: THREE.Vector2[] = []; for (let i = 0; i <= 14; i++) { const k = i / 14; pts.push(new THREE.Vector2(t * (1 + 0.55 * Math.pow(1 - k, 5) - 0.18 * k), (h + r * 0.4) * k - 0.12)); }
  const tg = new THREE.LatheGeometry(pts, 36), p = tg.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), low = Math.pow(Math.max(0, 1 - (y + 0.12) / (h * 0.45)), 2.2); const k = 1 + (Math.sin(a * 9 + y * 0.6) * 0.028 + Math.sin(a * 5 - y) * 0.03) + (o.roots ? Math.max(0, Math.sin(a * 5 + 0.6)) * 0.34 * low : 0); p.setXYZ(i, x * k, y, z * k); }
  tg.computeVertexNormals(); g.add(mesh(tg, std(0x7d6250, { roughness: 0.95 })));
  const bl: [number, number, number, number][] = [[0, h + r * 0.75, 0, r]]; for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2 + R() * 0.5; bl.push([Math.cos(a) * r * 0.72, h + r * (0.45 + R() * 0.65), Math.sin(a) * r * 0.72, r * (0.5 + R() * 0.2)]); }
  const c0 = new THREE.Color(o.col?.[0] ?? 0x3f8f3a), c1 = new THREE.Color(o.col?.[1] ?? 0x9bd24f), ms: THREE.Matrix4[] = [], cs: THREE.Color[] = [], n = o.leaves ?? 1500;
  const core = std(0x2f6e30); for (const [x, y, z, q] of bl) g.add(mesh(new THREE.IcosahedronGeometry(q * 0.9, o.far ? 1 : 3), core, x, y, z));
  const top = h + r * 1.7, bot = h - r * 0.1;
  for (let i = 0; i < n; i++) { const b = bl[Math.floor(R() * bl.length)], z = R() * 2 - 1, a = R() * Math.PI * 2, s = Math.sqrt(1 - z * z), v = new THREE.Vector3(s * Math.cos(a), z, s * Math.sin(a));
    const q = b[3] * (0.9 + R() * 0.14), x = b[0] + v.x * q, y = b[1] + v.y * q, zz = b[2] + v.z * q, k = (0.07 + R() * 0.06) * (r > 2.4 ? 0.95 : Math.min(1.25, Math.max(0.9, r / 1.8)));
    ms.push(M(x, y, zz, R() * 1.2 - 0.6 + v.z, R() * 6.3, R() * 1.2 - 0.6 - v.x, k * 1.35, k * 1.35, k * 1.35)); cs.push(c0.clone().lerp(c1, Math.min(1, Math.max(0, (y - bot) / (top - bot) * 0.8 + R() * 0.35 - 0.1)))); }
  g.add(inst(leafGeo(o.far), leafMat(), ms, cs, !o.far)); return g;
}
export function hedge(w: number, h: number, d: number, n: number, seed = 5) {
  const g = new THREE.Group(), R = rng(seed), ms: THREE.Matrix4[] = [], cs: THREE.Color[] = [], c0 = new THREE.Color(0x3b8a3b), c1 = new THREE.Color(0x92cc4c);
  g.add(mesh(rbox(w, h, d, 0.3), std(0x2f6e30), 0, h / 2, 0));
  for (let i = 0; i < n; i++) { const f = R(); let x = (R() - 0.5) * w, y = R() * h, z = (R() < 0.5 ? -1 : 1) * d * 0.5; if (f < 0.36) { y = h; z = (R() - 0.5) * d; } y += (R() - 0.5) * 0.12; const k = 0.075 + R() * 0.06; ms.push(M(x, y, z + (R() - 0.5) * 0.12, R() * 6, R() * 6, R() * 6, k * 1.3, k * 1.3, k * 1.3)); cs.push(c0.clone().lerp(c1, Math.min(1, (y / h) * 0.75 + R() * 0.3))); }
  g.add(inst(leafGeo(), leafMat(), ms, cs)); return g;
}
export type HFn = (x: number, z: number) => number;
export function ground(hf: HFn, paint: (x: number, z: number, c: THREE.Color) => void, size = 170, seg = 200) {
  const g = new THREE.PlaneGeometry(size, size, seg, seg); g.rotateX(-Math.PI / 2); const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  // 中央ほど細かく
  for (let i = 0; i < p.count; i++) { let x = p.getX(i) / (size / 2), z = p.getZ(i) / (size / 2); x = Math.sign(x) * Math.pow(Math.abs(x), 1.9) * size / 2; z = Math.sign(z) * Math.pow(Math.abs(z), 1.9) * size / 2; p.setXYZ(i, x, hf(x, z), z); c.setHex(0x8fcf5c); paint(x, z, c); col.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals(); return mesh(g, std(0xffffff, { vertexColors: true, roughness: 0.95 }), 0, 0, 0, false);
}
export const windU = { value: 0 };
export function grass(hf: HFn, n: number, area: (R: () => number) => [number, number], ok: (x: number, z: number) => boolean, seed = 9, size = 1) {
  const R = rng(seed), g = new THREE.ConeGeometry(0.02, 0.2, 3, 2, true); g.translate(0, 0.1, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 0.2; p.setZ(i, p.getZ(i) + y * y * 0.06); }
  const nn = g.attributes.normal, cc = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { nn.setXYZ(i, 0, 1, 0); const k = lerp(0.62, 1.12, p.getY(i) / 0.2); cc.set([k, k, k * 0.95], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(cc, 3));
  const ms: THREE.Matrix4[] = [], cs: THREE.Color[] = [], c0 = new THREE.Color(0x7cc24d), c1 = new THREE.Color(0xb7e070);
  for (let i = 0; i < n * 3 && ms.length < n; i++) { const [x, z] = area(R); if (!ok(x, z)) continue; const s = (0.6 + R() * 0.75) * size; ms.push(M(x, hf(x, z) - 0.01, z, (R() - 0.5) * 0.5, R() * 6.3, (R() - 0.5) * 0.5, s * 1.2, s, s)); cs.push(c0.clone().lerp(c1, R())); }
  const m = std(0xffffff, { vertexColors: true, roughness: 0.9, envMapIntensity: 0.1 });
  m.onBeforeCompile = (s) => { s.uniforms.uW = windU; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat k=position.y*position.y*1.1; vec3 ip=instanceMatrix[3].xyz; transformed.x+=k*sin(uW*.07+ip.x*.9+ip.z*.6);'); };
  return inst(g, m, ms, cs, false);
}
export function flowers(hf: HFn, n: number, area: (R: () => number) => [number, number], ok: (x: number, z: number) => boolean, seed = 21) {
  const R = rng(seed), petals = [...Array(5)].map((_, i) => { const g = new THREE.SphereGeometry(0.034, 8, 6); g.scale(1, 0.45, 1); g.translate(Math.cos(i * 1.2566) * 0.042, 0, Math.sin(i * 1.2566) * 0.042); return g; }), g = mergeGeometries(petals)!, a: THREE.Matrix4[] = [], b: THREE.Matrix4[] = [], cs: THREE.Color[] = [];
  const pal = [0xffffff, 0xffe27a, 0xffc4d6].map((c) => new THREE.Color(c));
  for (let i = 0; i < n * 4 && a.length < n; i++) { const [x, z] = area(R); if (!ok(x, z)) continue; const m = M(x, hf(x, z) + 0.17 + R() * 0.07, z, (R() - 0.5) * 0.7 + 0.25, R() * 6, (R() - 0.5) * 0.5); a.push(m); b.push(m.clone().multiply(M(0, 0.012, 0))); cs.push(pal[Math.floor(R() * 3)]); }
  const o = new THREE.Group(); o.add(inst(g, std(0xffffff), a, cs), inst(new THREE.SphereGeometry(0.027, 8, 6), std(0xffb01f), b)); return o;
}
export function cloud(seed: number, s: number) {
  const R = rng(seed), g = new THREE.Group(), m = std(0xffffff, { roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.28, fog: false }); const n = 9;
  for (let i = 0; i < n; i++) { const k = i / (n - 1) - 0.5, q = (0.55 + R() * 0.5) * (1 - Math.abs(k) * 1.05) * s; const o = mesh(new THREE.IcosahedronGeometry(q, 4), m, k * 4.4 * s, q * 0.55 + R() * 0.2 * s, (R() - 0.5) * s, false); o.scale.y = 0.85; o.receiveShadow = false; g.add(o); } return g;
}
export class Duck {
  root = new THREE.Group(); head = new THREE.Group(); lids: THREE.Mesh[] = [];
  constructor() {
    const br = std(0x9a6b46, { roughness: 0.7 }), pts = [[0, 0], [0.32, 0.03], [0.46, 0.16], [0.44, 0.3], [0.28, 0.42], [0, 0.46]].map((p) => new THREE.Vector2(...(p as [number, number])));
    const b = mesh(new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(24), 36), br); b.scale.set(0.82, 1, 1.35); this.root.add(b);
    const tail = mesh(new THREE.ConeGeometry(0.17, 0.42, 16), std(0xf3ece0), 0, 0.36, -0.62); tail.rotation.x = -1.0; this.root.add(tail);
    for (const s of [-1, 1]) { const w = mesh(new THREE.SphereGeometry(0.3, 24, 16), std(0x7c5336), s * 0.3, 0.27, -0.06); w.scale.set(0.35, 0.6, 1.25); this.root.add(w); }
    const gr = new THREE.MeshPhysicalMaterial({ color: 0x1f8a55, roughness: 0.3, clearcoat: 0.8, envMapIntensity: 0.8 });
    this.root.add(mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.34, 24), gr, 0, 0.52, 0.36)); this.root.add(mesh(new THREE.TorusGeometry(0.17, 0.035, 10, 28).rotateX(Math.PI / 2), std(0xffffff), 0, 0.43, 0.36));
    this.head.position.set(0, 0.76, 0.38); this.head.add(mesh(new THREE.SphereGeometry(0.235, 32, 24), gr)); const bk = mesh(new THREE.SphereGeometry(0.13, 20, 14), std(0xffa928, { roughness: 0.5 }), 0, -0.05, 0.27); bk.scale.set(0.95, 0.38, 1.25); this.head.add(bk);
    const ink = new THREE.MeshPhysicalMaterial({ color: 0x15131f, roughness: 0.2, clearcoat: 1 }); for (const s of [-1, 1]) { const e = mesh(new THREE.SphereGeometry(0.042, 14, 10), ink, s * 0.135, 0.055, 0.178); this.lids.push(e); this.head.add(e); }
    this.root.add(this.head);
  }
}
/** 立体の「YO!」 */
export function yoLetters(color = 0xe87400) {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 0.8 }); const r = 0.15, L: THREE.Group[] = [];
  const cap = (x0: number, y0: number, x1: number, y1: number) => { const v = new THREE.Vector2(x1 - x0, y1 - y0), o = mesh(new THREE.CapsuleGeometry(r, v.length(), 10, 24), m, (x0 + x1) / 2, (y0 + y1) / 2, 0); o.rotation.z = Math.atan2(v.y, v.x) - Math.PI / 2; return o; };
  const y = new THREE.Group(); y.add(cap(-0.3, 0.75, 0, 0.35), cap(0.3, 0.75, 0, 0.35), cap(0, 0.35, 0, -0.05)); const o = new THREE.Group(); const t = mesh(new THREE.TorusGeometry(0.33, r, 24, 48), m, 0, 0.35, 0); t.scale.set(0.95, 1.18, 1); o.add(t); const e = new THREE.Group(); e.add(cap(0, 0.75, 0, 0.32), mesh(new THREE.SphereGeometry(r * 1.08, 24, 18), m, 0, -0.06, 0));
  y.position.x = -0.85; o.position.x = 0.05; e.position.x = 0.8; L.push(y, o, e); const g = new THREE.Group(); g.add(y, o, e); return { g, L };
}
/** スマホ。画面は Canvas に描いて貼る */
export class Phone {
  root = new THREE.Group(); cv: HTMLCanvasElement; tx: THREE.CanvasTexture; ctx: CanvasRenderingContext2D; screen: THREE.Mesh; key = '';
  constructor(w: number, h: number, pw = 900, o: { glow?: number; color?: number; exact?: { ex: number; warm: number } } = {}) {
    const c = (this.cv = document.createElement('canvas')); c.width = pw; c.height = Math.round((pw * h) / w); this.ctx = c.getContext('2d')!; this.tx = new THREE.CanvasTexture(c); this.tx.colorSpace = THREE.SRGBColorSpace; this.tx.anisotropy = 8;
    const t = w * 0.075, b = w * 0.045; const sh = new THREE.Shape(), rr = (s: any, W: number, H: number, r: number) => { const x = -W / 2, y = -H / 2; s.moveTo(x + r, y); s.lineTo(x + W - r, y); s.quadraticCurveTo(x + W, y, x + W, y + r); s.lineTo(x + W, y + H - r); s.quadraticCurveTo(x + W, y + H, x + W - r, y + H); s.lineTo(x + r, y + H); s.quadraticCurveTo(x, y + H, x, y + H - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); };
    rr(sh, w + b * 2, h + b * 2, w * 0.14); const bg = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: true, bevelSize: 0.03 * w / 3, bevelThickness: 0.03 * w / 3, bevelSegments: 4, curveSegments: 20 });
    this.root.add(mesh(bg, new THREE.MeshPhysicalMaterial({ color: 0x17140f, roughness: 0.3, clearcoat: 0.8, envMapIntensity: 0.7 }), 0, 0, -t));
    const s2 = new THREE.Shape(); rr(s2, w, h, w * 0.1); const g = new THREE.ShapeGeometry(s2, 20), p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
    this.screen = mesh(g, new THREE.MeshStandardMaterial({ color: o.color ?? 0x8c8c8c, map: this.tx, emissive: 0xffffff, emissiveMap: this.tx, emissiveIntensity: o.glow ?? 0.56, roughness: 0.35, envMapIntensity: 0.12 }), 0, 0, 0.034 * w / 3 + 0.002, false); this.root.add(this.screen);
    // exact：仕上げの色づけ（accum.ts の最後の計算）を先に打ち消し、貼った画像の色のまま見せる
    if (o.exact) { const m = this.screen.material as THREE.MeshStandardMaterial, { ex, warm } = o.exact; m.color.set(0x000000); m.envMapIntensity = 0.05; m.emissiveIntensity = 1; const T = [1 + 0.05 * warm, 1, 1 - 0.1 * warm].map((v) => (v * ex).toFixed(4)).join(',');
      m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 e = pow(clamp(totalEmissiveRadiance, 0., 1.), vec3(1. / 2.2)), y = e; for (int i = 0; i < 4; i++) y -= (mix(y, y * y * (3. - 2. * y), .22) - e) / (.78 + 1.32 * y * (1. - y));
          e = pow(max(y, 0.), vec3(2.2)) * .84; float l = dot(e, vec3(.2126, .7152, .0722)); e = max(vec3(l) + (e - l) / 1.1, 0.);
          float p = max(e.r, max(e.g, e.b)); if (p > .72) e *= (.0784 / (1. - p) + .44) / p; float n = min(e.r, min(e.g, e.b)); e += n < .04 ? sqrt(n / 6.25) - n : .04; totalEmissiveRadiance = e / vec3(${T}); }`).replace('#include <opaque_fragment>', 'outgoingLight = totalEmissiveRadiance;\n#include <opaque_fragment>'); }; }
  }
  draw(key: string, fn: (x: CanvasRenderingContext2D, w: number, h: number) => void) { if (key === this.key) return; this.key = key; this.ctx.save(); fn(this.ctx, this.cv.width, this.cv.height); this.ctx.restore(); this.tx.needsUpdate = true; }
}
