// 自分のQRに入れる合言葉を、QRを見せている間だけ取り直し続ける
//
// 合言葉は2分で切れる（backend/src/friendQr.ts）。切れる前に新しいものへ替えるので、見せている間は
// いつ読み取ってもすぐフレンドになる。スマホは画面を閉じている間タイマーが止まるので、戻ったときにも取り直す。

import { useEffect, useState } from 'react';
import { api } from '../api/client';

type FriendQr = { state: 'loading' } | { state: 'ready'; token: string } | { state: 'offline' };

const RETRY_MS = 4000;
/** 返事がこれより遅ければ、つながらないとみなす */
const TIMEOUT_MS = 8000;

const withTimeout = <T,>(p: Promise<T>) => new Promise<T>((resolve, reject) => {
  const t = window.setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS);
  p.then(resolve, reject).finally(() => window.clearTimeout(t));
});

export function useFriendQr(active: boolean): FriendQr {
  const [qr, setQr] = useState<FriendQr>({ state: 'loading' });

  useEffect(() => {
    if (!active) return;
    let alive = true;
    let timer = 0;
    let expiresAt = 0;
    let turn = 0;
    const load = async () => {
      window.clearTimeout(timer);
      const mine = ++turn;
      // 切れた合言葉のQRは見せない（読み取っても申請にしかならない）
      // つながらない間は、取り直すたびに表示が消えないよう、申請用のQRのままにする
      if (Date.now() >= expiresAt) setQr((now) => (now.state === 'offline' ? now : { state: 'loading' }));
      let next = RETRY_MS;
      try {
        const asked = Date.now();
        const r = await withTimeout(api.getFriendQr());
        if (!alive || mine !== turn) return;
        expiresAt = asked + r.expiresInMs;
        setQr({ state: 'ready', token: r.token });
        next = r.expiresInMs / 2;
      } catch {
        if (!alive || mine !== turn) return;
        // まだ切れていなければ、いまのQRのまま取り直す
        if (Date.now() >= expiresAt) setQr({ state: 'offline' });
      }
      timer = window.setTimeout(() => void load(), next);
    };
    const onVisible = () => { if (document.visibilityState === 'visible') void load(); };
    void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      setQr({ state: 'loading' });
    };
  }, [active]);

  return qr;
}
