// はじめての登録（表示名 → 誘ってくれた人への申請 → 端末 → ホーム画面に追加）。
//
// 表示名を送った時点で登録は終わる。そのあとは、どこでやめてもホームから続きができる。
//
// ホーム画面への追加は最後に置く。iPhone では、追加したアイコンから開くと Safari とは別の
// 入れ物になり、預かっていた招待（src/app/invite.ts）が引き継がれない。先に追加してもらうと、
// 誘われて来た人が、だれに誘われたか分からないまま始まってしまう。

import { useEffect, useRef, useState } from 'react';
import { useApp } from '../app/AppContext';
import { useInstall } from '../app/install';
import { clearPendingInvite, pendingInvite } from '../app/invite';
import { api, callLog, type ApiError } from '../api/client';
import type { InviteResponse } from '../api/types';
import { DeviceSetup } from './DeviceSetup';
import { InstallStep } from './Install';
import { markNewsSeen } from './NewsCard';
import { Avatar } from './ui';
import { jp } from './jp';

type Step = 'name' | 'invite' | 'device' | 'install';

export function Onboarding() {
  const { completeRegistration, finishOnboarding, initialDisplayName, friends, me } = useApp();
  const { canOffer } = useInstall();
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState(initialDisplayName);
  const [host, setHost] = useState<(InviteResponse & { key: string }) | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  useEffect(() => { contentRef.current?.scrollTo({ top: 0 }); }, [step]);
  const go = (next: Step) => { setError(''); setStep(next); };

  const finish = () => { markNewsSeen(); finishOnboarding('home'); };
  const afterDevice = () => (canOffer ? go('install') : finish());

  const submitName = async () => {
    if (!name.trim() || busy) return;
    setBusy(true); setError('');
    callLog.begin('初回登録');
    try {
      // 登録はできたのに、続きの読み込みで失敗して押し直したときは、そのまま先へ進める
      await api.completeOnboarding(name.trim()).catch((e) => { if ((e as ApiError).code !== 'already_onboarded') throw e; });
      await completeRegistration();
      const key = pendingInvite();
      // 招待の相手が見つからなくても、登録は止めない（預かりは残るので、ホームに入ったところでもう一度確かめる）
      const found = key ? await api.getInvite(key).catch(() => null) : null;
      setHost(found && { ...found, key });
      go(found && (found.relation === 'none' || found.relation === 'incoming') ? 'invite' : 'device');
    } catch (e) { setError((e as ApiError).message); }
    finally { setBusy(false); }
  };

  const answerInvite = async (yes: boolean) => {
    if (busy) return;
    setBusy(true); setError('');
    callLog.begin('招待の相手にフレンド申請');
    try {
      if (yes && host) { await api.addFriend(host.key, 'link'); await completeRegistration(); }
      clearPendingInvite();
      go('device');
    } catch (e) { setError((e as ApiError).message); }
    finally { setBusy(false); }
  };

  if (step === 'install') return <InstallStep onNext={finish} />;

  if (step === 'name') return jp(
    <div className="content ob" ref={contentRef}>
      <h2 className="ob-title">フレンドに見える名前</h2>
      <p className="ob-lead">フレンドが見て、あなただと分かる名前にしてください。あとから変えられます。</p>
      <label className="field-label" htmlFor="obName">表示名</label>
      <input className="field" id="obName" maxLength={20} placeholder="例）ゆうき" value={name} autoComplete="nickname"
        onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') void submitName(); }} />
      <p className="field-err" role="alert">{error}</p>
      <button className="btn btn-primary" onClick={() => void submitName()} disabled={!name.trim() || busy}>{busy ? '登録しています…' : 'つぎへ'}</button>
    </div>
  );

  if (step === 'invite' && host) {
    const { user, relation } = host;
    return jp(
      <div className="content ob ob-done" ref={contentRef}>
        <div className="ob-host"><Avatar userId={user.userId} name={user.displayName} avatar={user.avatar} /></div>
        <h2 className="ob-title">{user.displayName}さんからの招待です</h2>
        <p className="ob-lead">{relation === 'incoming'
          ? 'フレンドになると、おたがいがキャンパスにいるか分かります。'
          : '申請して承認されると、おたがいがキャンパスにいるか分かります。'}</p>
        <p className="field-err" role="alert">{error}</p>
        <button className="btn btn-primary" onClick={() => void answerInvite(true)} disabled={busy}>
          {busy ? '送っています…' : relation === 'incoming' ? 'フレンドになる' : 'フレンド申請する'}
        </button>
        <button className="btn btn-quiet" onClick={() => void answerInvite(false)} disabled={busy}>今はしない</button>
      </div>
    );
  }

  const mate = friends?.friends[0]?.displayName;
  return jp(
    <div className="content ob" ref={contentRef}>
      {me && <DeviceSetup onDone={afterDevice} onLater={afterDevice} head={<>
        <h2 className="ob-title"><span className="ph">キャンパスに来たことを、</span><span className="ph">{mate ? `${mate}さん` : 'フレンド'}に伝えよう</span></h2>
        <p className="ob-lead">スマホのWiFi用の番号を1つ登録するだけです。電話番号は使いません。</p>
      </>} />}
    </div>
  );
}
