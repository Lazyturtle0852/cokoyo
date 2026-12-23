// 地図の下地（通常の色）と、人がいるときの色（オレンジ）と、建物の見分け用の絵を描く
import * as THREE from 'three';
import { Accum, makeEnv, Light } from './engine/accum';
import { Campus, X, Z, U, inside, heightM } from './story2/campus';
import { BUILDING_SHAPES, OTHER_SHAPES } from '../../../src/field/campusMapData';
const DAY: Light = { sunDir: [-0.62, 0.95, 0.55], sun: 0xfff0d6, sunI: 2.9, sunSoft: 0.05, zenith: 0x7fb8ea, horizon: 0xe6f1f4, skyI: 1.25, bounce: 0xd8d2b4, bounceI: 0.45, exposure: 0.74, warm: 0.3, fogNear: 1e5, fogFar: 2e5, envI: 1 };
const cen = (p: any) => [p.reduce((s: number, v: any) => s + v[0], 0) / p.length, p.reduce((s: number, v: any) => s + v[1], 0) / p.length];
(window as any).draw = async (o: { w: number; h: number; west: number; east: number; midN: number; tilt: number; N: number; mode: 'base' | 'lit' | 'id' }) => {
  const cv = document.createElement('canvas'); document.body.append(cv);
  const acc = new Accum(cv, o.w, o.h), sc = new THREE.Scene(), campus = new Campus(); sc.environment = makeEnv(acc.r, DAY); sc.add(campus.g);
  // どの部品がどの場所か
  const keyOf = (k: string): string => { const m = k.match(/^(kappa|epsilon|iota|omicron|lambda)(Low|Tower|Link)$/); if (m) return m[1]; if (k.startsWith('beta')) return 'beta'; if (k.startsWith('other')) { const i = +k.slice(5), [x, y] = cen(OTHER_SHAPES[i]); if (i === 7) return 'guest'; for (const a of ['eta', 'nu'] as const) if (inside(BUILDING_SHAPES[a] as any, x, y)) return a; return ''; } return k; };
  const keys = [...new Set(Object.keys(campus.parts).map(keyOf))].filter(Boolean).sort();
  if (o.mode !== 'base') for (const k in campus.parts) { const key = keyOf(k); campus.parts[k].traverse((q: any) => { if (!q.isMesh) return;
    if (o.mode === 'lit' && key) { const m = (q.material = q.material.clone()), glass = m.isMeshPhysicalMaterial; if (glass) { m.color.setHex(0xffd27a); m.emissive.setHex(0xffb84d); m.emissiveIntensity = 0.75; } else { const l = m.color.getHSL({ h: 0, s: 0, l: 0 }).l; m.color.setHex(0xff8a3c).multiplyScalar(0.55 + 0.5 * l); } } }); }
  if (o.mode === 'id') { sc.traverse((q: any) => { if (q.isMesh) { q.material = new THREE.MeshBasicMaterial({ color: 0, toneMapped: false }); if (q.instanceColor) q.instanceColor = null; } }); for (const k in campus.parts) { const i = keys.indexOf(keyOf(k)); if (i >= 0) campus.parts[k].traverse((q: any) => { if (q.isMesh) q.material = new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB((i + 1) * 10 / 255, 0, 0, THREE.SRGBColorSpace), toneMapped: false }); }); } }
  // 正射影：東西は等倍、南北は sin(tilt) 倍、高さは cos(tilt) 倍で上へ
  const cx = X((o.west + o.east) / 2), cz = Z(o.midN), d = 500, t = o.tilt, W = (o.east - o.west) / U;
  const cam = { pos: [cx, d * Math.sin(t), cz + d * Math.cos(t)], look: [cx, 0, cz], fov: W, aperture: 0 } as any;
  if (o.mode === 'id') { const c = acc.cam as any; c.left = -W / 2; c.right = W / 2; c.top = (W / 2) * o.h / o.w; c.bottom = -c.top; c.near = 1; c.far = 1200; c.position.set(...(cam.pos as [number, number, number])); c.lookAt(...(cam.look as [number, number, number])); c.updateProjectionMatrix(); acc.r.setRenderTarget(null); acc.r.setClearColor(0, 1); acc.r.render(sc, c); }
  else await acc.frame({ scene: sc, light: DAY, radius: 175, center: [cx, 0, cz] }, cam, o.N, () => {});
  return { png: cv.toDataURL('image/png'), keys, parts: Object.fromEntries(Object.keys(campus.parts).map((k) => [k, keyOf(k)])) };
};
void heightM;
