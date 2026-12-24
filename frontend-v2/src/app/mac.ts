// MACアドレスの読み取り。貼り付けた文字の中から見つける（前後に余計な字があってもよい）

export type MacRead =
  | { ok: true; mac: string; /** スマホ本体のアドレスらしい（WiFiごとの番号ではなさそう） */ hardware: boolean }
  | { ok: false; reason: 'empty' | 'ip' | 'hidden' | 'none' };

/**
 * 「:」か「-」で2字ずつ区切った形。前後に文があっても見つける（番号は1つめの括弧）。
 * 後読み (?<! ) は使わない。iOS 16.3 以前では、書いてあるだけでアプリ全体が動かなくなる。
 */
const PAIRS = /(?:^|[^0-9a-f:-])([0-9a-f]{2}([:-])[0-9a-f]{2}(?:\2[0-9a-f]{2}){4})(?![0-9a-f:-])/;
/**
 * それ以外の書き方（区切りなし・空白・点）は、貼り付けたものが全部それだけで、a〜f の字を含むときだけ。
 * 12桁の数字（個人番号など）や、URL の中の英数字を、アドレスと間違えて送らないため。
 */
const LOOSE = /^(?:[0-9a-f]{12}|[0-9a-f]{2}( [0-9a-f]{2}){5}|[0-9a-f]{4}(\.[0-9a-f]{4}){2})$/;

export function readMac(input: string): MacRead {
  // 全角の英数字・コロンも、ふつうの字に直してから探す
  const text = input.normalize('NFKC').toLowerCase().replace(/[‐‑–—−]/g, '-');
  if (!text.trim()) return { ok: false, reason: 'empty' };
  const whole = text.trim();
  const found = text.match(PAIRS)?.[1] ?? (LOOSE.test(whole) && /[a-f]/.test(whole) ? whole : undefined);
  if (!found) return { ok: false, reason: /\b\d{1,3}(\.\d{1,3}){3}\b/.test(text) ? 'ip' : 'none' };
  const hex = found.replace(/[^0-9a-f]/g, '');
  // アプリに本当の番号を見せない端末が返す、決まった値
  if (hex === '020000000000') return { ok: false, reason: 'hidden' };
  const first = parseInt(hex.slice(0, 2), 16);
  // 全員あて・グループあての番号は、端末の番号ではない
  if (/^(0{12}|f{12})$/.test(hex) || first & 1) return { ok: false, reason: 'none' };
  return { ok: true, mac: hex.match(/../g)!.join(':'), hardware: !(first & 2) };
}

export const macProblem = (reason: 'empty' | 'ip' | 'hidden' | 'none', address: string) => ({
  empty: `まだ何もコピーされていないようです。設定で「${address}」を長押しして、コピーしてください`,
  ip: `それは「IPアドレス」です。そのすぐ近くにある「${address}」のほうをコピーしてください`,
  hidden: `この端末では、その番号は使えません。WiFiの設定に出ている「${address}」をコピーしてください`,
  none: `コピーした中に、アドレスが見つかりませんでした。「A2:3F:9C:…」のような形の「${address}」をコピーしてください`,
}[reason]);
