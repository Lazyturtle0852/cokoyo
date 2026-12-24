// 設定の「通知」：YO！やフレンド申請が届いたら、この端末に知らせる

import { useEffect, useState } from 'react';
import { useApp } from '../app/AppContext';
import { api } from '../api/client';
import { disablePush, enablePush, pushEnabled, pushSupport } from '../app/push';
import { jp } from './jp';

export function PushSetting() {
  const { me, showToast } = useApp();
  const support = pushSupport();
  // undefined: 調べている  null: このサーバーでは使えない
  const [key, setKey] = useState<string | null | undefined>(undefined);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api.getPushKey().then((r) => { if (alive) setKey(r.publicKey); }).catch(() => { if (alive) setKey(null); });
    if (me) pushEnabled(me.userId).then((v) => { if (alive) setOn(v); }).catch(() => { /* 使えない環境 */ });
    return () => { alive = false; };
  }, [me?.userId]);

  if (!me || key === undefined || key === null) return null;

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (on) {
        await disablePush();
        setOn(false);
        showToast('通知をオフにしました');
      } else {
        await enablePush(key, me.userId);
        setOn(true);
        showToast('通知をオンにしました');
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : '通知を設定できませんでした');
    } finally {
      setBusy(false);
    }
  };

  return jp(<>
    <div className="sec"><h3>通知</h3></div>
    <div className="card">
      <div className="kv">
        <div>
          <div className="push-title">YO！とフレンド申請を知らせる</div>
          <div className="row-note">
            YO！の通知には、フレンドの名前がロック画面に出ます。申請の通知には、名前は出ません。
          </div>
        </div>
        {support === 'ok' && (
          <button className="swbtn" aria-pressed={on} disabled={busy} onClick={() => void toggle()}>
            <span className={`switch${on ? ' on' : ''}`} />{on ? 'オン' : 'オフ'}
          </button>
        )}
      </div>
      {support === 'ios-install' && (
        <p className="row-note push-note">
          iPhoneでは、ホーム画面に追加したCOKOYOから通知を受け取れます。
          Safariの共有ボタン（□に↑）→「ホーム画面に追加」をして、追加したアイコンから開き、ここでオンにしてください。
        </p>
      )}
      {support === 'unsupported' && <p className="row-note push-note">このブラウザは通知に対応していません。</p>}
    </div>
  </>);
}
