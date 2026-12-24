// 計算の小道具（すべてコマ番号から決まる。乱数は種を固定）
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const smoother = (t: number) => { t = clamp(t); return t * t * t * (t * (t * 6 - 15) + 10); };
/** f が a→b のあいだに 0→1（なめらか） */
export const ramp = (f: number, a: number, b: number) => smooth((f - a) / (b - a));
/** 行き過ぎてから戻る 0→1 */
export const back = (t: number, s = 1.9) => { t = clamp(t) - 1; return t * t * ((s + 1) * t + s) + 1; };
/** ぷるん：t0 からの減衰ゆれ */
export const wobble = (f: number, t0: number, amp = 0.2, freq = 0.75, decay = 0.13) =>
  f < t0 ? 0 : amp * Math.exp(-(f - t0) * decay) * Math.cos((f - t0) * freq);
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** 区切り [コマ, 値] を なめらかにつなぐ */
export function keys(f: number, ks: [number, number][]) {
  if (f <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) if (f <= ks[i][0]) return lerp(ks[i - 1][1], ks[i][1], ramp(f, ks[i - 1][0], ks[i][0]));
  return ks[ks.length - 1][1];
}
