// 端末（MACアドレス）の登録。初回の登録（Onboarding）と、設定（Settings）の両方で使う
//
//   1. 設定アプリで番号をコピーする … 見る場所を、設定画面の見本で示す
//   2. 戻って「貼り付ける」を押す   … 読めたら、そのまま登録する
//   3. その場で在校を確かめる       … 見つかったか、まだなら何をすればよいかを出す
//
// 設定アプリに移ると、この画面は見えなくなる。手順を何枚にも分けると覚えきれないので、
// 1画面に収める。ことばは、設定画面に出ているとおりに書く。

import { useState, type ReactNode } from 'react';
import { useApp } from '../app/AppContext';
import { deviceOs } from '../app/browser';
import { macProblem, readMac } from '../app/mac';
import { api, callLog, type ApiError } from '../api/client';
import { deviceLabel, GUIDE, WifiSetup, type Os } from './MacGuide';
import { Icon } from './ui';

type Where = 'here' | 'away' | 'never';

/** 設定画面で、番号の横に書いてある名前 */
const ADDRESS: Record<Os, string> = {
  ios: 'Wi-Fiアドレス', android: 'MACアドレス', mac: 'Wi-Fiアドレス', windows: '物理アドレス (MAC)',
};

export function DeviceSetup({ head, onDone, onLater, later }: {
  /** 手順の上に出す見出し。登録した後は消える */
  head?: ReactNode;
  /** 登録できて、結果も見終わった */
  onDone(): void;
  /** 今は登録しない */
  onLater?(): void;
  later?: string;
}) {
  const { me, setMe, forgetCheck, check } = useApp();
  const [os, setOs] = useState<Os>(deviceOs);
  const [where, setWhere] = useState<Where>('here');
  const [picking, setPicking] = useState(false);
  const [typing, setTyping] = useState(os === 'android');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [doubt, setDoubt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'present' | 'absent' | 'unknown' | null>(null);
  const address = ADDRESS[os];

  const save = async (mac: string) => {
    setBusy(true); setError(''); setDoubt(null);
    callLog.begin('端末を登録');
    try {
      const same = me?.macs.filter((m) => m.label.startsWith(deviceLabel(os))).length ?? 0;
      await api.addMac(mac, same ? `${deviceLabel(os)} ${same + 1}` : deviceLabel(os));
      setMe(await api.getMe());
      forgetCheck();
      setText('');
      const r = await check(true);
      setResult(r?.me.presence ?? 'unknown');
    } catch (e) {
      const { code, message } = e as ApiError;
      setError(code === 'mac_taken' && me?.macs.length ? 'このアドレスは、もう登録してあります' : message);
    } finally { setBusy(false); }
  };

  const read = (value: string) => {
    if (busy) return;
    const r = readMac(value);
    if (!r.ok) { setDoubt(null); setError(macProblem(r.reason, address)); return; }
    // iPhone・Android は、WiFiごとに別の番号を作る。本体の番号を写してくる人が多いので、確かめる
    if (r.hardware && (os === 'ios' || os === 'android')) { setError(''); setDoubt(r.mac); return; }
    void save(r.mac);
  };

  const paste = async () => {
    setError('');
    try { read(await navigator.clipboard.readText()); }
    catch { setTyping(true); setError('自動で貼り付けられませんでした。下の欄を長押しして「ペースト」を選んでください'); }
  };

  if (result) return <Result result={result} onDone={onDone} away={where === 'away'} onAgain={() => { setResult(null); setWhere('here'); }} />;

  const pickOs = (o: Os) => { setOs(o); setPicking(false); setError(''); setDoubt(null); setTyping(o === 'android'); };

  return (
    <div className="setup">
      {head}
      <div className="setup-os">
        <span>{GUIDE[os].label}での登録</span>
        <button className="link-btn" aria-expanded={picking} onClick={() => setPicking(!picking)}>ほかの端末にする</button>
      </div>
      {picking && (
        <div className="seg four" role="tablist" aria-label="端末の種類">
          {(Object.keys(GUIDE) as Os[]).map((o) => (
            <button key={o} role="tab" className={os === o ? 'on' : ''} aria-selected={os === o} onClick={() => pickOs(o)}>{GUIDE[o].label}</button>
          ))}
        </div>
      )}

      <div className="seg" role="tablist" aria-label="いまいる場所">
        {([['here', 'キャンパス内'], ['away', 'キャンパス外'], ['never', 'WiFi未設定']] as const).map(([w, label]) => (
          <button key={w} role="tab" className={where === w ? 'on' : ''} aria-selected={where === w} onClick={() => setWhere(w)}>{label}</button>
        ))}
      </div>

      {where === 'never' ? <WifiSetup os={os} onDone={() => setWhere('here')} /> : <>
        <Shots os={os} away={where === 'away'} />

        {doubt ? (
          <div className="notice" role="alertdialog" aria-label="アドレスの確認">
            <p><b>スマホ本体の番号かもしれません</b></p>
            <p>「設定 › 一般 › 情報」などに出ている番号では、見つけられません。WiFiの設定の中にある「{address}」をコピーしてください。</p>
            <div className="inline-actions">
              <button className="mini-btn primary" onClick={() => setDoubt(null)}>コピーし直す</button>
              <button className="mini-btn" onClick={() => void save(doubt)}>このまま登録</button>
            </div>
          </div>
        ) : !typing ? (
          <button className="btn btn-primary" onClick={() => void paste()} disabled={busy}>
            {busy ? '登録しています…' : 'コピーした番号を貼り付ける'}
          </button>
        ) : (
          <>
            <label className="field-label" htmlFor="setupMac">{address}</label>
            <input className="field mono" id="setupMac" placeholder="例）a2:3f:9c:1b:7e:44" value={text} autoComplete="off" autoCapitalize="off" spellCheck={false}
              aria-describedby="setupErr" onChange={(e) => { setText(e.target.value); setError(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter') read(text); }} />
            <button className="btn btn-primary" onClick={() => read(text)} disabled={busy || !text.trim()}>{busy ? '登録しています…' : '登録する'}</button>
          </>
        )}
        {!typing && !doubt && os === 'ios' && !error && <p className="setup-tip">「ペースト」と出たら、それも押してください</p>}
        <p className="field-err" id="setupErr" role="alert">{error}</p>
        <div className="setup-sub">
          <button className="link-btn" onClick={() => { setTyping(!typing); setError(''); }}>{typing ? '貼り付けボタンを使う' : '手で入力する'}</button>
          {onLater && <button className="link-btn" onClick={onLater} disabled={busy}>{later ?? 'あとで登録する'}</button>}
        </div>
        <details className="manual">
          <summary>見つからない・画面が違うとき</summary>
          <ol className="steps">{(where === 'away' ? GUIDE[os].away : GUIDE[os].here).map((item, i) => <li key={i}><span>{item}</span></li>)}</ol>
          {[where === 'away' ? GUIDE[os].awayNote : GUIDE[os].note].map((n) => n && <p className="row-note" key={n}>{n}</p>)}
          <p className="row-note">番号は、WiFi（keiomobile2・eduroam・CNS）ごとに違います。ふだん使うものを1つ登録すれば大丈夫です。</p>
        </details>
        <p className="setup-why">この番号は、あなたの端末がキャンパスのWiFiにいるかを見るためだけに使います。フレンドには見えません。</p>
      </>}
    </div>
  );
}

/** 登録した直後の結果 */
function Result({ result, away, onDone, onAgain }: { result: 'present' | 'absent' | 'unknown'; away: boolean; onDone(): void; onAgain(): void }) {
  const ok = result === 'present';
  return (
    <div className="setup setup-result">
      <div className="done-mark"><Icon.Check /></div>
      <h2 className="ob-title">{ok ? '見つかりました！' : '登録できました'}</h2>
      <p className="ob-lead">{ok
        ? 'あなたがキャンパスにいることが、フレンドに伝わるようになりました。'
        : away ? '次にキャンパスのWiFiにつながると、来たことがフレンドに伝わります。'
        : 'WiFiにつないだばかりだと、まだ見つかりません。10分ほどたったら、ホームで在校確認を押してみてください。'}</p>
      {!ok && !away && <p className="row-note">それでも出ないときは、別のWiFiの番号かもしれません。<button className="link-btn" onClick={onAgain}>登録し直す</button></p>}
      <button className="btn btn-primary" onClick={onDone}>つぎへ</button>
    </div>
  );
}

/** 設定画面の見本。押す所・見る所だけを色で囲む */
function Shots({ os, away }: { os: Os; away: boolean }) {
  const net = 'keiomobile2';
  const a = ADDRESS[os];
  const last = os === 'android' ? 'この番号を写す' : os === 'windows' || os === 'mac' ? 'この番号をコピー' : '長押しして「コピー」';
  const steps: { say: ReactNode; rows: [string, ReactNode, boolean?][] }[] = {
    ios: [
      { say: away ? <>設定 › <b>Wi-Fi</b> を開き、右上の<b>「編集」</b>を押す</> : <>設定 › <b>Wi-Fi</b> を開く</>, rows: [] as [string, ReactNode, boolean?][] },
      { say: <>キャンパスのWiFiの右の <b>ⓘ</b> を押す</>, rows: [[away ? net : `✓ ${net}`, <i className="tap">ⓘ</i>] as [string, ReactNode]] },
      { say: <><b>{a}</b>を{last}<small>上が「ローテーション」なら、先に「固定」へ</small></>, rows: [['プライベートWi-Fiアドレス', '固定'], [a, 'A2:3F:9C:…', true]] as [string, ReactNode, boolean?][] },
    ],
    android: [
      { say: <>設定 › <b>ネットワークとインターネット</b> › <b>インターネット</b></>, rows: [] as [string, ReactNode, boolean?][] },
      { say: <>{away ? <>「保存済みネットワーク」から</> : null}キャンパスのWiFiの<b>歯車</b>を押す</>, rows: [[net, <i className="tap">⚙︎</i>] as [string, ReactNode]] },
      { say: <>下のほうの<b>{a}</b>を写す</>, rows: [[a, 'a2:3f:9c:…', true]] as [string, ReactNode, boolean?][] },
    ],
    mac: [
      { say: <>システム設定 › <b>Wi-Fi</b> を開く</>, rows: [] as [string, ReactNode, boolean?][] },
      { say: <>キャンパスのWiFiの<b>「詳細…」</b>を押す</>, rows: [[net, <i className="tap">詳細…</i>] as [string, ReactNode]] },
      { say: <><b>{a}</b>をコピー<small>上が「ローテーション」なら、先に「固定」へ</small></>, rows: [['プライベートWi-Fiアドレス', '固定'], [a, 'a2:3f:9c:…', true]] as [string, ReactNode, boolean?][] },
    ],
    windows: [
      { say: <>設定 › <b>ネットワークとインターネット</b> › <b>Wi-Fi</b></>, rows: [] as [string, ReactNode, boolean?][] },
      { say: <>キャンパスのWiFiの<b>「プロパティ」</b>を押す</>, rows: [[`${net} のプロパティ`, <i className="tap">›</i>] as [string, ReactNode]] },
      { say: <><b>{a}</b>をコピー</>, rows: [['ランダムなハードウェアアドレス', 'オン'], [a, 'A2-3F-9C-…', true]] as [string, ReactNode, boolean?][] },
    ],
  }[os];
  return (
    <ol className="shots">
      {steps.map((s, i) => (
        <li key={i}>
          <p>{s.say}</p>
          {s.rows.length > 0 && (
            <div className="shot" aria-hidden="true">
              {s.rows.map(([k, v, hl]) => <div className={hl ? 'hl' : ''} key={k}><span>{k}</span><span>{v}</span></div>)}
            </div>
          )}
        </li>
      ))}
    </ol>
  );
}
