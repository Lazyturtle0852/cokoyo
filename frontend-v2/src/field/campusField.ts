// ホーム上部のキャンパスのフィールドとスライム
//
// 在校確認をすると、キャンパスにいる自分とフレンドのスライムが現れて、跳ねながら動き回る。
// かくれんぼ中の自分は、おばけになってふわふわ漂う。
// タブを切り替えてもアニメーションが途切れないよう、Reactの外で一度だけ作って使い回す
// （置き場所は src/phone/FieldView.tsx）。

import { SLIME_COLORS, type SlimeColor } from '../api/types';

export interface FieldFriend {
  userId: string;
  name: string;
}

export interface FieldSelf {
  /** 自分がキャンパスにいるか */
  present: boolean;
  /** かくれんぼ中なら、おばけの姿になる */
  ghost: boolean;
}

export interface CampusField {
  el: HTMLDivElement;
  /** キャンパスにいる自分とフレンドに合わせてスライムを出し入れする。着地までのミリ秒を返す */
  sync(friends: FieldFriend[], self: FieldSelf): number;
  /** 自分のスライムを、おばけに変える／戻す（自分のスライムがいるときだけ） */
  setGhost(ghost: boolean): void;
  /** そのスライムの頭上に文字を出す。スライムがいなければ false */
  pop(userId: string, text: string): boolean;
  /**
   * フレンドのスライムを連打し終えたときに呼ぶ関数を決める。
   * TAP_MIN 回以上たたいて、TAP_IDLE_MS 手を止めたら1回呼ばれる。
   */
  onReact(fn: ((userId: string, count: number) => void) | null): void;
  /** 届いたリアクションを、そのフレンドのスライムで見せる。スライムがいなければ false */
  react(userId: string, count: number): boolean;
  /** 雨を降らせる／止める（スライムも雨を弾く） */
  setRain(raining: boolean): void;
  /** 選んだ色が変わったら、出ているスライムを塗り直す（setSlimeColors のあとに呼ぶ） */
  recolor(): void;
  clear(): void;
}

/** これだけ続けてたたくと、相手に届く */
export const TAP_MIN = 3;
/** 手を止めてから送るまで */
const TAP_IDLE_MS = 900;
/** 1回に送れる数（バックエンドの上限と同じ） */
const TAP_MAX = 99;

// フィールドの座標（SVGの viewBox と同じ単位）
const VW = 368;
const VH = 200;
const LAWN = { cx: 184, cy: 150, rx: 190, ry: 44 };
const POND = { cx: 70, cy: 166, rx: 62, ry: 24 };

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// ---------------------------------------------------------------
// 背景：鴨池のほとりから見たSFC
//   左   … κ ε ι ο 館のような、白いパネルに横長の窓が走る研究棟（2棟が渡り廊下でつながる）
//   中   … 格子窓の白い高層棟
//   右   … 縦のスリット窓が並ぶ白い円筒（本館の塔）と、うしろの箱
// 手前は芝生の斜面と鴨池。
// ---------------------------------------------------------------
const mullions = (x0: number, x1: number, step: number, y: number, h: number, fill: string) => {
  let s = '';
  for (let x = x0 + step; x < x1; x += step) s += `<rect x="${x}" y="${y}" width="1.6" height="${h}" fill="${fill}"/>`;
  return s;
};
const grid = (xs: number[], ys: number[], w: number, h: number, fill: string) =>
  xs.map((x) => ys.map((y) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx=".6" fill="${fill}"/>`).join('')).join('');
/**
 * 季節。木の色を変える。
 *   春（3〜4月）  … 桜のピンク
 *   秋（11月）    … 紅葉
 *   冬（12〜2月） … 緑の上に雪
 *   ほか          … 緑
 * SFCの紅葉は11月ごろなので、9〜10月はまだ緑のまま。
 */
export type Season = 'sakura' | 'green' | 'autumn' | 'winter';

/**
 * ハロウィン（10/31、日本時間）だけ、フィールドとスライムをハロウィン仕様にする。
 * 確かめるときは URL に ?event=halloween（いつでも出す）／?event=none（出さない）を付ける。
 */
/**
 * ハロウィン仕様の日。'day' は10/31。キャンパスは平日に使われるので、
 * 10/31が土日の年は直前の金曜も 'eve'（ひと足早いハロウィン）にする。
 * 確認用に ?event=halloween（当日）・?event=halloween-eve（前の金曜）・?event=none で切り替えられる。
 */
export function halloweenDay(date = new Date()): 'day' | 'eve' | null {
  if (typeof window !== 'undefined') {
    const forced = new URLSearchParams(window.location.search).get('event');
    if (forced === 'halloween') return 'day';
    if (forced === 'halloween-eve') return 'eve';
    if (forced === 'none') return null;
  }
  const jst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  if (jst.getUTCMonth() !== 9) return null;
  if (jst.getUTCDate() === 31) return 'day';
  const dow31 = new Date(Date.UTC(jst.getUTCFullYear(), 9, 31)).getUTCDay();
  const friday = dow31 === 6 ? 30 : dow31 === 0 ? 29 : null;
  return jst.getUTCDate() === friday ? 'eve' : null;
}

/**
 * クリスマス仕様の日（日本時間）。'day' は12/25、'eve' は12/24。
 * 25日が日曜の年は24日も土曜でキャンパスに人が少ないので、23日（金）から 'eve' にする。
 * 確認用に ?event=christmas（当日）・?event=christmas-eve・?event=none で切り替えられる。
 */
export function christmasDay(date = new Date()): 'day' | 'eve' | null {
  if (typeof window !== 'undefined') {
    const forced = new URLSearchParams(window.location.search).get('event');
    if (forced === 'christmas') return 'day';
    if (forced === 'christmas-eve') return 'eve';
    if (forced === 'none') return null;
  }
  const jst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  if (jst.getUTCMonth() !== 11) return null;
  const d = jst.getUTCDate();
  if (d === 25) return 'day';
  const sunday = new Date(Date.UTC(jst.getUTCFullYear(), 11, 25)).getUTCDay() === 0;
  return d === 24 || (sunday && d === 23) ? 'eve' : null;
}

/** 今日の季節イベント。フィールド・スライム・画面の飾りはこれで切り替える */
export type FieldEvent = 'halloween' | 'christmas';
export const eventOf = (date = new Date()): FieldEvent | null =>
  (halloweenDay(date) ? 'halloween' : christmasDay(date) ? 'christmas' : null);

// ── ハロウィンの飾り（ドット） ────────────────────────────────
/** かぼちゃのおばけ（9×8マス） */
const PUMPKIN = [
  '....g....',
  '...gg....',
  '.ooooooo.',
  'ooyooyooo',
  'ooooooooo',
  'oyoyoyoyo',
  'ooyyyyyoo',
  '.ooooooo.',
];
/** コウモリ（9×4マス） */
const BAT = [
  'k.......k',
  'kk.k.k.kk',
  '.kkkkkkk.',
  '...k.k...',
];
const pix = (rows: string[], fill: Record<string, string>, x: number, y: number, size: number) =>
  `<g transform="translate(${x} ${y}) scale(${size})" shape-rendering="crispEdges">${rows.flatMap((row, ry) => [...row].map((ch, rx) =>
    (fill[ch] ? `<rect x="${rx}" y="${ry}" width="1.02" height="1.02" fill="${fill[ch]}"/>` : ''))).join('')}</g>`;
const pumpkin = (x: number, y: number, size: number) =>
  pix(PUMPKIN, { g: '#4E7A3A', o: '#F28A2E', y: '#3A2A1E' }, x, y, size);
const bat = (x: number, y: number, size: number) => pix(BAT, { k: '#3A2E52' }, x, y, size);

/** 夕暮れの空・月・コウモリ（建物のうしろに敷く） */
const halloweenSky = `
  <defs><linearGradient id="hw-sky" x1="0" x2="0" y1="0" y2="1">
    <stop offset="0" stop-color="#5B4A8C"/><stop offset=".55" stop-color="#C77DA8"/><stop offset="1" stop-color="#F6B67A"/>
  </linearGradient></defs>
  <rect x="0" y="0" width="${368}" height="130" fill="url(#hw-sky)"/>
  ${pix(['.mmm.', 'mmmmm', 'mmmmm', 'mmmmm', '.mmm.'], { m: '#FFE6A8' }, 30, 8, 3.2)}
  ${bat(96, 16, 2)}${bat(150, 6, 1.6)}${bat(330, 22, 1.8)}`;

/** 芝生の上のかぼちゃ（スライムが歩くまん中はあける） */
const halloweenLawn = `${pumpkin(122, 116, 2.2)}${pumpkin(300, 120, 2.6)}${pumpkin(338, 150, 2)}${pumpkin(236, 176, 2.2)}${pumpkin(18, 140, 1.8)}`;

// ── クリスマスの飾り（ドット） ────────────────────────────────
/** 大きなツリー（15×19マス）。s 星／g d 葉／r y c 飾り／w 雪／t 幹 */
const XMAS_TREE = [
  '.......s.......',
  '......sss......',
  '.......s.......',
  '......wgg......',
  '.....wggrg.....',
  '....ggyggdd....',
  '......ggd......',
  '.....wgggd.....',
  '....wgcgggd....',
  '...wggggrggd...',
  '..gggyggggddd..',
  '.....gggdd.....',
  '....wggggrd....',
  '...wgrggggdd...',
  '..wgggggcgggd..',
  '.ggyggggggyddd.',
  '......ttt......',
  '......ttt......',
  '.....ttttt.....',
];
const TREE_FILL = { s: '#FFD84D', g: '#2F8F57', d: '#23714A', r: '#E5484D', y: '#FFD15A', c: '#7FD6F2', w: '#FFFFFF', t: '#8A5A3C' };
/** 雪だるま（9×11マス） */
const SNOWMAN = [
  '...kkk...',
  '...kkk...',
  '..rrrrr..',
  '..wwwww..',
  '..wkwkw..',
  '..wwoow..',
  '..rrrrr..',
  '.wwwwrww.',
  '.wwkwrww.',
  '.wwwwwwv.',
  '..vvvvv..',
];
const GIFT = [
  '..b.b..',
  '...b...',
  'aaabaaa',
  'aaabaaa',
  'bbbbbbb',
  'aaabaaa',
  'aaabaaa',
];
const snowman = (x: number, y: number, size: number) =>
  pix(SNOWMAN, { k: '#2E2A45', r: '#E5484D', w: '#FFFFFF', v: '#D6E4F2', o: '#F28A2E' }, x, y, size);
const gift = (x: number, y: number, size: number, a: string, b: string) => pix(GIFT, { a, b }, x, y, size);

/** トナカイ（左向き・12×9マス） */
const REINDEER = [
  '.a.a........',
  '.aaa........',
  '..bb........',
  'rbbbb......w',
  '.bbbbbbbbbb.',
  '...cbbbbbb..',
  '...bbbbbbb..',
  '..b.b...b.b.',
  '.b...b.b...b',
];
/** ソリに乗ったサンタ（左向き・15×12マス） */
const SLEIGH = [
  '......rrw......',
  '.....rrrr......',
  '.....wwww......',
  '.....skss......',
  '....wwwws..gg..',
  '....rwwrr.gggg.',
  'y..ssrrrrrgggg.',
  '.y.dddddddddddd',
  '.yddddddddddddd',
  '..yddddddddddy.',
  '...y.......y...',
  'yyyyyyyyyyyyy..',
];
const DEER_FILL = { a: '#D9B48A', b: '#A9744A', c: '#C8925F', r: '#FF5A5A', w: '#FFFFFF' };
/** 月へ向かって飛ぶサンタ。動きは styles.css の .xm-sleigh（右下から月へ、小さくなりながら飛ぶ） */
const christmasSleigh = `<g class="xm-sleigh">
  <path d="M12 6 H46" stroke="#FFE3A3" stroke-width=".7" fill="none"/>
  ${pix(REINDEER, DEER_FILL, 0, 0, 1.15)}${pix(REINDEER, { ...DEER_FILL, r: '#3A2A1E' }, 16, 1, 1.15)}
  ${pix(SLEIGH, { r: '#E5484D', w: '#FFFFFF', s: '#FFD9B8', k: '#2E2A45', g: '#B98A56', y: '#FFD15A', d: '#B5283A' }, 34, -4, 1.15)}
  <g fill="#FFE9A8" shape-rendering="crispEdges"><rect x="55" y="6" width="1.6" height="1.6"/><rect x="61" y="9" width="1.2" height="1.2"/><rect x="66" y="5" width="1.4" height="1.4"/><rect x="73" y="8" width="1" height="1"/></g>
</g>`;

/** 夜の建物の色。昼の色を、月あかりの色に置きかえる */
const NIGHT: Record<string, string> = {
  '#F3F2EF': '#C6CEE6', '#D6D3CD': '#F7FAFF', '#A9B0B7': '#8089AD', '#E9E8E4': '#B4BEDB', '#D3D0CA': '#F7FAFF', '#F6F6F4': '#CDD5EB',
  '#E3E2DE': '#AEB8D6', '#5F6C78': '#4A5684', '#E2DFD9': '#F7FAFF', '#CFCBC4': '#DDE5F5', '#B9C0C6': '#8E99BF', '#C9CDD1': '#A3AECF',
  '#F4F3F0': '#C9D1E8', '#D9D6D0': '#9CA8CC',
  '#86C666': '#C9D8EA', // 草は雪の影に
};
/** 窓あかり。ところどころ暗いまま残す */
const WINDOWS = ['#6E7C89', '#687785', '#7B8894'];
const nightScene = (svg: string) => {
  let n = 0;
  return svg.replace(/#[0-9A-F]{6}/g, (c) => {
    if (WINDOWS.includes(c)) return n++ % 4 === 2 ? '#56628F' : n % 3 ? '#FFD98A' : '#FFC765';
    return NIGHT[c] ?? c;
  });
};

/** 夜空・月・星（建物のうしろに敷く） */
const christmasSky = `
  <defs><linearGradient id="xm-sky" x1="0" x2="0" y1="0" y2="1">
    <stop offset="0" stop-color="#1B2550"/><stop offset=".6" stop-color="#3B4F8C"/><stop offset="1" stop-color="#8FA6D6"/>
  </linearGradient></defs>
  <rect x="0" y="0" width="${368}" height="130" fill="url(#xm-sky)"/>
  <circle cx="50" cy="31" r="32" fill="#FFF3C9" opacity=".1"/><circle cx="50" cy="31" r="25" fill="#FFF3C9" opacity=".14"/>
  ${pix(['...mmmmm...', '.mmmmmmmmm.', '.mmmnnmmmm.', 'mmmmnnmmmmm', 'mmmmmmmmmmm', 'mmmmmmmmnmm', 'mmnmmmmmmmm', 'mmmmmmmmmmm', '.mmmmnnmmm.', '.mmmmmmmmm.', '...mmmmm...'], { m: '#FFF3C9', n: '#F3DFA4' }, 33.5, 14.5, 3)}
  <g fill="#FFFFFF" shape-rendering="crispEdges">${[[66, 14], [92, 34], [118, 12], [146, 26], [160, 8], [246, 16], [262, 34], [330, 18], [350, 42], [10, 60], [104, 52]]
    .map(([x, y], i) => `<rect class="xm-star" style="animation-delay:${(i % 4) * 0.7}s" x="${x}" y="${y}" width="2" height="2"/>`).join('')}</g>
  ${christmasSleigh}`;

/** 電球のひも。たるませて、色を順番に替える */
const BULBS = ['#FF6B6B', '#FFD15A', '#6EE7A0', '#7FD6F2'];
const lights = (x0: number, x1: number, y: number, sag: number, n: number) => {
  const at = (t: number) => [x0 + (x1 - x0) * t, y + 4 * sag * t * (1 - t)];
  return `<path d="M${x0} ${y} Q${(x0 + x1) / 2} ${y + sag * 2} ${x1} ${y}" stroke="#2E2A45" stroke-width=".9" fill="none"/>${
    Array.from({ length: n }, (_, i) => {
      const [x, by] = at((i + 0.5) / n);
      return `<circle class="xm-bulb" style="animation-delay:${(i % 4) * 0.4}s" cx="${x.toFixed(1)}" cy="${(by + 1.6).toFixed(1)}" r="1.9" fill="${BULBS[i % BULBS.length]}"/>`;
    }).join('')}`;
};
/** 建物にかけた電飾 */
const christmasLights = `${lights(20, 90, 74, 5, 9)}${lights(104, 168, 70, 5, 8)}${lights(176, 230, 38, 5, 7)}${lights(256, 316, 48, 6, 8)}`;

/** 芝生の上のツリー・プレゼント・雪だるま（スライムが歩くまん中はあける） */
const christmasLawn = `
  <circle class="xm-glow" cx="336" cy="104" r="34" fill="#FFE9A8"/>
  ${pix(XMAS_TREE, TREE_FILL, 312, 76, 3.2)}
  ${gift(304, 133, 1.9, '#E5484D', '#FFE9A8')}${gift(347, 136, 1.7, '#3E7FD0', '#FFFFFF')}
  ${snowman(124, 112, 2)}${gift(232, 180, 1.8, '#2F8F57', '#FFD15A')}${gift(12, 136, 1.7, '#7C5CC4', '#FFE9A8')}`;

export function seasonOf(date = new Date()): Season {
  const month = date.getMonth() + 1;
  if (month === 3 || month === 4) return 'sakura';
  if (month === 11) return 'autumn';
  if (month === 12 || month <= 2) return 'winter';
  return 'green';
}

const LEAVES: Record<Season, { leaf: string; light: string; snow?: boolean }> = {
  sakura: { leaf: '#F4A9C0', light: '#FBC9D9' },
  green: { leaf: '#63B452', light: '#7FC76A' },
  autumn: { leaf: '#D9723F', light: '#EE9460' },
  winter: { leaf: '#4E9A46', light: '#66B25C', snow: true },
};

const tree = (x: number, y: number, r: number, season: Season) => {
  const { leaf, light, snow } = LEAVES[season];
  return `<rect x="${x - 1.5}" y="${y}" width="3" height="${r + 6}" fill="#8A6B4E"/>
  <circle cx="${x}" cy="${y}" r="${r}" fill="${leaf}"/><circle cx="${x - r * 0.3}" cy="${y - r * 0.3}" r="${r * 0.45}" fill="${light}"/>${
    // 雪はてっぺんに積もらせる
    snow ? `<path d="M${x - r * 0.95} ${y - r * 0.25} a${r} ${r} 0 0 1 ${r * 1.9} 0 q-${r * 0.5} -${r * 0.45} -${r * 0.95} -${r * 0.1} q-${r * 0.45} -${r * 0.35} -${r * 0.95} ${r * 0.1}z" fill="#FFFFFF" opacity=".92"/>` : ''
  }`;
};

/** 屋上の鉄骨のフレーム（SFCの研究棟の屋上にある格子） */
const roofFrame = (x0: number, x1: number, y: number) =>
  `<g stroke="#B9C0C6" stroke-width="1.3" fill="none"><path d="M${x0} ${y - 7} H${x1}"/>${
    Array.from({ length: Math.floor((x1 - x0) / 10) + 1 }, (_, i) => `<path d="M${x0 + i * 10} ${y - 7} V${y}"/>`).join('')}</g>`;

/** 研究棟1つ。横長の窓の帯が2段と、1階のピロティ */
const lab = (x: number, w: number, top: number) => `
  ${roofFrame(x + 6, x + w - 6, top)}
  <rect x="${x}" y="${top}" width="${w}" height="${116 - top}" fill="#F3F2EF"/>
  <rect x="${x}" y="${top}" width="${w}" height="3" fill="#D6D3CD"/>
  <rect x="${x + 5}" y="${top + 9}" width="${w - 10}" height="7" rx="1" fill="#687785"/>
  <rect x="${x + 5}" y="${top + 22}" width="${w - 10}" height="7" rx="1" fill="#687785"/>
  ${mullions(x + 5, x + w - 5, 8, top + 9, 7, '#F3F2EF')}${mullions(x + 5, x + w - 5, 8, top + 22, 7, '#F3F2EF')}
  <rect x="${x + 3}" y="${top + 34}" width="${w - 6}" height="${116 - top - 34}" fill="#A9B0B7"/>
  ${Array.from({ length: Math.floor((w - 6) / 16) + 1 }, (_, i) => `<rect x="${x + 3 + i * 16}" y="${top + 34}" width="3.5" height="${116 - top - 34}" fill="#F3F2EF"/>`).join('')}`;

/** 本館の塔：白い円筒に縦のスリット窓。端ほど細く見せて丸みを出す */
function drum(cx: number, r: number, top: number) {
  let slits = '';
  for (let a = -75; a <= 75; a += 13) {
    const t = (a * Math.PI) / 180;
    const x = cx + Math.sin(t) * (r - 3);
    const w = 4.2 * Math.cos(t);
    slits += `<rect x="${(x - w / 2).toFixed(1)}" y="${top + 10}" width="${w.toFixed(1)}" height="${116 - top - 18}" rx=".8" fill="#5F6C78"/>`;
  }
  return `
  <defs><linearGradient id="drum-shade" x1="0" x2="1">
    <stop offset="0" stop-color="#FFFFFF"/><stop offset=".45" stop-color="#F4F3F0"/><stop offset="1" stop-color="#D9D6D0"/>
  </linearGradient></defs>
  <rect x="${cx - r}" y="${top}" width="${r * 2}" height="${116 - top}" fill="url(#drum-shade)"/>
  ${slits}
  <ellipse cx="${cx}" cy="${top}" rx="${r}" ry="4.5" fill="#E2DFD9"/>
  <rect x="${cx - r - 1.5}" y="${top - 1}" width="${r * 2 + 3}" height="2.4" rx="1" fill="#CFCBC4"/>`;
}

export const scene = (season: Season, event: FieldEvent | null = null) => `<svg class="scene" viewBox="0 0 ${VW} ${VH}" aria-hidden="true" focusable="false">
  ${event === 'halloween' ? halloweenSky : event === 'christmas' ? christmasSky : ''}
  ${(event === 'christmas' ? nightScene : (v: string) => v)(`
  <!-- 右奥：円筒のうしろの箱 -->
  <rect x="232" y="68" width="112" height="48" fill="#E9E8E4"/>
  <rect x="232" y="68" width="112" height="3" fill="#D3D0CA"/>
  <rect x="238" y="80" width="100" height="6" rx="1" fill="#7B8894"/>
  ${mullions(238, 338, 9, 80, 6, '#E9E8E4')}
  <!-- 中：格子窓の高層棟 -->
  <rect x="196" y="30" width="6" height="8" fill="#C9CDD1"/>
  <rect x="176" y="36" width="54" height="80" fill="#F6F6F4"/>
  <rect x="176" y="36" width="54" height="3" fill="#D6D3CD"/>
  ${grid([182, 194, 206, 218], [46, 58, 70, 82, 94], 7, 6, '#6E7C89')}
  ${tree(12, 96, 14, season)}${tree(356, 94, 15, season)}
  <!-- 左：研究棟が2つ、渡り廊下でつながる -->
  ${lab(20, 70, 74)}
  <rect x="90" y="90" width="14" height="9" fill="#E3E2DE"/><rect x="92" y="92" width="10" height="4" fill="#687785"/>
  ${lab(104, 64, 70)}
  ${tree(172, 100, 11, season)}
  <!-- 右：本館の塔 -->
  ${drum(286, 30, 44)}
  ${tree(232, 104, 9, season)}
  <!-- 芝生（冬はうっすら雪をかぶる） -->
  <ellipse cx="184" cy="156" rx="200" ry="50" fill="${event === 'christmas' ? '#B4C9E6' : season === 'winter' ? '#9FC79A' : '#7EBF5D'}"/>
  <ellipse cx="184" cy="150" rx="198" ry="47" fill="${event === 'christmas' ? '#EDF4FC' : season === 'winter' ? '#D7E9D2' : '#99D476'}"/>
  <g stroke="#86C666" stroke-width="2" stroke-linecap="round" fill="none">
    <path d="M150 128 l2 -5 l2 5"/><path d="M262 172 l2 -5 l2 5"/><path d="M318 140 l2 -5 l2 5"/><path d="M196 186 l2 -5 l2 5"/>
  </g>`)}
  ${event === 'halloween' ? halloweenLawn : event === 'christmas' ? christmasLights + christmasLawn : ''}
  <!-- 鴨池 -->
  <ellipse cx="70" cy="167" rx="48" ry="14" fill="${event === 'christmas' ? '#8FB9DC' : '#62B2D8'}"/>
  <ellipse cx="70" cy="165" rx="45" ry="11.5" fill="${event === 'christmas' ? '#D3EBF8' : '#8BCEEB'}"/>
  <path d="M46 165 q6 -2.5 12 0 M76 170 q5 -2 10 0" stroke="#fff" stroke-opacity=".7" stroke-width="1.5" fill="none" stroke-linecap="round"/>
  <g transform="translate(88 160)">
    <ellipse cx="0" cy="0" rx="5.5" ry="3.2" fill="#8C6A4B"/>
    <circle cx="4" cy="-3.2" r="2.6" fill="#3F8E5C"/>
    <path d="M6.3 -3.6 l3 .6 l-3 .8z" fill="#F2B233"/>
    ${event === 'christmas' ? '<path d="M1.6 -5.2 L3 -9 L6.4 -5.2z" fill="#E5484D"/><rect x="1.2" y="-5.7" width="5.6" height="1.3" rx=".6" fill="#fff"/><circle cx="2.8" cy="-9" r="1" fill="#fff"/>' : ''}
  </g>
</svg>`;

// ---------------------------------------------------------------
// ドット絵（右向き）
//   o 輪郭  b 体  s 影  h 光  e 目  p ほっぺ
// ---------------------------------------------------------------
/** スライムのドット絵（右向き）。SNSに出す画像（src/phone/share.ts）でも使う */
export const SLIME = [
  '....oooooo....',
  '..oobbbbbboo..',
  '.obhhbbbbbbbo.',
  '.obhbbbbbbbbo.',
  'obbbbbbbebbebo',
  'obbbbbbbebbebo',
  'obbbbbbpbbpbbo',
  'obbbbbbbbbbbbo',
  'obssbbbbbbbsso',
  '.o' + 's'.repeat(10) + 'o.',
  '..oooooooooo..',
];

// かくれんぼ中の自分：おばけ（すそが3つに分かれている）
const GHOST = [
  '....oooooo....',
  '..oobbbbbboo..',
  '.obbbbbbbbbbo.',
  '.obhbbbbbbbbo.',
  'obhbbbbbebbebo',
  'obbbbbbbebbebo',
  'obbbbbbpbbpbbo',
  'obbbbbbbbbbbbo',
  'obbbbbbbbbbbbo',
  'obbsbbbbbbsbbo',
  'obboobbbboobbo',
  '.oo..oooo..oo.',
];

const PX = 4;
const SLIME_H = SLIME.length * PX;
/** フレンドのスライムの色 */
export const COLORS = ['#5CD2E6', '#6CD47A', '#F26B5E', '#C6A0F2', '#FFD15A', '#FF9CC6', '#4FC3A1', '#7FA6FF'];
/** 自分のスライムの色（フレンドの色には使わない） */
export const SELF_COLOR = '#FF8A3D';
const SELF_ID = '__self';

/** 色を明るく（amt > 0）または暗く（amt < 0）する */
export function shade(hex: string, amt: number) {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt);
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

// 本人が選んだ色（設定の「スライムの色」）。選んでいない人は、自分はオレンジ・フレンドは名前から決める
const chosen = new Map<string, string>();
let mine: string | null = null;

/** 自分とフレンドが選んだ色を覚える。変わったら true（そのときは field.recolor() を呼ぶ） */
export function setSlimeColors(me: { color?: SlimeColor } | null, friends: { userId: string; color?: SlimeColor }[]) {
  const before = `${mine}|${[...chosen].join(',')}`;
  mine = me?.color ? SLIME_COLORS[me.color] : null;
  chosen.clear();
  for (const f of friends) if (f.color) chosen.set(f.userId, SLIME_COLORS[f.color]);
  return before !== `${mine}|${[...chosen].join(',')}`;
}

/** 自分のスライムの色 */
export const selfColor = () => mine ?? SELF_COLOR;

/** フレンドごとのスライムの色（フレンド一覧のアイコンも同じ色にする） */
export function colorOf(id: string) {
  const picked = chosen.get(id);
  if (picked) return picked;
  let h = 7;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

/**
 * ドット絵を、字（色）ごとに1つの形へまとめる。
 * 1マスずつ四角を置くと1匹で200個ほどになり、人数が増えると重い。
 */
function shapes(rows: string[], ox = 0, oy = 0): Record<string, string> {
  const paths: Record<string, string> = {};
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length;) {
      const ch = row[x];
      let n = 1;
      while (row[x + n] === ch) n++;
      if (ch !== '.') paths[ch] = `${paths[ch] ?? ''}M${x + ox} ${y + oy}h${n}v1h-${n}z`;
      x += n;
    }
  });
  return paths;
}

function spriteSvg(rows: string[], fill: Record<string, string>, extraClass = '') {
  const paths = shapes(rows);
  const path = (ch: string) => `<path d="${paths[ch]}" fill="${fill[ch === 'e' ? 'o' : ch]}"${ch === 'p' ? ' opacity=".75"' : ''}/>`;
  const open = paths.e ? path('e') : '';
  const rest = Object.keys(paths).filter((ch) => ch !== 'e').map(path).join('');
  // まばたき用：目を閉じたときは、目の下の段だけ残す
  const closed = `<rect x="8" y="5" width="1" height="1" fill="${fill.o}"/><rect x="11" y="5" width="1" height="1" fill="${fill.o}"/>
    <rect x="8" y="4" width="1" height="1" fill="${fill.b}"/><rect x="11" y="4" width="1" height="1" fill="${fill.b}"/>`;
  return `<svg class="${extraClass}" width="${rows[0].length * PX}" height="${rows.length * PX}" viewBox="0 0 ${rows[0].length} ${rows.length}" shape-rendering="crispEdges" aria-hidden="true">
    ${rest}<g class="eyes-open">${open}</g><g class="eyes-closed">${closed}</g></svg>`;
}

/** スライムのドット絵。地図（src/field/campusMap.ts）でも同じ絵を使う。 */
/** 2つの色を混ぜる（t=0 で a、t=1 で b）。#rrggbb を返す */
function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (sh: number) => Math.round(((pa >> sh) & 255) * (1 - t) + ((pb >> sh) & 255) * t);
  return `#${[16, 8, 0].map((sh) => ch(sh).toString(16).padStart(2, '0')).join('')}`;
}

/**
 * ゾンビのスライム（ハロウィンの日だけ）。その人の色は残しつつ緑がかった顔色にし、
 * おでこに縫い目（z）を入れる。かくれんぼのおばけとは別の見た目にする。
 */
// ── ハロウィンのスライム（フランケン風）──────────────────────────
// 体はドットのまま、ほっぺの下の縫い目と頭のネジだけ線で描く（ドットより細かく見せたいところ）

/** 左のほっぺの下の縫い目（横線1本に、短い縦線3本） */
const SCAR = `<path d="M4.75 7.6H7.8M5.4 6.95V8.25M6.2 6.95V8.25M7.05 6.95V8.25" stroke="#1E1B2E" stroke-width=".15"
  stroke-linecap="butt" fill="none" shape-rendering="geometricPrecision"/>`;

/** 決まった位置（ox, oy がマイナスなら svg の外）に、ドットの絵を重ねる */
const overlay = (rows: string[], ox: number, oy: number, fill: Record<string, string>) =>
  rows.map((row, y) => [...row].map((ch, x) => (fill[ch]
    ? `<rect x="${x + ox}" y="${y + oy}" width="1" height="1" fill="${fill[ch]}"/>` : '')).join('')).join('');

/** overlay と同じ絵を、色ごとにまとめて描く（回したり、1マスずつ直したりしないもの用） */
const merged = (rows: string[], ox: number, oy: number, fill: Record<string, string>) =>
  Object.entries(shapes(rows, ox, oy)).map(([ch, d]) => (fill[ch] ? `<path d="${d}" fill="${fill[ch]}"/>` : '')).join('');

/**
 * 頭の左上に、左へ27°傾いて刺さったネジ（ドットを回して描く）。マイナス溝の頭に、ネジ山の軸。
 * 先は (3.6, 3.6) で体にうまり、その下に血が垂れる。ネジのドットは体より小さい（0.64倍）
 */
const BOLT = `<g transform="translate(3.6 3.6) rotate(-27) scale(.64) translate(-4 -8)" shape-rendering="geometricPrecision">${overlay([
  '.oooooo.',
  'owlldlmo',
  'ollldmmo',
  '.oooooo.',
  '..olmo..',
  '..odmo..',
  '..olmo..',
  '..odmo..',
], 0, 0, { o: '#2E2A45', w: '#FFFFFF', l: '#D9DCE2', m: '#A9AEB8', d: '#6F7480' })
  // 回すとドットのあいだに細いすきまが出るので、少しだけ重ねる
  .replaceAll('width="1" height="1"', 'width="1.04" height="1.04"')}</g>`;

/** ネジの刺さったところから垂れる血 */
const BLOOD = `<g fill="#E25D55" shape-rendering="geometricPrecision">
  <rect x="2.6" y="3.45" width="1.05" height="1.1"/><rect x="3.1" y="4" width="1.05" height="1.75"/></g>`;

// ── クリスマスのスライム：サンタの帽子と、緑のマフラー ──────────────────
/** 帽子（y=-6 から。下の2行のふちが頭にかぶさる）。先のぽんぽんは左にたれる */
const SANTA_HAT = [
  '.....oooo.....',
  '...oorrrroo...',
  '.oorrrrrrrro..',
  'owwolrrrrrro..',
  'owwoorrrrrrro.',
  '.ooowwwwwwwwo.',
  '..owwwwwwwwwwo',
  '...oooooooooo.',
];
const SCARF = [
  '.gGgGgGgGgGgGg.'.slice(0, 14),
  '..gG..........',
  '..gG..........',
];
const santaSvg = merged(SANTA_HAT, 0, -6, { o: '#2E2A45', r: '#E5484D', l: '#F47C7C', w: '#FFFFFF' })
  + merged(SCARF, 0, 8, { g: '#2F8F57', G: '#FFFFFF' });

/** かくれんぼのおばけ：トナカイの角と赤い鼻 */
const ANTLERS = [
  '.a..a....a..a.',
  '.aa.a....a.aa.',
  '..aaa....aaa..',
  '...aa....aa...',
];
const reindeerSvg = merged(ANTLERS, 0, -4, { a: '#8A5A3C' })
  + '<rect x="9" y="6" width="2" height="1.6" fill="#E5484D"/><rect x="9" y="6" width=".8" height=".7" fill="#FFB3B3"/>';

/** 頭の外へはみ出す飾りを、ドット絵の svg に重ねる */
const decorate = (svg: string, deco: string) =>
  svg.replace('<svg ', '<svg style="overflow:visible" ').replace(/<\/svg>$/, `${deco}</svg>`);

export const slimeSvg = (color: string, event: FieldEvent | null = null) => {
  if (event !== 'halloween') {
    const plain = spriteSvg(SLIME, { o: '#2E2A45', b: color, s: shade(color, -0.22), h: shade(color, 0.6), p: '#FF8FA8' });
    return event === 'christmas' ? decorate(plain, santaSvg) : plain;
  }
  const body = mix(color, '#8FBF6A', 0.45);
  // ネジのところは光らせない（h も体の色）
  return spriteSvg(SLIME, { o: '#2E2A45', b: body, s: shade(body, -0.25), h: body, p: '#A77BB8' })
    .replace('<svg ', '<svg style="overflow:visible" ')
    .replace(/<\/svg>$/, `${SCAR}${BLOOD}${BOLT}</svg>`);
};

// ── ハロウィンのおばけ：魔女の帽子（帯はスライムの色）────────────────────
// 帽子は頭の上にはみ出すので、y がマイナスの行に描く（下の行が y=0、頭のふちの上にかぶせる）
const HAT = [
  '..kk..........',
  '...kk.........',
  '....kkk.......',
  '....kkkl......',
  '....kkkkl.....',
  '...kkkkkkl....',
  '...BBBBBBBB...',
  '...cccccccc...',
  '.KKkkkkkkkkkk.',
  'kk..........kk',
];
/** 帽子は頭の上にかぶせる（下から2行目のつばが、頭のふちに重なる） */
const hatSvg = (band: string) => merged(HAT, 0, -(HAT.length - 2),
  { k: '#3A2A24', l: '#5A4238', K: '#5A4238', c: band, B: shade(band, 0.35) });

export const ghostSvg = (hatBand?: string, event: FieldEvent | null = hatBand ? 'halloween' : null) => {
  const svg = spriteSvg(GHOST, { o: '#5E5885', b: '#F3F0FF', s: '#D9D3F2', h: '#FFFFFF', p: '#FFB3C4' }, 'ghost-sprite');
  if (event === 'christmas') return decorate(svg, reindeerSvg);
  if (event !== 'halloween' || !hatBand) return svg;
  return svg.replace('<svg ', '<svg style="overflow:visible" ').replace(/<\/svg>$/, `${hatSvg(hatBand)}</svg>`);
};

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

// ---------------------------------------------------------------
// 動き
// ---------------------------------------------------------------
type Mode = 'drop' | 'idle' | 'hop' | 'float' | 'leave';
interface Slime {
  id: string;
  self: boolean;
  ghost: boolean;
  color: string;
  node: HTMLDivElement;
  body: HTMLElement;
  shadow: HTMLElement;
  x: number; y: number; dir: 1 | -1;
  hop: number; sx: number; sy: number;
  mode: Mode; t0: number; landedAt: number; nextAt: number; hopsLeft: number;
  from: { x: number; y: number }; to: { x: number; y: number };
  moving: boolean;
  phase: number; blinkAt: number; nameTimer?: number;
  /** 連打の途中の回数と、送るまでのタイマー */
  taps: number; tapTimer?: number;
}

// ハート（ドット絵）
const HEART = ['.hh.hh.', 'hhhhhhh', 'hhhhhhh', '.hhhhh.', '..hhh..', '...h...'];
const heartSvg = (fill: string) => `<svg width="14" height="12" viewBox="0 0 7 6" shape-rendering="crispEdges" aria-hidden="true">${
  HEART.map((row, y) => [...row].map((ch, x) => (ch === 'h' ? `<rect x="${x}" y="${y}" width="1" height="1" fill="${fill}"/>` : '')).join('')).join('')}</svg>`;

/** フィールドに出すスライムの上限（自分は別）。超えた分は「ほか◯人」とだけ出す */
const MAX_FRIENDS = 15;
/** 人数が多いほど小さくする。6匹までは元の大きさ */
const sizeFor = (n: number) => (n <= 6 ? 1 : n <= 10 ? 0.75 : 0.55);

const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const onLawn = (x: number, y: number) => ((x - LAWN.cx) / LAWN.rx) ** 2 + ((y - LAWN.cy) / LAWN.ry) ** 2 <= 0.82 && x > 26 && x < VW - 26;
const inPond = (x: number, y: number) => ((x - POND.cx) / POND.rx) ** 2 + ((y - POND.cy) / POND.ry) ** 2 <= 1;
const walkable = (x: number, y: number) => onLawn(x, y) && !inPond(x, y);
const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

export function createCampusField(): CampusField {
  const el = document.createElement('div');
  el.className = 'field-scene';
  // 季節イベントは、開いたときに決める（日をまたいで開きっぱなしでも、そのまま）
  const event = eventOf();
  if (event) el.classList.add(event);
  el.innerHTML = `${scene(seasonOf(), event)}${
    event === 'christmas' ? `<div class="snow" aria-hidden="true">${Array.from({ length: 22 }, (_, i) => `<i style="--x:${(i * 29 + 5) % 100}%;--d:-${(i % 7) * 1.1}s;--s:${6 + (i % 4) * 1.3}s;--w:${2 + (i % 3)}px"></i>`).join('')}</div>` : ''
  }<div class="slimes"></div><div class="rain" aria-hidden="true">${
    // 雨は天気が雨のときだけ出す（CSSで降らせるので、動かしても軽い）
    Array.from({ length: 20 }, (_, i) => `<i style="--x:${(i * 23 + 7) % 100}%;--d:${(i % 5) * 0.18}s;--s:${0.8 + (i % 3) * 0.18}"></i>`).join('')
  }</div><div class="slime-more" hidden></div>`;
  const more = el.querySelector('.slime-more') as HTMLDivElement;
  /** いまの大きさと、目指す大きさ（人数が変わったら、なめらかに変える） */
  let size = 1;
  let goal = 1;
  let drawnAt = 0;
  const layer = el.querySelector('.slimes') as HTMLDivElement;
  const slimes = new Map<string, Slime>();
  let raf = 0;
  let reactHandler: ((userId: string, count: number) => void) | null = null;

  function freeSpot() {
    for (let i = 0; i < 60; i++) {
      const x = rnd(30, VW - 30);
      const y = rnd(118, 192);
      if (!walkable(x, y)) continue;
      if ([...slimes.values()].some((s) => s.mode !== 'leave' && Math.hypot(s.x - x, (s.y - y) * 1.6) < 46 * goal)) continue;
      return { x, y };
    }
    return { x: rnd(150, 300), y: rnd(135, 175) };
  }

  function drawBody(s: Slime) {
    s.body.innerHTML = (s.ghost ? ghostSvg(s.color, event) : slimeSvg(s.color, event)) + (s.self ? '<span class="self-mark"></span>' : '');
    s.node.classList.toggle('is-ghost', s.ghost);
  }

  function place(s: Slime) {
    const k = el.clientWidth / VW || 1;
    s.node.style.transform = `translate(${s.x * k}px, ${s.y * k}px) scale(${size})`;
    const z = String(Math.round(s.y));
    if (s.node.style.zIndex !== z) s.node.style.zIndex = z;
    s.body.style.transform = `translateY(${-s.hop}px) scale(${s.dir * s.sx}, ${s.sy})`;
    const lift = Math.min(s.hop / 60, 1);
    s.shadow.style.transform = `scale(${1 - lift * 0.5})`;
    s.shadow.style.opacity = String((1 - lift * 0.6) * (s.ghost ? 0.45 : 1));
  }

  function spawn(id: string, name: string, color: string, self: boolean, ghost: boolean) {
    const node = document.createElement('div');
    node.className = `slime${self ? ' self' : ''}`;
    node.innerHTML = `<span class="slime-shadow"></span><span class="slime-body"></span><span class="slime-name">${escapeHtml(name)}</span>`;
    node.setAttribute('role', 'img');
    node.setAttribute('aria-label', self ? (ghost ? 'あなた（かくれんぼ中）' : 'あなた') : `${name}さん`);
    layer.appendChild(node);
    const spot = freeSpot();
    const now = performance.now();
    const s: Slime = {
      id, self, ghost, color, node,
      body: node.querySelector('.slime-body') as HTMLElement,
      shadow: node.querySelector('.slime-shadow') as HTMLElement,
      x: spot.x, y: spot.y, dir: Math.random() < 0.5 ? -1 : 1, hop: 0, sx: 1, sy: 1,
      mode: ghost ? 'float' : reduceMotion() ? 'idle' : 'drop', t0: now, landedAt: -1e9, nextAt: now + rnd(700, 1600), hopsLeft: 0,
      from: spot, to: spot, moving: false, phase: rnd(0, 6.28), blinkAt: now + rnd(1500, 4000),
      taps: 0,
    };
    drawBody(s);
    if (ghost) puff(s);
    // タップすると名前が少しだけ出る。フレンドのスライムは、連打するとリアクションが届く
    node.addEventListener('click', () => {
      node.classList.add('named');
      window.clearTimeout(s.nameTimer);
      s.nameTimer = window.setTimeout(() => node.classList.remove('named'), 1600);
      if (!s.self && s.mode !== 'leave') tapped(s);
    });
    slimes.set(id, s);
    place(s);
    start();
  }

  // ハートを1つ、スライムの頭上から浮かせる
  function heart(s: Slime, fill: string, delay = 0) {
    const h = document.createElement('span');
    h.className = 'heart';
    h.innerHTML = heartSvg(fill);
    h.style.setProperty('--dx', `${rnd(-26, 26).toFixed(0)}px`);
    h.style.animationDelay = `${delay}ms`;
    s.node.appendChild(h);
    window.setTimeout(() => h.remove(), 1000 + delay);
  }

  // 頭上の「×3」。連打の途中と、届いたときに使う
  function badge(s: Slime, text: string, cls: string) {
    let b = s.node.querySelector('.tap-badge') as HTMLSpanElement | null;
    if (!b) { b = document.createElement('span'); s.node.appendChild(b); }
    b.className = `tap-badge ${cls}`;
    b.textContent = text;
    return b;
  }

  // 相手のスライムの反応：その場で小さく跳ねる
  function bounce(s: Slime) {
    if (!reduceMotion() && (s.mode === 'idle' || s.mode === 'hop')) {
      s.hopsLeft = 0; s.mode = 'hop'; s.t0 = performance.now(); s.from = { x: s.x, y: s.y }; s.to = { x: s.x, y: s.y };
      start();
    }
  }

  function tapped(s: Slime) {
    s.taps = Math.min(s.taps + 1, TAP_MAX);
    heart(s, '#FF6F91');
    bounce(s);
    if (s.taps >= 2) badge(s, `×${s.taps}`, s.taps >= TAP_MIN ? 'ready' : '');
    window.clearTimeout(s.tapTimer);
    s.tapTimer = window.setTimeout(() => {
      const n = s.taps;
      s.taps = 0;
      const b = s.node.querySelector('.tap-badge');
      if (n >= TAP_MIN && reactHandler) {
        badge(s, '送った！', 'sent');
        reactHandler(s.id, n);
      } else b?.remove();
      window.setTimeout(() => { if (!s.taps) s.node.querySelector('.tap-badge')?.remove(); }, 900);
    }, TAP_IDLE_MS);
  }

  // 切り替わるときの「ぽん」という煙
  function puff(s: Slime) {
    const p = document.createElement('span');
    p.className = 'puff';
    p.innerHTML = '<i></i><i></i><i></i><i></i><i></i>';
    s.node.appendChild(p);
    window.setTimeout(() => p.remove(), 600);
  }

  function hop(s: Slime, now: number) {
    for (let i = 0; i < 8; i++) {
      const dir = (i < 4 ? s.dir : -s.dir) as 1 | -1;
      const tx = s.x + dir * rnd(14, 30);
      const ty = s.y + rnd(-8, 8);
      if (walkable(tx, ty)) { s.dir = dir; s.mode = 'hop'; s.t0 = now; s.from = { x: s.x, y: s.y }; s.to = { x: tx, y: ty }; return; }
    }
    s.dir = (-s.dir) as 1 | -1; s.hopsLeft = 0; s.nextAt = now + 600;
  }

  function decide(s: Slime, now: number) {
    const r = Math.random();
    if (r < 0.22) { s.dir = (-s.dir) as 1 | -1; s.nextAt = now + rnd(500, 1300); return; } // 振り向く
    if (r < 0.34) { s.nextAt = now + rnd(900, 2200); return; }                             // ひと休み
    s.hopsLeft = Math.floor(rnd(1, 4));                                                    // 何回か跳ねて移動
    hop(s, now);
  }

  // おばけは跳ねずに、ふわふわ漂う（池の上も通れる）
  function float(s: Slime, now: number, reduce: boolean) {
    if (s.moving) {
      const p = Math.min((now - s.t0) / 1700, 1);
      const e = ease(p);
      s.x = s.from.x + (s.to.x - s.from.x) * e;
      s.y = s.from.y + (s.to.y - s.from.y) * e;
      if (p >= 1) { s.moving = false; s.nextAt = now + rnd(700, 2200); }
    } else if (!reduce && now >= s.nextAt) {
      if (Math.random() < 0.25) { s.dir = (-s.dir) as 1 | -1; s.nextAt = now + rnd(600, 1400); }
      else {
        for (let i = 0; i < 8; i++) {
          const tx = s.x + rnd(-55, 55);
          const ty = s.y + rnd(-12, 12);
          if (onLawn(tx, ty)) { s.dir = tx >= s.x ? 1 : -1; s.from = { x: s.x, y: s.y }; s.to = { x: tx, y: ty }; s.t0 = now; s.moving = true; break; }
        }
        if (!s.moving) s.nextAt = now + 800;
      }
    }
    const wave = reduce ? 0 : Math.sin(now / 480 + s.phase);
    s.hop = 12 + wave * 4;
    s.sx = 1 + wave * 0.03;
    s.sy = 1 - wave * 0.03;
  }

  function tick(now: number) {
    raf = 0;
    if (!slimes.size) return;
    // 多いときは、1秒30回に抑える（電池と、ほかの操作のため）
    if (slimes.size > 8 && now - drawnAt < 30) { start(); return; }
    drawnAt = now;
    const reduce = reduceMotion();
    if (size !== goal) {
      size = reduce || Math.abs(goal - size) < 0.01 ? goal : size + (goal - size) * 0.12;
      layer.style.setProperty('--slime', String(size));
    }
    for (const s of [...slimes.values()]) {
      if (now >= s.blinkAt) {
        s.body.classList.add('blink');
        window.setTimeout(() => s.body.classList.remove('blink'), 140);
        s.blinkAt = now + rnd(2200, 5200);
      }
      if (s.mode === 'drop') {
        const p = Math.min((now - s.t0) / 520, 1);
        s.hop = (1 - p * p) * 110;
        s.sx = 0.9; s.sy = 1.12;
        if (p >= 1) { s.mode = 'idle'; s.hop = 0; s.landedAt = now; s.nextAt = now + rnd(600, 1400); }
      } else if (s.mode === 'hop') {
        const p = Math.min((now - s.t0) / 400, 1);
        s.x = s.from.x + (s.to.x - s.from.x) * p;
        s.y = s.from.y + (s.to.y - s.from.y) * p;
        const arc = Math.sin(Math.PI * p);
        s.hop = arc * 13;
        s.sx = 1 - arc * 0.1; s.sy = 1 + arc * 0.12;
        if (p >= 1) {
          s.mode = 'idle'; s.hop = 0; s.landedAt = now;
          s.hopsLeft -= 1;
          s.nextAt = now + (s.hopsLeft > 0 ? 200 : rnd(900, 2400));
        }
      } else if (s.mode === 'float') {
        float(s, now, reduce);
      } else if (s.mode === 'leave') {
        const p = Math.min((now - s.t0) / 360, 1);
        s.sy = 1 - p * 0.8; s.sx = 1 + p * 0.3;
        s.node.style.opacity = String(1 - p);
        if (p >= 1) { s.node.remove(); slimes.delete(s.id); continue; }
      }
      if (s.mode === 'idle') {
        const q = (now - s.landedAt) / 200;
        const squash = q < 1 ? 1 - q : 0;
        const breathe = reduce ? 0 : Math.sin(now / 320 + s.phase) * 0.03;
        s.sx = 1 + squash * 0.16 - breathe * 0.6;
        s.sy = 1 - squash * 0.18 + breathe;
        if (!reduce && now >= s.nextAt) {
          if (s.hopsLeft > 0) hop(s, now); else decide(s, now);
        }
      }
      place(s);
    }
    start();
  }

  function start() { if (!raf && slimes.size) raf = requestAnimationFrame(tick); }

  function leave(s: Slime) { if (s.mode !== 'leave') { s.mode = 'leave'; s.t0 = performance.now(); } }

  function setGhost(ghost: boolean) {
    const s = slimes.get(SELF_ID);
    if (!s || s.mode === 'leave' || s.ghost === ghost) return;
    s.ghost = ghost;
    s.moving = false;
    s.node.setAttribute('aria-label', ghost ? 'あなた（かくれんぼ中）' : 'あなた');
    drawBody(s);
    puff(s);
    if (ghost) { s.mode = 'float'; s.nextAt = performance.now() + 900; }
    else { s.mode = 'idle'; s.hop = 0; s.landedAt = performance.now(); s.nextAt = performance.now() + 900; }
    start();
  }

  return {
    el,

    sync(all, self) {
      const friends = all.slice(0, MAX_FRIENDS);
      const rest = all.length - friends.length;
      more.hidden = rest === 0;
      more.textContent = rest ? `ほか${rest}人` : '';
      goal = sizeFor(friends.length + (self.present ? 1 : 0));
      // だれもいないところに出すときは、はじめからその大きさで
      if (!slimes.size) { size = goal; layer.style.setProperty('--slime', String(size)); }
      const ids = new Set(friends.map((f) => f.userId));
      for (const s of slimes.values()) {
        if (!s.self && !ids.has(s.id)) leave(s);
      }

      // 自分のスライム
      const mine = slimes.get(SELF_ID);
      let order = 0;
      if (!self.present) {
        if (mine) leave(mine);
      } else if (!mine || mine.mode === 'leave') {
        if (mine) { mine.node.remove(); slimes.delete(SELF_ID); }
        spawn(SELF_ID, 'あなた', selfColor(), true, self.ghost);
        order = 1;
      } else {
        setGhost(self.ghost);
      }

      // 大勢でも、出そろうまでを1.2秒ほどに収める
      const fresh = friends.filter((f) => !slimes.has(f.userId) || slimes.get(f.userId)!.mode === 'leave');
      const gap = Math.min(150, 1200 / (order + fresh.length || 1));
      fresh.forEach((f, i) => {
        const old = slimes.get(f.userId);
        if (old) { old.node.remove(); slimes.delete(f.userId); }
        window.setTimeout(() => spawn(f.userId, f.name, colorOf(f.userId), false, false), (order + i) * gap);
      });
      start();
      const count = order + fresh.length;
      if (!count) return 150;
      return reduceMotion() ? 200 : 560 + (count - 1) * gap;
    },

    setGhost,

    pop(userId, text) {
      const s = slimes.get(userId);
      if (!s || !el.isConnected || s.mode === 'leave') return false;
      const k = el.clientWidth / VW || 1;
      const p = document.createElement('span');
      p.className = 'pop';
      p.textContent = text;
      p.style.left = `${s.x * k}px`;
      p.style.top = `${s.y * k - SLIME_H * size - 8}px`;
      layer.appendChild(p);
      window.setTimeout(() => p.remove(), 1100);
      // 喜んでその場で跳ねる
      if (!reduceMotion() && s.mode === 'idle') {
        s.hopsLeft = 0; s.mode = 'hop'; s.t0 = performance.now(); s.from = { x: s.x, y: s.y }; s.to = { x: s.x, y: s.y };
      }
      return true;
    },

    onReact(fn) { reactHandler = fn; },

    setRain(raining) { el.classList.toggle('raining', raining && !reduceMotion()); },

    recolor() {
      for (const s of slimes.values()) {
        const color = s.self ? selfColor() : colorOf(s.id);
        if (s.mode === 'leave' || color === s.color) continue;
        s.color = color;
        drawBody(s);
      }
    },

    react(userId, count) {
      const s = slimes.get(userId);
      if (!s || !el.isConnected || s.mode === 'leave') return false;
      const n = Math.min(count, 12);
      for (let i = 0; i < n; i++) heart(s, i % 3 === 2 ? '#FFB3C6' : '#FF6F91', i * 110);
      badge(s, `つんつん×${count}`, 'incoming');
      s.node.classList.add('named');
      window.clearTimeout(s.nameTimer);
      s.nameTimer = window.setTimeout(() => {
        s.node.classList.remove('named');
        s.node.querySelector('.tap-badge.incoming')?.remove();
      }, 2200);
      // うれしくて何度か跳ねる
      if (!reduceMotion()) {
        [0, 420, 840].forEach((ms) => window.setTimeout(() => bounce(s), ms));
      }
      return true;
    },

    clear() {
      for (const s of slimes.values()) { window.clearTimeout(s.tapTimer); s.node.remove(); }
      slimes.clear();
      more.hidden = true;
      layer.querySelectorAll('.pop').forEach((p) => p.remove());
    },
  };
}

