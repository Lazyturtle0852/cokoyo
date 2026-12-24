// 日本語を、文節で折り返す
//
// 何もしないと、iPhone（Safari）では「プライバシーポリシ／ー」のように単語の途中で折れる。
// Chrome の word-break: auto-phrase は Safari に無いので、折ってよい場所に見えない区切り（U+200B）を入れ、
// それ以外では折らない（.jp の keep-all）。
// 折る場所の決め方は BudouX（Google、Apache License 2.0）の計算を、短く書き直したもの。

import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { model } from '../vendor/budoux/ja';

const total = Object.values(model).reduce((n, g) => Object.values(g).reduce((a, b) => a + b, n), 0);
/** 表の名前と、見る字の位置（折るか決める場所からの差。0 が、その直後の字） */
const LOOK: [string, number, number][] = [
  ['UW1', -3, 1], ['UW2', -2, 1], ['UW3', -1, 1], ['UW4', 0, 1], ['UW5', 1, 1], ['UW6', 2, 1],
  ['BW1', -2, 2], ['BW2', -1, 2], ['BW3', 0, 2],
  ['TW1', -3, 3], ['TW2', -2, 3], ['TW3', -1, 3], ['TW4', 0, 3],
];
const cache = new Map<string, string[]>();

export function phrases(text: string): string[] {
  const hit = cache.get(text);
  if (hit) return hit;
  const c = [...text];
  const out: string[] = [];
  let from = 0;
  for (let i = 1; i < c.length; i++) {
    let score = -total;
    for (const [name, at, len] of LOOK) {
      if (i + at < 0 || i + at + len > c.length) continue;
      score += 2 * (model[name]?.[c.slice(i + at, i + at + len).join('')] ?? 0);
    }
    // 行の頭に来ると読みにくい字の前では折らない
    if (score > 0 && !/[、。」』）！？ー・…]/.test(c[i])) { out.push(c.slice(from, i).join('')); from = i; }
  }
  out.push(c.slice(from).join(''));
  if (cache.size > 500) cache.clear();
  cache.set(text, out);
  return out;
}

/** 見えない区切り。<wbr> だと文が細切れになり、読み上げが途切れる */
const BREAK = '\u200b';
// Wi-Fi の「-」のうしろでは折らない（U+2060）
const JAPANESE = /[\u3040-\u30ff\u4e00-\u9fff]/;
const SKIP = new Set(['button', 'input', 'textarea', 'select', 'svg', 'code']);

/** 画面の部品の中の文を、文節で折れるようにする。return jp(<div>…</div>) のように使う */
export function jp(node: ReactElement): ReactElement {
  type Props = { children?: ReactNode; className?: string };
  const { children, className } = node.props as Props;
  if (children === undefined || children === null || typeof children === 'function' || (typeof node.type === 'string' && SKIP.has(node.type))) return node;
  let own = false;
  const next = Children.toArray(children).map((child): ReactNode => {
    if (typeof child === 'string' && JAPANESE.test(child)) { own = true; return phrases(child).join(BREAK).replace(/Wi-(?=\u200b?Fi)\u200b?/g, 'Wi-\u2060'); }
    if (typeof child === 'string') return child.replace(/Wi-Fi/g, 'Wi-\u2060Fi');
    return isValidElement(child) ? jp(child) : child;
  });
  return cloneElement(node as ReactElement<Props>, own && typeof node.type === 'string' ? { className: className ? `${className} jp` : 'jp' } : {}, ...next);
}
