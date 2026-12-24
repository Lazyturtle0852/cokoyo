// ホームの「YO！を通知で受け取る」の誘い
//
// 出すのは、フレンドと自分がどちらもキャンパスにいると分かったとき（YO！の意味が伝わる場面）だけ。
// 「あとで」を押したら、2週間は出さない。

import { useEffect, useState } from 'react';
import { useApp } from '../app/AppContext';
import { api } from '../api/client';
import { enablePush, pushEnabled, pushSupport } from '../app/push';
import { jp } from './jp';

const KEY = 'cokoyo-push-nudge:v1';
const REST_MS = 14 * 24 * 60 * 60 * 1000;
const resting = () => { try { return Date.now() - Number(localStorage.getItem(KEY) ?? 0) < REST_MS; } catch { return true; } };

export function PushNudge({ friend }: { friend: string }) {
  const { me, showToast } = useApp();
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const userId = me?.userId;

  useEffect(() => {
    if (!userId || pushSupport() !== 'ok' || Notification.permission === 'denied' || resting()) return;
    let alive = true;
    void Promise.all([api.getPushKey(), pushEnabled(userId)])
      .then(([r, on]) => { if (alive && !on) setKey(r.publicKey); })
      .catch(() => { /* 使えない環境では出さない */ });
    return () => { alive = false; };
  }, [userId]);

  if (!key || !userId) return null;
  const rest = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch { /* 保存できない環境 */ } setKey(null); };
  const turnOn = async () => {
    if (busy) return;
    setBusy(true);
    try { await enablePush(key, userId); setKey(null); showToast('通知をオンにしました'); }
    catch (e) { showToast(e instanceof Error ? e.message : '通知を設定できませんでした'); }
    finally { setBusy(false); }
  };
  return jp(
    <div className="card nudge" role="note">
      <p className="nudge-title">{friend}さんのYO！に、すぐ気づけるように</p>
      <p className="row-note">知らせるのは、フレンドにYO！されたときと、フレンド申請が届いたときだけです。YO！のときはロック画面にフレンドの名前が出るので、自分の端末でだけオンにしてください。</p>
      <div className="inline-actions">
        <button className="mini-btn primary" onClick={() => void turnOn()} disabled={busy}>通知をオンにする</button>
        <button className="mini-btn" onClick={rest}>あとで</button>
      </div>
    </div>
  );
}
