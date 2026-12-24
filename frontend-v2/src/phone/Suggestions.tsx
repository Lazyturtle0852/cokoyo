// 知り合いかも（フレンドタブと、フレンドが少ない人のホーム）
//
// 出すのは、フレンドのフレンド。共通のフレンドの名前を出す（申請するかどうかを決められるのは、そこなので）。
// フレンドが少ないとアプリを使う理由ができないので、FEW 人になるまでは目立つ所に出す。
// 「出さない」を押した相手は、この端末では二度と出さない。

import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../app/AppContext';
import { api } from '../api/client';
import type { Suggestion } from '../api/types';
import { Avatar } from './ui';
import { jp } from './jp';
import { Section } from './Section';

/** フレンドがこれより少ない人には、フレンドタブのいちばん上とホームにも出す */
export const FEW_FRIENDS = 5;
/** はじめに出す人数。残りは「もっと見る」 */
const FIRST = { home: 3, friends: 5 } as const;

/** 「出さない」を押した相手（この端末の中だけ） */
const HIDDEN_KEY = 'cokoyo-suggest-hidden:v1';
const readHidden = (): string[] => {
  try { return JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]') as string[]; } catch { return []; }
};
const addHidden = (userId: string) => {
  try { localStorage.setItem(HIDDEN_KEY, JSON.stringify([...new Set([...readHidden(), userId])].slice(-200))); }
  catch { /* 保存できない環境 */ }
};

/** 「佐藤さん・田中さんのフレンド」。多いときは3人まで出して「ほか」でとめる */
function mutualLine(s: Suggestion): string {
  const names = s.mutual.map((u) => `${u.displayName}さん`);
  const head = names.slice(0, 3).join('・');
  return names.length > 3 ? `${head}ほかのフレンド` : `${head}のフレンド`;
}

export function Suggestions({ place }: { place: 'home' | 'friends' }) {
  const { setTab, friends, run, reloadFriends, showToast } = useApp();
  const [list, setList] = useState<Suggestion[] | null>(null);
  const [all, setAll] = useState(false);
  const [hidden, setHidden] = useState<string[]>(readHidden);

  // フレンドが増えたり減ったりすると顔ぶれが変わるので、そのたびに取り直す
  const load = useCallback(() => {
    api.getSuggestions(true).then((r) => setList(r.suggestions)).catch(() => setList([]));
  }, []);
  useEffect(load, [load, friends?.friends.length]);

  const shown = (list ?? []).filter((s) => !hidden.includes(s.userId));
  if (!shown.length) return null;

  const request = (s: Suggestion) => run('知り合いかもから申請', async () => {
    await api.addFriendById(s.userId);
    await reloadFriends();
    setList((prev) => (prev ?? []).filter((x) => x.userId !== s.userId));
    showToast(`${s.displayName}さんに申請しました。相手が承認するとフレンドになります`);
  });

  const dismiss = (s: Suggestion) => {
    addHidden(s.userId);
    setHidden(readHidden());
  };

  const head = all ? shown : shown.slice(0, FIRST[place]);
  const few = (friends?.friends.length ?? 0) < FEW_FRIENDS;

  return jp(
    <Section id={`${place}.suggestions`} title="知り合いかも" aside={`${shown.length}人`}>
      <div className="card">
        {few && <p className="suggest-lead">フレンドが増えるほど、来ている人に気づけます。知っている人はいますか？</p>}
        {head.map((s) => (
          <div className="req" key={s.userId}>
            <Avatar userId={s.userId} name={s.displayName} avatar={s.avatar} off />
            <div className="fbody">
              <div className="fname">{s.displayName}</div>
              <div className="fmeta">{mutualLine(s)}</div>
            </div>
            <div className="req-actions">
              <button className="mini-btn primary" onClick={() => void request(s)}>申請</button>
              <button className="mini-btn" onClick={() => dismiss(s)}>出さない</button>
            </div>
          </div>
        ))}
        {shown.length > head.length && (
          <button className="btn btn-quiet" onClick={() => (place === 'home' ? setTab('friends') : setAll(true))}>ほかの{shown.length - head.length}人も見る</button>
        )}
        {place === 'friends' && (
          <p className="row-note">
            共通のフレンドがいる人を出しています。相手には、あなたがここを見たことは伝わりません。
            自分を出したくないときは、設定タブの「知り合いかもに出す」をオフにしてください。
          </p>
        )}
      </div>
    </Section>
  );
}
