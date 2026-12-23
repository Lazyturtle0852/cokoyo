// 地図のかたち（ホーム上部の図をタップすると出てくる画面で使う）
//
// 下地は、キャンパスを南の空から見下ろした3Dの絵（campusMapImages/base.webp）。
// 人がいる建物には、同じ絵をオレンジで描いたもの（campusMapImages/<buildingKey>.webp）をぴったり重ねる。
// 絵は tools/campus-map/ で、OpenStreetMap から起こした形（campusMapData.ts）をもとに描いた。
//
// ブラウザからは DTC も OSM も呼ばない。DTC に触れてよいのはバックエンドだけ、という
// 決めごと（docs/v1-poc.html の「MACの壁」）を崩さないため、ここは焼き込んだ写し。

import type { BuildingKey } from '../api/types';
import { BUILDING_LABELS } from '../api/types';
import { BUILDING_SHAPES } from './campusMapData';
import baseImage from './campusMapImages/base.webp';

type Pt = readonly [number, number];

/** 絵を描いたときの範囲（メートル）と傾き。tools/campus-map/view.json と同じ値にする */
const VIEW = { west: -30, midNorth: 144, tilt: (50 * Math.PI) / 180 };

export const MAP_W = 458;
export const MAP_H = 406;
export const MAP_IMAGE = baseImage;

/** メートル（東向きが正）→ 図の x */
const X = (m: number) => m - VIEW.west;
/** メートル（北向きが正・地面からの高さ）→ 図の y。斜めから見ているので、南北は縮み、高いところは上へずれる */
const Y = (m: number, height = 0) => MAP_H / 2 - (m - VIEW.midNorth) * Math.sin(VIEW.tilt) - height * Math.cos(VIEW.tilt);

const pts = (p: readonly Pt[], height: number) => p.map(([x, y]) => `${X(x).toFixed(1)},${Y(y, height).toFixed(1)}`).join(' ');

/** オレンジの建物の絵 */
const LIT = import.meta.glob<string>('./campusMapImages/*.webp', { eager: true, import: 'default' });

/** オレンジの絵を重ねる位置 [x, y, 幅, 高さ]。tools/campus-map/cut.py が出す表の写し */
const BOXES: Partial<Record<BuildingKey, readonly [number, number, number, number]>> = {
  alpha: [234.33, 174.67, 45.0, 56.0],
  beta: [328.0, 52.0, 116.0, 56.67],
  delta: [17.0, 181.33, 24.67, 76.0],
  epsilon: [81.33, 216.0, 64.0, 38.67],
  eta: [220.33, 18.33, 84.67, 102.67],
  gamma: [136.67, 28.33, 63.33, 44.33],
  guest: [402.33, 271.67, 41.67, 31.0],
  iota: [89.67, 187.0, 63.0, 38.33],
  kappa: [73.67, 244.67, 63.67, 38.67],
  lambda: [124.33, 129.67, 60.67, 37.33],
  lounge: [183.0, 265.0, 35.0, 20.33],
  mu: [173.67, 181.0, 49.0, 74.0],
  nu: [326.0, 300.0, 45.0, 63.67],
  omega: [224.67, 228.67, 36.67, 54.33],
  omicron: [97.67, 158.0, 63.0, 38.67],
  sigma: [69.0, 284.0, 36.67, 48.33],
  tau: [33.0, 113.33, 37.67, 48.33],
  theta: [190.0, 141.67, 55.33, 39.33],
  zeta: [322.33, 361.33, 35.0, 37.67],
};

/** 札に出す字。無ければ名前から「館」を外したもの（κ館 → κ） */
const TAGS: Partial<Record<BuildingKey, string>> = {
  mu: 'Μ', lounge: 'サブウェイ', gamma: '体育館', nmc: '看護医療学部 ↗',
};

/** 絵に建物が無い場所の、札の位置 */
const PLACES: Partial<Record<BuildingKey, Pt>> = {
  nmc: [400, 26],
  'pe-buildings': [X(20), Y(350)],
};

/** 札の位置を建物のまんなかからずらす（となりの札と重なるもの） */
const SHIFT: Partial<Record<BuildingKey, Pt>> = { omega: [0, -8], lounge: [-2, 3], mu: [13, -25] };

/** 人の点を札のどちら側に並べるか。書いていなければ下。となりの札が近い館は横 */
const DOT_SIDE: Partial<Record<BuildingKey, 'left' | 'right'>> = {
  kappa: 'right', epsilon: 'right', iota: 'right', omicron: 'right', lambda: 'right', omega: 'right', zeta: 'right',
};

/** 札の字の大きさ。どの場所も同じ */
export const TAG_FONT = 13;
export const TAG_H = 18;

export interface MapBuilding {
  key: BuildingKey;
  /** 札に出す字 */
  tag: string;
  /** 読み上げとカードに使う名前。BUILDING_LABELS と同じ */
  label: string;
  /** 押せる範囲（<polygon points>）。絵に無い場所は札だけが押せる */
  points?: string;
  /** 人がいるときに重ねる絵 */
  lit?: { href: string; x: number; y: number; w: number; h: number };
  /** 札のまんなか */
  cx: number;
  cy: number;
  /** 札の幅 */
  tagW: number;
  /** 人の点を並べる側 */
  side: 'bottom' | 'left' | 'right';
  /** 人がいるときだけ出す（大学のWi-Fiの記録が一度も無い場所） */
  onlyLive?: boolean;
}

/** 奥（北）から手前（南）へ。あとのものが上に重なる */
const ORDER: BuildingKey[] = [
  'nmc', 'pe-buildings', 'eta', 'gamma', 'beta', 'tau', 'lambda', 'theta', 'omicron', 'iota', 'delta', 'alpha',
  'mu', 'epsilon', 'omega', 'kappa', 'lounge', 'sigma', 'guest', 'nu', 'zeta',
];

const shapes: Partial<Record<BuildingKey, readonly Pt[]>> = BUILDING_SHAPES;

export const MAP_BUILDINGS: MapBuilding[] = ORDER.map((key) => {
  const label = BUILDING_LABELS[key];
  const tag = TAGS[key] ?? label.replace('館', '');
  // かな・漢字は字の大きさと同じ幅、ギリシャ文字と矢印はその6〜7割
  const textW = [...tag].reduce((w, c) => w + (c === ' ' ? 0.3 : /[\u3040-\u9fff]/.test(c) ? 1 : 0.7) * TAG_FONT, 0);
  const tagW = Math.max(TAG_H, textW + 11);
  const box = BOXES[key];
  const [px, py] = PLACES[key] ?? (box ? [box[0] + box[2] / 2, box[1] + box[3] / 2] : [0, 0]);
  const [dx, dy] = SHIFT[key] ?? [0, 0];
  const href = LIT[`./campusMapImages/${key}.webp`];
  const shape = shapes[key];
  const cx = Math.min(MAP_W - tagW / 2 - 4, Math.max(tagW / 2 + 4, px + dx));
  const cy = py + dy;
  return {
    key, tag, label, tagW, cx, cy,
    side: DOT_SIDE[key] ?? 'bottom',
    ...(box && shape ? { points: pts(shape, 5) } : {}),
    ...(box && href ? { lit: { href, x: box[0], y: box[1], w: box[2], h: box[3] } } : {}),
    ...(key === 'pe-buildings' ? { onlyLive: true } : {}),
  };
});

/** 人の点の大きさと間隔 */
export const DOT_R = 4.2;
const DOT_STEP = 11;
const DOT_COLS = 5;
/** Μは、西どなりのι館の点に当たらないよう幅を詰める */
const DOT_COLS_OF: Partial<Record<BuildingKey, number>> = { mu: 4 };
/** 点で出すのは10人まで（ふつうは5つずつ2段）。それより多い分は「+3」のように出す */
const DOT_MAX = 10;

/** 札のそばに並べる、人の点の位置 */
export function dotsOf(b: MapBuilding, count: number): { dots: Pt[]; more?: { x: number; y: number; n: number } } {
  const n = Math.min(count, DOT_MAX);
  const cols = DOT_COLS_OF[b.key] ?? DOT_COLS;
  const rows = Math.ceil(n / cols);
  const width = Math.min(n, cols) * DOT_STEP;
  const left = b.side === 'left' ? b.cx - b.tagW / 2 - 2 - width : b.side === 'right' ? b.cx + b.tagW / 2 + 2 : b.cx - width / 2;
  const top = b.side === 'bottom' ? b.cy + TAG_H / 2 + 1.5 : b.cy - (rows * DOT_STEP) / 2;
  const dots = Array.from({ length: n }, (_, i): Pt => [
    left + ((i % cols) + 0.5) * DOT_STEP,
    top + (Math.floor(i / cols) + 0.5) * DOT_STEP,
  ]);
  return count > n ? { dots, more: { x: left + width + 2, y: top + (rows * DOT_STEP) / 2, n: count - n } } : { dots };
}

/** カードの小さな絵に写す範囲（正方形の viewBox）。絵に無い場所は undefined */
export function thumbBox(b: MapBuilding): string | undefined {
  if (!b.lit) return undefined;
  const s = Math.max(b.lit.w, b.lit.h) + 10;
  const x = Math.min(MAP_W - s, Math.max(0, b.lit.x + b.lit.w / 2 - s / 2));
  const y = Math.min(MAP_H - s, Math.max(0, b.lit.y + b.lit.h / 2 - s / 2));
  return `${x} ${y} ${s} ${s}`;
}
