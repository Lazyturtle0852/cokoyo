// 実寸のSFC。形と位置は COKOYO の地図と同じ campusMapData.ts（© OpenStreetMap contributors）から起こす。
// 絵の中の 1 ＝ 実際の 2メートル。東が +x、北が -z。館の位置・向き・大きさは動かさない。階数や窓は公開写真で確かめた範囲、残りは推定（建物の根拠.md）
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BETA_SHAPES, BUILDING_SHAPES as B, GROUND_SHAPES, OTHER_SHAPES, PARKING_SHAPES, POND_SHAPE, RING_ROAD, WALKS } from '../../../../src/field/campusMapData';
import { inst, mesh, rbox, std } from '../engine/props';
import { clamp, lerp, rng, smooth } from '../engine/util';

type P2 = [number, number]; export const U = 2;
/** 地図（m：東, 北）→ 絵の座標 */
export const X = (e: number) => e / U, Z = (n: number) => -n / U;
const area2 = (p: P2[]) => p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y; }, 0);
const ccw = (p: P2[]) => (area2(p) > 0 ? p : [...p].reverse());
export const inside = (p: P2[], x: number, y: number) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [d, e] = p[j]; if (b > y !== e > y && x < ((d - a) * (y - b)) / (e - b) + a) c = !c; } return c; };
const segD = (x: number, y: number, a: P2, b: P2) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t); };
const lineD = (p: P2[], x: number, y: number, close = false) => { let m = 1e9; for (let i = 0; i < p.length - (close ? 0 : 1); i++) m = Math.min(m, segD(x, y, p[i], p[(i + 1) % p.length])); return m; };
export const pondD = (e: number, n: number) => (inside(POND_SHAPE, e, n) ? -1 : 1) * lineD(POND_SHAPE, e, n, true);
export const WATER = -4.3; // 広場から見た池の水面（m・推定）
/** 地面の高さ（m）。池のまわりと東の大階段の下だけ低い（高低差は写真からの推定） */
export function heightM(e: number, n: number) { const d = pondD(e, n), bowl = d < 0 ? -4.4 - 1.3 * smooth(-d / 7) : -4.4 * (1 - smooth(d / 21)) ; const st = e > 238.5 && e < 262 && n > 95.5 && n < 111.5 ? 1.1 * Math.min(1, (e - 238.5) / 3) : 0; return Math.min(bowl, 0) - 4 * smooth((e - 238) / 24) - st; }
export const hf = (x: number, z: number) => heightM(x * U, -z * U) / U;

const WALL = 0xeeebe3, TRIM = 0xcfccc4, ROOF = 0x9c9a94;
const M4 = (x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));
interface Edge { a: P2; b: P2; len: number; ry: number; nx: number; ny: number; at(u: number, out?: number): P2 }
const edges = (p: P2[]): Edge[] => ccw(p).map((a, i, q) => { const b = q[(i + 1) % q.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]), tx = (b[0] - a[0]) / len, ty = (b[1] - a[1]) / len, nx = ty, ny = -tx; return { a, b, len, nx, ny, ry: Math.atan2(nx, -ny), at: (u, out = 0) => [a[0] + tx * u + nx * out, a[1] + ty * u + ny * out] as P2 }; });
/** 向き：E=東面 など（法線がいちばん近い方角） */
const side = (e: Edge) => (Math.abs(e.nx) > Math.abs(e.ny) ? (e.nx > 0 ? 'E' : 'W') : e.ny > 0 ? 'N' : 'S');

class Part {
  g = new THREE.Group(); glass: THREE.Matrix4[] = []; trim: THREE.Matrix4[] = []; wall: THREE.Matrix4[] = []; dark: THREE.Matrix4[] = []; col: THREE.Matrix4[] = [];
  constructor(public base = 0, public wallC = WALL) {}
  solid(p: P2[], y0: number, y1: number, color = this.wallC, bevel = 0.05, o: any = {}) { const s = new THREE.Shape(ccw(p).map(([x, y]) => new THREE.Vector2(x / U, y / U))), g = new THREE.ExtrudeGeometry(s, { depth: (y1 - y0) / U - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2 }); g.rotateX(-Math.PI / 2); const m = mesh(g, std(color, o), 0, (this.base + y0) / U + bevel, 0); this.g.add(m); return m; }
  box(list: THREE.Matrix4[], e: Edge, u: number, y: number, w: number, h: number, d: number, out = 0) { const [x, n] = e.at(u, out); list.push(M4(x / U, (this.base + y) / U, -n / U, e.ry, w / U, h / U, d / U)); }
  /** 窓を並べる（w幅・h高さ・y下端。単位m） */
  wins(e: Edge, y: number, h: number, w: number, gap: number, o: { from?: number; to?: number; frame?: boolean; mull?: number } = {}) { const a = o.from ?? 1, L = (o.to ?? e.len - 1) - a; if (L < w) return; const n = Math.max(1, Math.floor((L + gap) / (w + gap))), g = n > 1 ? (L - n * w) / (n - 1) : 0, s = n > 1 ? 0 : (L - w) / 2; for (let i = 0; i < n; i++) { const u = a + s + w / 2 + i * (w + g); this.box(this.dark, e, u, y + h / 2, w + 0.16, h + 0.16, 0.1, 0); this.box(this.glass, e, u, y + h / 2, w, h, 0.12, 0.02); if (o.frame !== false) this.box(this.trim, e, u, y - 0.08, w + 0.4, 0.16, 0.36, 0.1); for (let k = 1; k <= (o.mull ?? 0); k++) this.box(this.trim, e, u - w / 2 + (w * k) / ((o.mull ?? 0) + 1), y + h / 2, 0.09, h, 0.12, 0.06); } }
  done() { for (const [l, m, r] of [[this.glass, new THREE.MeshPhysicalMaterial({ color: 0x53697f, roughness: 0.12, metalness: 0.1, envMapIntensity: 1.1, clearcoat: 1 }), 0.01], [this.trim, std(TRIM), 0.04], [this.wall, std(this.wallC), 0.03], [this.dark, std(0x8b8d92), 0.02]] as const) if (l.length) this.g.add(inst(rbox(1, 1, 1, r, 1), m, l as any)); if (this.col.length) this.g.add(inst(new THREE.CylinderGeometry(0.5, 0.5, 1, 28), std(this.wallC), this.col)); return this.g; }
}
/** 多角形を内側へ寄せる（m） */
const inset = (p: P2[], d: number) => { const q = ccw(p), c = q.reduce((s, v) => [s[0] + v[0] / q.length, s[1] + v[1] / q.length], [0, 0]); return q.map((v, i) => { const a = q[(i + q.length - 1) % q.length], b = q[(i + 1) % q.length], u1 = [v[0] - a[0], v[1] - a[1]], u2 = [b[0] - v[0], b[1] - v[1]], l1 = Math.hypot(u1[0], u1[1]), l2 = Math.hypot(u2[0], u2[1]), n1 = [-u1[1] / l1, u1[0] / l1], n2 = [-u2[1] / l2, u2[0] / l2], k = 1 + n1[0] * n2[0] + n1[1] * n2[1]; void c; return [v[0] + ((n1[0] + n2[0]) / Math.max(k, 0.3)) * d, v[1] + ((n1[1] + n2[1]) / Math.max(k, 0.3)) * d] as P2; }); };
/** 主な4つの角を取り出す（つなぎの小さな出っぱりを除く） */
const mainQuad = (p: P2[]) => p.filter((v, i) => { const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length], c = ((v[0] - a[0]) * (b[1] - v[1]) - (v[1] - a[1]) * (b[0] - v[0])) / (Math.hypot(v[0] - a[0], v[1] - a[1]) * Math.hypot(b[0] - v[0], b[1] - v[1])); return Math.abs(c) > 0.5; });

/** κ・ε・ι・ο・λ：西の5階建て＋東の2階建て（東側は柱で持ち上がる）。写真：Keiosfc-keio.jpg（ο館）、空撮 */
function twin(low: P2[], tower: P2[], link: P2[]) {
  const T = new Part(), L = new Part(), K = new Part();
  const tq = mainQuad(tower); T.solid(tq, -1, 14.4); T.solid(inset(tq, 1.4), 14.4, 17); T.solid(inset(tq, -0.5), 17, 17.45, 0xe2dfd7);
  const c = tq.reduce((s, v) => [s[0] + v[0] / tq.length, s[1] + v[1] / tq.length], [0, 0]); T.solid([[c[0] - 5, c[1] - 3], [c[0] + 1, c[1] - 3], [c[0] + 1, c[1] + 3], [c[0] - 5, c[1] + 3]], 17.4, 19.4); T.g.add(mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.1, 28), std(WALL), (c[0] + 5) / U, 9.2, -c[1] / U));
  for (const e of edges(tq)) { const s = side(e); for (let f = 0; f < 4; f++) { const y = 1 + f * 3.4; if (s === 'E' || s === 'W') { const n = 5, w = (e.len - 5) / n; for (let i = 0; i < n; i++) { const u = 2.5 + w * (i + 0.5); T.box(T.dark, e, u, y + 1.4, w - 0.5, 2.5, 0.1, 0); T.box(T.glass, e, u, y + 1.4, w - 0.8, 1.9, 0.14, 0.02); for (const k of [-1, 1]) T.box(T.wall, e, u + (k * (w - 0.35)) / 2, y + 1.45, 0.4, 3, 0.7, 0.28); T.box(T.wall, e, u, y - 0.05, w, 0.4, 0.8, 0.3); } T.box(T.wall, e, e.len / 2, 14.2, e.len - 0.1, 0.5, 0.8, 0.3); } else T.wins(e, y + 0.9, 1.2, 0.9, 4.2, { frame: false, from: 3, to: e.len - 3 }); } }
  for (const e of edges(inset(tq, 1.4))) T.wins(e, 14.9, 1.5, 2.6, 0.35, { frame: false });
  // 低い棟
  const q = mainQuad(low), es = edges(q), E = es.find((e) => side(e) === 'E')!, body = q.map((v) => v) as P2[]; const back = (v: P2) => { const onE = segD(v[0], v[1], E.a, E.b) < 0.5; return onE ? ([v[0] - E.nx * 4.4, v[1] - E.ny * 4.4] as P2) : v; };
  L.solid(body.map(back), -1, 4); L.solid(q, 3.7, 8.2); for (let i = 0; i < 5; i++) { const [x, n] = E.at(1.2 + ((E.len - 2.4) * i) / 4, -1.1); L.col.push(M4(x / U, 0.85, -n / U, 0, 0.52, 2.1, 0.52)); }
  for (const e of es) { const s = side(e); if (s === 'E') { L.box(L.dark, e, e.len * 0.72, 6, 5, 2.2, 0.1); L.box(L.glass, e, e.len * 0.72, 6, 4.8, 2, 0.14, 0.02); L.wins(e, 5, 2, 7, 1, { from: 1.5, to: e.len * 0.55, mull: 4 }); for (const y of [5.5, 6]) L.box(L.trim, e, e.len * 0.72, y, 4.8, 0.08, 0.08, 0.15); }
    else { const w0 = s === 'N' ? 0.52 : 0.14, N = s === 'N' || s === 'S'; if (N) { L.wins(e, 5, 2, 7.2, 1, { from: e.len * w0, to: e.len * (w0 + 0.36), mull: 3 }); L.wins(e, 5.2, 1.7, 1.7, 1, { from: e.len * (s === 'N' ? 0.38 : 0.54), to: e.len * (s === 'N' ? 0.47 : 0.63) }); L.wins(e, 0.9, 2.3, 1.2, 1.3, { from: s === 'N' ? 2 : e.len * 0.62, to: s === 'N' ? e.len * 0.36 : e.len - 1.6 }); } else L.wins(e, 5.2, 1.7, 1.7, 3.4, { from: 4, to: e.len - 4 }); }
    L.box(L.dark, e, e.len / 2, 3.86, e.len - 0.2, 0.07, 0.03, 0.01); for (let u = 5.6; u < e.len - 2; u += 5.6) L.box(L.dark, e, u, 6, 0.07, 4, 0.03, 0.005); L.box(L.trim, e, e.len / 2, 8.2, e.len, 0.2, 0.3, 0.02);
    for (let u = 0.7; u < e.len; u += 1.4) for (const y of [4.6, 7.5]) L.box(L.dark, e, u, y, 0.09, 0.09, 0.02, 0.005); } // 打ち放しの穴（写真）
  const m = es.find((e) => side(e) === 'S')!, cc = q.reduce((s, v) => [s[0] + v[0] / q.length, s[1] + v[1] / q.length], [0, 0]); const sky = new THREE.CylinderGeometry(3.6, 3.6, 5.2, 40, 1, false, -0.75, 1.5); sky.rotateZ(Math.PI / 2); sky.rotateX(-Math.PI / 2); const dome = mesh(new THREE.CylinderGeometry(4, 4, 6, 48).rotateZ(Math.PI / 2).scale(1, 0.32, 1), std(0xdfe3e6, { roughness: 0.5 }), cc[0] / U, 4.05, -cc[1] / U); dome.rotation.y = m.ry; void sky; L.g.add(dome);
  K.solid(link, 3, 11); for (const e of edges(link)) if (side(e) === 'S' || side(e) === 'N') for (let f = 0; f < 2; f++) K.wins(e, 4.3 + f * 3.4, 1.7, 2.2, 0.4, { frame: false, from: 0.5, to: e.len - 0.5 });
  return { tower: T.done(), low: L.done(), link: K.done() };
}
/** 四角い館（窓は推定） */
function plain(p: P2[], h: number, floors: number, base = 0, o: { win?: [number, number, number]; color?: number; band?: boolean } = {}) { const T = new Part(base, o.color ?? WALL), fh = h / floors, [w, wh, g] = o.win ?? [2.2, 1.5, 1.6]; T.solid(p, -5, h); for (const e of edges(p)) { if (e.len < 4) continue; for (let f = 0; f < floors; f++) T.wins(e, f * fh + fh * 0.32, Math.min(wh, fh * 0.55), w, g, { frame: !o.band }); T.box(T.trim, e, e.len / 2, h, e.len, 0.24, 0.4, 0.05); } return T; }

export class Campus {
  g = new THREE.Group(); parts: Record<string, THREE.Object3D> = {}; water: THREE.Mesh; trees: { e: number; n: number; s: number }[] = [];
  constructor() {
    const add = (k: string, o: THREE.Object3D) => { this.parts[k] = o; this.g.add(o); };
    for (const [k, nl] of [['kappa', 6], ['epsilon', 6], ['iota', 6], ['omicron', 6], ['lambda', 7]] as [keyof typeof B, number][]) { const p = B[k] as P2[], low = p.slice(0, nl), tw = p.slice(nl), t = twin(low, tw, [p[nl - 1], p[nl], p[p.length - 1], p[0]]); add(k + 'Low', t.low); add(k + 'Tower', t.tower); add(k + 'Link', t.link); }
    { const D = plain(B.delta as P2[], 7.5, 2, 0, { win: [3, 1.6, 0.4] }); add('delta', D.done()); }
    { const p = B.tau as P2[], T = plain(p, 13, 4, 0, { win: [2, 1.7, 0.5], band: true }); T.solid(inset(p, -0.8), 13, 13.5, 0xe2dfd7); const d = mesh(new THREE.SphereGeometry(4.6, 40, 20, 0, 6.3, 0, 1.4), std(0xd9dde0, { roughness: 0.5 }), X(24), 6.7, Z(228)); d.scale.y = 0.35; T.g.add(d); add('tau', T.done()); }
    // μ館（メディアセンター）：1階は柱の並び、2階は張り出し、屋上に箱
    { const p = B.mu as P2[], T = new Part(); T.solid(inset(p, 3), -2, 4.6); T.solid(p, 4.4, 10); T.solid(inset(p, -0.6), 10, 10.5, 0xe2dfd7); T.solid(inset(p, 6), 10.4, 13); for (const e of edges(p)) { const n = Math.round(e.len / 6); for (let i = 0; i <= n; i++) T.box(T.wall, e, 0.7 + ((e.len - 1.4) * i) / n, 2, 1, 5, 1.5, -0.8); T.wins(e, 5.9, 2.6, 4.6, 0.9, { mull: 2 }); } for (const e of edges(inset(p, 3))) T.wins(e, 0.6, 3.2, 4.8, 0.6, { frame: false, mull: 2 }); add('mu', T.done()); }
    // Ω館：円筒（縦長の窓が2段）＋ひれの並ぶホール。写真：Keiosfc-omega(east).jpg、大学公式サイト
    { const p = B.omega as P2[], c: P2 = [214, 52.3], R = 12, T = new Part(); T.g.add(mesh(new THREE.CylinderGeometry(R / U, R / U, 17 / U, 128), std(WALL), X(c[0]), 11.6 / U / 2 + 0.6, Z(c[1]))); const top = mesh(new THREE.CylinderGeometry((R - 0.7) / U, (R + 0.02) / U, 0.55, 128), std(0xd5d3cd), X(c[0]), 7.9, Z(c[1])); T.g.add(top);
      const wn = 14; for (let i = 0; i < wn; i++) { const a = lerp(-2.35, 0.55, i / (wn - 1)), s = Math.sin(a), k = Math.cos(a), x = c[0] + s * R, n = c[1] - k * R; for (const y of [3.4, 9.2]) { T.dark.push(M4(X(x - s * 0.02), (y + 2.3) / U, Z(n + k * 0.02), a, 0.98 / U, 4.9 / U, 0.1)); T.glass.push(M4(X(x + s * 0.05), (y + 2.3) / U, Z(n - k * 0.05), a, 0.6 / U, 4.5 / U, 0.05)); } }
      const hall: P2[] = [[195.3, 68.3], [201.8, 100.5], [231, 94.7], [224.5, 62.5]]; T.solid([[196.5, 64], [202.5, 98], [227.5, 93], [221.5, 60]], -5, 9); T.solid(hall, 8.6, 11.4); for (const e of edges(hall)) { const s = side(e); if (s === 'S') continue; const n = Math.round(e.len / 1.9); for (let i = 0; i <= n; i++) T.box(T.wall, e, 0.4 + ((e.len - 0.8) * i) / n, 4, 0.42, 13, 1.6, -0.7); T.box(T.glass, e, e.len / 2, 4.6, e.len - 1, 8.4, 0.1, -1.7); }
      T.solid([[199, 63.5], [203.5, 62.5], [205.2, 70], [200.5, 71]], -5, 15, 0xd9d8d2); void p; add('omega', T.done()); }
    // α館：南はひれの並ぶ低い棟、北は高い棟（空撮）
    { const T = new Part(), low: P2[] = [[204.6, 114.7], [208.9, 138.2], [238.6, 132.1], [234, 108.6]], hi: P2[] = [[222, 138], [226, 165.2], [248.8, 160.3], [244.4, 133]]; T.solid(inset(low, 1.6), -5, 8.6); T.solid(low, 8.4, 11); for (const e of edges(low)) { const n = Math.round(e.len / 2.1); for (let i = 0; i <= n; i++) T.box(T.wall, e, 0.4 + ((e.len - 0.8) * i) / n, 3.9, 0.44, 13, 1.5, -0.7); T.box(T.glass, e, e.len / 2, 4.4, e.len - 2, 8, 0.1, -1.55); } T.solid([[208.9, 138.2], [214.3, 160], [216.3, 159.6], [224.5, 158], [221, 136]], -2, 9); T.solid(hi, -5, 18.4); T.solid(inset(hi, 5), 18.4, 20.5); for (const e of edges(hi)) for (let f = 0; f < 5; f++) T.wins(e, 1.4 + f * 3.4, 1.4, 1.1, 1.9, { frame: false }); add('alpha', T.done()); }
    { const p = B.theta as P2[], T = plain(p, 9.5, 2, 0, { win: [2, 2, 2.4] }); T.solid(inset(p, 5), 9.4, 12.5); const f = mesh(new THREE.CylinderGeometry(6, 6, 0.6, 48, 1, false, 0, Math.PI), std(0xf4f4f2), X(192), 6.4, Z(193)); f.rotation.set(0.32, 0, 0); T.g.add(f); add('theta', T.done()); }
    { const T = plain(B.sigma as P2[], 7.6, 2, 0, { win: [3.4, 1.7, 0.9] }); T.solid([[47, 14], [59, 13.2], [60, 27], [47.6, 28]], 7.5, 11); T.solid([[45, -20], [58, -21], [58.4, -8], [45.6, -8]], 7.5, 10.4); add('sigma', T.done()); }
    // 学生ラウンジ：平屋に四角い小さな塔。写真：大学公式サイト（鴨池ごしの1枚）
    { const p = B.lounge as P2[], T = new Part(); T.solid(inset(p, 2.2), -3, 3.4); T.solid(p, 3.3, 4.5); for (const e of edges(inset(p, 2.2))) T.wins(e, 0.3, 2.6, 3, 0.3, { frame: false, mull: 1 }); for (const e of edges(p)) for (let u = 1; u < e.len; u += 4.6) { const [x, n] = e.at(u, -0.8); T.col.push(M4(X(x), 0.55, Z(n), 0, 0.3, 2.4, 0.3)); } T.solid([[170, 44], [178, 42.4], [179.6, 50.4], [171.6, 52]], 4.4, 8.4); add('lounge', T.done()); }
    { const p = B.gamma as P2[], T = plain(p, 8, 1, 0, { win: [4, 2, 2] }), q = p.reduce((s, v) => [s[0] + v[0] / 4, s[1] + v[1] / 4], [0, 0]), r = mesh(new THREE.CylinderGeometry(19.5 / U, 19.5 / U, 55 / U, 64).rotateZ(Math.PI / 2).scale(1, 0.34, 1), std(0xc9ced2, { roughness: 0.45, metalness: 0.2 }), X(q[0]), 4, Z(q[1])); r.rotation.y = Math.atan2(-11.3, 54.3) * -1; r.rotation.y = -Math.atan2(-(352.6 - 363.9), 0) * 0 + Math.atan2(-11.3, 54.3); T.g.add(r); add('gamma', T.done()); }
    add('zeta', plain(B.zeta as P2[], 9, 3).done());
    OTHER_SHAPES.forEach((p, i) => add('other' + i, plain(p, area2(ccw(p)) / 2 < 70 ? 3.4 : i > 18 ? 9 : 5.5, area2(ccw(p)) / 2 < 70 ? 1 : i > 18 ? 3 : 2, heightM(...p[0])).done()));
    BETA_SHAPES.forEach((s, i) => add('beta' + i, plain(s.pts, 5, 1, heightM(...s.pts[0]), { color: i % 2 ? 0xe9e2d2 : 0xc9a57c, win: [2.4, 2.2, 1.6] }).done()));
    this.ground(); this.stairs(); this.woods();
    const w = new THREE.Shape(POND_SHAPE.map(([x, y]) => new THREE.Vector2(x / U, y / U))); const cx = 163 / U, cy = -4 / U; const wg = new THREE.ShapeGeometry(w, 4); wg.translate(-cx, -cy, 0); wg.scale(1.03, 1.05, 1); wg.translate(cx, cy, 0); wg.rotateX(-Math.PI / 2);
    const wm = new THREE.MeshPhysicalMaterial({ color: 0x5fb0cf, roughness: 0.08, clearcoat: 1, envMapIntensity: 0.9 }); this.water = mesh(wg, wm, 0, WATER / U, 0, false); this.g.add(this.water);
  }
  private ground() {
    const E0 = -170, N0 = -210, SZ = 680, PX = 4096, k = PX / SZ, c = document.createElement('canvas'); c.width = c.height = PX; const x = c.getContext('2d')!; const path = (p: readonly P2[], close = true) => { x.beginPath(); p.forEach(([e, n], i) => (i ? x.lineTo : x.moveTo).call(x, (e - E0) * k, PX - (n - N0) * k)); if (close) x.closePath(); };
    x.fillStyle = '#a3c686'; x.fillRect(0, 0, PX, PX); const R = rng(4); for (let i = 0; i < 5000; i++) { x.fillStyle = R() < 0.5 ? 'rgba(140,185,110,.10)' : 'rgba(190,215,150,.12)'; x.beginPath(); x.arc(R() * PX, R() * PX, (4 + R() * 16) * k * 0.6, 0, 7); x.fill(); }
    x.lineCap = x.lineJoin = 'round'; const line = (p: readonly P2[], w: number, col: string, close = false) => { path(p, close); x.lineWidth = w * k; x.strokeStyle = col; x.stroke(); };
    for (const g of GROUND_SHAPES) { path(g.pts); x.fillStyle = '#cdb98d'; x.fill(); }
    for (const p of PARKING_SHAPES) { path(p); x.fillStyle = '#b9b7b1'; x.fill(); }
    // 広場（Ω・α・μ・Θの間）と、館の並びの間の舗装
    for (const p of [[[126, 82], [146, 78], [197, 55], [202, 101], [204, 114], [211, 160], [219, 175], [205, 178], [202, 172], [160, 182], [134, 186], [124, 128]], [[74, 38], [106, 31], [118, 44], [124, 86], [137, 176], [150, 189], [98, 200]]] as P2[][]) { path(p); x.fillStyle = '#d6cbb4'; x.fill(); }
    WALKS.forEach((p) => line(p, 3.4, '#ddd2b8')); line(RING_ROAD, 9, '#dcd6c6'); line(RING_ROAD, 7.6, '#9a9a9c'); x.setLineDash([3 * k, 4 * k]); line(RING_ROAD, 0.18, '#f4f2ea'); x.setLineDash([]);
    path(POND_SHAPE); x.fillStyle = '#5c9a6a'; x.fill(); line(POND_SHAPE, 2.4, '#74a860', true);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8;
    const g = new THREE.PlaneGeometry(SZ / U, SZ / U, 340, 340); g.rotateX(-Math.PI / 2); g.translate((E0 + SZ / 2) / U, 0, -(N0 + SZ / 2) / U); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, hf(p.getX(i), p.getZ(i))); g.computeVertexNormals(); this.g.add(mesh(g, std(0xffffff, { map: tx, roughness: 0.95 }), 0, 0, 0, false));
    const far = mesh(new THREE.CircleGeometry(900, 64).rotateX(-Math.PI / 2), std(0x93bd72), 85, -3.2, -65, false); this.g.add(far);
  }
  /** 東の大階段（位置は地図の歩道、段の数は推定） */
  private stairs() { const ms: THREE.Matrix4[] = [], n = 16; for (let i = 0; i < n; i++) { const e = 239 + (i / n) * 22, y = -(4 * (i + 1)) / n; ms.push(M4(X(e + 0.7), (y - 0.95) / U, Z(103.5), 0, 1.6 / U, 2.4 / U, 15 / U)); } this.g.add(inst(rbox(1, 1, 1, 0.05, 1), std(0xd9d5cb), ms)); }
  /** 木立（空撮で木が茂っているところ。1本ずつの場所は推定） */
  private woods() {
    const all: P2[][] = [...(Object.entries(B).filter(([k]) => !['beta', 'eta', 'nu'].includes(k)).map(([, v]) => v as P2[])), ...OTHER_SHAPES, ...BETA_SHAPES.map((q) => q.pts), ...PARKING_SHAPES, ...GROUND_SHAPES.map((q) => q.pts)];
    const free = (e: number, n: number, m: number) => pondD(e, n) > 4 && !all.some((p) => inside(p, e, n) || lineD(p, e, n, true) < m) && lineD(RING_ROAD, e, n) > 7 && !WALKS.some((p) => lineD(p, e, n) < 2.8);
    const R = rng(31), zones: [number, number, number, number, number][] = [[-95, -90, 12, 60, 75], [-95, 60, -18, 290, 95], [20, -170, 330, -85, 150], [30, -66, 104, -26, 42], [78, -26, 104, 26, 16], [272, -60, 300, 60, 22], [300, 60, 430, 215, 105], [-10, 252, 180, 300, 42], [180, 215, 300, 250, 24], [-60, 380, 300, 440, 50], [430, -60, 470, 400, 50], [62, 200, 110, 246, 14], [150, 222, 250, 226, 8]];
    for (const [a, b, c, d, n] of zones) for (let i = 0; i < n; i++) { const e = lerp(a, c, R()), m = lerp(b, d, R()); if (free(e, m, 4)) this.trees.push({ e, n: m, s: 0.85 + R() * 0.5 }); }
    // 芝生の丘の並木（鴨池の北。写真で見える列）と、低い棟の間の木
    for (const [e, n] of [[112, 20], [119, 14], [146, 26], [115.5, 70], [116.5, 108], [128, 150], [84, 70], [88.5, 93], [92, 128], [99, 152], [244, 80], [250, 66], [246, 124], [254, 134]] as P2[]) this.trees.push({ e, n, s: 0.62 });
    const parts: THREE.BufferGeometry[] = [], col = (g: THREE.BufferGeometry, lo: number, hi: number) => { const p = g.attributes.position, a = new Float32Array(p.count * 3), A = new THREE.Color(lo), Bc = new THREE.Color(hi), c = new THREE.Color(); for (let i = 0; i < p.count; i++) { c.copy(A).lerp(Bc, clamp((p.getY(i) - 1.4) / 3)); a.set([c.r, c.g, c.b], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; }; const Q = rng(6);
    for (let i = 0; i < 9; i++) { const a = i * 2.4, q = i ? 1.05 : 0, r = 0.75 + Q() * 0.45, g = new THREE.IcosahedronGeometry(i ? r : 1.35, 3), p = g.attributes.position; for (let j = 0; j < p.count; j++) { const v = new THREE.Vector3().fromBufferAttribute(p, j), k = 1 + 0.09 * Math.sin(v.x * 9 + i) * Math.sin(v.y * 8) * Math.sin(v.z * 9); p.setXYZ(j, v.x * k, v.y * k, v.z * k); } g.computeVertexNormals(); g.translate(Math.cos(a) * q, 2.55 + (i ? (Q() - 0.35) * 1.5 : 0.2), Math.sin(a) * q); g.deleteAttribute('uv'); parts.push(col(g, 0x4a8a48, 0x9cc46a)); }
    const t = new THREE.CylinderGeometry(0.13, 0.22, 2.2, 10).translate(0, 1.0, 0).toNonIndexed(); t.deleteAttribute('uv'); { const a = new Float32Array(t.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set([0.2, 0.12, 0.08], i); t.setAttribute('color', new THREE.BufferAttribute(a, 3)); } parts.push(t);
    const tint = rng(8); this.g.add(inst(mergeGeometries(parts)!, std(0xffffff, { vertexColors: true, roughness: 0.9 }), this.trees.map((q) => { const s = q.s * 1.25; return M4(X(q.e), heightM(q.e, q.n) / U - 0.05, Z(q.n), q.e, s, s * (0.9 + (q.n % 7) * 0.03), s); }), this.trees.map(() => new THREE.Color().setHSL(0.24 + tint() * 0.08, 0.25, 0.78 + tint() * 0.2))));
  }
  hide(keys: string[]) { for (const k in this.parts) this.parts[k].visible = !keys.includes(k); }
}
