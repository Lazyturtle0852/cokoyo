// フレンド：届いている申請・追加・フレンド（ベストフレンド／ブロック）・承認待ち（ブロック中の人は設定タブ）

import { useState } from 'react';
import { useApp } from '../app/AppContext';
import { api } from '../api/client';
import type { Friend } from '../api/types';
import { GroupsCard } from './Groups';
import { InstagramCard } from './InstagramCard';
import { Section } from './Section';
import { FEW_FRIENDS, Suggestions } from './Suggestions';
import { Avatar, fullDate, Icon } from './ui';

export function Friends() {
  const { friends, run, reloadFriends, showToast, openAddSheet } = useApp();
  const [expanded, setExpanded] = useState<string | null>(null);
  const [armedBlock, setArmedBlock] = useState<string | null>(null);
  if (!friends) return null;

  const { requests } = friends;
  const incomingBest = friends.friends.filter((f) => f.best === 'incoming');

  const act = (name: string, fn: () => Promise<string>) =>
    run(name, async () => { const message = await fn(); await reloadFriends(); showToast(message); });

  const acceptRequest = (id: string) => act('フレンド申請を承認', async () => `${(await api.acceptRequest(id)).user.displayName}さんとフレンドになりました`);
  const declineRequest = (id: string) => act('フレンド申請を断る', async () => { await api.declineRequest(id); return '申請を断りました'; });
  // 出した申請を取り消す（相手が承認する前なら、いつでも消せる）
  const cancelRequest = (id: string) => act('申請を取り消す', async () => { await api.declineRequest(id); return '申請を取り消しました'; });
  const requestBest = (f: Friend, label: string) => act(`ベストフレンドを${label}`, async () => {
    const r = await api.requestBest(f.userId);
    return r.best === 'best' ? `${f.displayName}さんとベストフレンドになりました` : `${f.displayName}さんにベストフレンドを申請しました`;
  });
  const endBest = (f: Friend, label: '取り消し' | '断る' | 'やめる') => act(`ベストフレンドを${label}`, async () => {
    await api.endBest(f.userId);
    return { 取り消し: '申請を取り消しました', 断る: '申請を断りました', やめる: `${f.displayName}さんとのベストフレンドをやめました` }[label];
  });
  const block = async (f: Friend) => {
    const ok = await act('ブロック', async () => { await api.block(f.userId); return `${f.displayName}さんをブロックしました`; });
    if (ok) { setExpanded(null); setArmedBlock(null); }
  };

  const few = friends.friends.length < FEW_FRIENDS;
  const hasRequests = requests.incoming.length + incomingBest.length > 0;

  return (
    <>
      {hasRequests && (
        <Section id="friends.incoming" title="届いている申請" aside={`${requests.incoming.length + incomingBest.length}件`}>
          <div className="card">
            {requests.incoming.map((r) => (
              <div className="req" key={r.requestId}>
                <Avatar userId={r.userId} name={r.displayName} avatar={r.avatar} />
                <div className="fbody"><div className="fname">{r.displayName}</div><div className="fmeta">フレンド申請</div></div>
                <div className="req-actions">
                  <button className="mini-btn primary" onClick={() => void acceptRequest(r.requestId)}>承認</button>
                  <button className="mini-btn" onClick={() => void declineRequest(r.requestId)}>断る</button>
                </div>
              </div>
            ))}
            {incomingBest.map((f) => (
              <div className="req" key={`best-${f.userId}`}>
                <Avatar userId={f.userId} name={f.displayName} avatar={f.avatar} />
                <div className="fbody"><div className="fname">{f.displayName}</div><div className="fmeta best-meta">ベストの申請</div></div>
                <div className="req-actions">
                  <button className="mini-btn best" onClick={() => void requestBest(f, '承認')}>承認</button>
                  <button className="mini-btn" onClick={() => void endBest(f, '断る')}>断る</button>
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}

      <button className="btn btn-primary btn-add" onClick={() => openAddSheet()}><Icon.Plus />フレンドを追加</button>
      {few && <Suggestions />}
      {few && <GroupsCard />}
      <InstagramCard />

      <Section id="friends.list" title="フレンド" aside={`${friends.friends.length}人`}>
      <div className="card">
        {friends.friends.length === 0 && <div className="pt-empty">まずは、キャンパスでよく会う1人を誘ってみよう</div>}
        {friends.friends.map((f) => {
          const open = expanded === f.userId;
          const armed = armedBlock === f.userId;
          return (
            <div className={`frow${open ? ' open' : ''}`} key={f.userId}>
              <button className="frow-head" aria-expanded={open}
                onClick={() => { setExpanded(open ? null : f.userId); setArmedBlock(null); }}>
                <Avatar userId={f.userId} name={f.displayName} avatar={f.avatar} />
                <span className="fbody">
                  <span className="fname">
                    {f.displayName}
                    {f.best === 'best' && <span className="star">ベスト</span>}
                    {f.best === 'outgoing' && <span className="pending">ベスト申請中</span>}
                    {f.best === 'incoming' && <span className="pending">申請が届いています</span>}
                  </span>
                  <span className="fmeta">{fullDate(f.friendsSince)}からフレンド</span>
                </span>
                <span className="chev"><Icon.Chevron /></span>
              </button>
              {open && (
                <div className="frow-body">
                  {f.best === 'none' && (
                    <>
                      <button className="row-btn" onClick={() => void requestBest(f, '申請')}>ベストフレンドを申請</button>
                      <p className="row-note">承認されると、お互いにいる建物も見えます</p>
                    </>
                  )}
                  {f.best === 'outgoing' && <button className="row-btn" onClick={() => void endBest(f, '取り消し')}>ベストフレンドの申請を取り消す</button>}
                  {f.best === 'incoming' && <button className="row-btn best" onClick={() => void requestBest(f, '承認')}>ベストフレンドの申請を承認</button>}
                  {f.best === 'best' && (
                    <>
                      <button className="row-btn" onClick={() => void endBest(f, 'やめる')}>ベストフレンドをやめる</button>
                      <p className="row-note">やめると、お互いにいる建物は見えなくなります</p>
                    </>
                  )}
                  {armed ? (
                    <div className="confirm">
                      <p>{f.displayName}さんをブロックしますか？ お互いの在校が見えなくなります。相手には知らせず、相手からは「いません」に見えます。</p>
                      <div className="confirm-actions">
                        <button className="mini-btn danger" onClick={() => void block(f)}>ブロックする</button>
                        <button className="mini-btn" onClick={() => setArmedBlock(null)}>やめる</button>
                      </div>
                    </div>
                  ) : (
                    <button className="row-btn danger" onClick={() => setArmedBlock(f.userId)}>ブロック</button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      </Section>

      {!few && <Suggestions />}
      {!few && <GroupsCard />}

      {requests.outgoing.length > 0 && (
        <Section id="friends.outgoing" title="承認待ち" aside={`${requests.outgoing.length}件`}>
          <div className="card">
            {requests.outgoing.map((r) => (
              <div className="req" key={r.requestId}>
                <Avatar userId={r.userId} name={r.displayName} avatar={r.avatar} off />
                <div className="fbody"><div className="fname">{r.displayName}</div><div className="fmeta">相手の承認を待っています</div></div>
                <div className="req-actions">
                  <button className="mini-btn" onClick={() => void cancelRequest(r.requestId)}>取り消す</button>
                </div>
              </div>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}
