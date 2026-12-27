import { useState } from 'react';
import { useApp } from '../app/AppContext';
import { api, rememberLoginEmail } from '../api/client';
import { disablePush } from '../app/push';
import { macProblem, readMac } from '../app/mac';
import { config, useMockBackend } from '../config';
import { AvatarPicker } from './AvatarPicker';
import { Feedback } from './Feedback';
import { DeviceSetup } from './DeviceSetup';
import { PushSetting } from './PushSetting';
import { SlimeColorPicker } from './SlimeColorPicker';
import { Avatar, fullDate } from './ui';
import { jp } from './jp';


export function Settings() {
  const { me, friends, reloadFriends, run, setMe, setTab, showToast, restart, forgetCheck } = useApp();
  // 端末が1台も無い人には、はじめから登録の欄を開いておく
  const first = me?.macs.length === 0;
  const [editingName, setEditingName] = useState(false);
  const [name, setName] = useState('');
  const [editingMacId, setEditingMacId] = useState<number | 'new' | null>(first ? 'new' : null);
  const [mac, setMac] = useState('');
  const [label, setLabel] = useState('');
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [armedLeave, setArmedLeave] = useState(false);
  if (!me) return null;

  const refreshMe = async () => setMe(await api.getMe());
  const saveName = async () => {
    const ok = await run('表示名を変更', async () => { setMe(await api.updateMe({ displayName: name })); showToast('表示名を変更しました'); });
    if (ok) setEditingName(false);
  };
  const saveMac = async () => {
    if (typeof editingMacId !== 'number') return;
    const r = mac.trim() ? readMac(mac) : null;
    if (r && !r.ok) { showToast(macProblem(r.reason, 'Wi-Fiアドレス')); return; }
    const ok = await run('端末を保存', async () => {
      await api.editMac(editingMacId, { mac: r?.ok ? r.mac : undefined, label: label.trim() });
      await refreshMe();
      // 前の確認は、変えたあとのアドレスを見ていない。「キャンパス外です」のまま残さない
      if (r) forgetCheck();
      showToast('端末を保存しました');
    });
    if (ok) { setEditingMacId(null); setMac(''); setLabel(''); }
  };
  const removeMac = async () => {
    if (deleteId === null) return;
    const ok = await run('端末を削除', async () => { await api.deleteMac(deleteId); await refreshMe(); showToast('端末を削除しました'); });
    if (ok) setDeleteId(null);
  };
  /** この端末の通知を止めてからサーバーに伝え、端末に残した在校確認の記録も消す */
  const signOut = async (label: string, call: () => Promise<unknown>) => {
    await run(label, async () => {
      // ログアウトした端末には、もう通知を送らない（全端末・退会のときは、ほかの端末の分をサーバーが消す）
      await disablePush();
      rememberLoginEmail(null);
      await call();
      try { [localStorage, sessionStorage].forEach((st) => Object.keys(st).filter((key) => key.startsWith('cokoyo-lastcheck:')).forEach((key) => st.removeItem(key))); } catch { /* 保存できない環境 */ }
      await restart();
    });
  };
  const unblock = (userId: string, name: string) => run('ブロックを解除', async () => { await api.unblock(userId); await reloadFriends(); showToast(`${name}さんのブロックを解除しました`); });
  const logout = (all: boolean) => signOut(all ? '全端末からログアウト' : 'ログアウト', all ? api.logoutAll : api.logout);

  return jp(<>
    <div className="sec"><h3>プロフィール</h3></div>
    <div className="card">
      {editingName ? <>
        <label className="field-label" htmlFor="nameEdit">表示名</label>
        <input className="field" id="nameEdit" maxLength={20} value={name} autoFocus onChange={(e) => setName(e.target.value)} />
        <div className="inline-actions"><button className="mini-btn primary" onClick={() => void saveName()}>保存</button><button className="mini-btn" onClick={() => setEditingName(false)}>やめる</button></div>
      </> : <div className="kv"><div><div className="k">表示名</div><div className="v">{me.displayName}</div></div><button className="mini-btn" onClick={() => { setName(me.displayName); setEditingName(true); }}>変更</button></div>}
      <AvatarPicker />
      <SlimeColorPicker />
    </div>

    <PushSetting />

    <div className="sec" id="devices"><h3>キャンパスの検知</h3><span>{me.macs.length} / 5台</span></div>
    <div className="card">
      <p className="row-note">キャンパスのWiFiにつながると、在校になります</p>
      {me.macs.length === 0 && <p className="row-note">まだ端末がありません</p>}
      {me.macs.map((item) => <div className="mac-device" key={item.id}>
        <div className="kv"><div><div className="k">{item.label}</div><div className="v mono">{item.macMasked}</div></div>
          <button className="mini-btn" onClick={() => { setEditingMacId(item.id); setLabel(item.label); setMac(''); }}>編集</button></div>
        <p className="row-note">{fullDate(item.registeredAt)}に登録</p>
        <button className="mini-btn" disabled={me.macs.length <= 1} onClick={() => setDeleteId(item.id)}>削除</button>
      </div>)}
      {editingMacId === 'new' && (
        <DeviceSetup later="やめる" onLater={me.macs.length ? () => setEditingMacId(null) : undefined}
          onDone={() => { setEditingMacId(null); setTab('home'); }} />
      )}
      {typeof editingMacId === 'number' && <div className="mac-editor">
        <h4>端末を編集</h4>
        <label className="field-label" htmlFor="macLabel">端末の名前</label>
        <input className="field" id="macLabel" maxLength={30} value={label} onChange={(e) => setLabel(e.target.value)} />
        <label className="field-label" htmlFor="macValue">MACアドレス（変更する場合のみ）</label>
        <input className="field mono" id="macValue" value={mac} placeholder="例）a2:3f:9c:1b:7e:44" autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(e) => setMac(e.target.value)} />
        <div className="inline-actions"><button className="mini-btn primary" onClick={() => void saveMac()}>保存</button><button className="mini-btn" onClick={() => setEditingMacId(null)}>やめる</button></div>
      </div>}
      {deleteId !== null && <div className="notice" role="alertdialog" aria-label="端末の削除確認">
        <p>この端末を削除すると、在校判定に使われなくなります。</p>
        <div className="inline-actions"><button className="mini-btn primary" onClick={() => void removeMac()}>削除する</button><button className="mini-btn" onClick={() => setDeleteId(null)}>やめる</button></div>
      </div>}
      {editingMacId === null && <button className="btn btn-quiet" disabled={me.macs.length >= 5} onClick={() => setEditingMacId('new')}>端末を追加</button>}
    </div>

    <div className="sec"><h3>アカウント</h3></div>
    <div className="card">
      <div className="kv"><div><div className="k">Googleアカウント</div><div className="v account-email">{me.email}</div></div></div>
      <button className="btn btn-quiet" onClick={() => void logout(false)}>ログアウト</button>
      <details className="manual">
        <summary>そのほかの操作</summary>
      <button className="btn btn-quiet" onClick={() => void logout(true)}>すべての端末からログアウト</button>
      {armedLeave ? <div className="confirm" role="alertdialog" aria-label="退会の確認">
        <p>退会すると、表示名・プロフィール画像・登録した端末の MAC アドレス・フレンド・ポイントがすべて消え、元に戻せません。フレンドの画面からもあなたが消えます。</p>
        <div className="confirm-actions">
          <button className="mini-btn danger" onClick={() => void signOut('退会', api.deleteAccount)}>退会する</button>
          <button className="mini-btn" onClick={() => setArmedLeave(false)}>やめる</button>
        </div>
      </div> : <button className="row-btn danger" onClick={() => setArmedLeave(true)}>退会する</button>}
      </details>
    </div>

    <div className="sec"><h3>知り合いかも</h3></div>
    <div className="card">
      <div className="kv">
        <div>
          <div className="k">知り合いかもに出す</div>
          <div className="row-note">
            オフでも、共通のフレンドとグループの一覧には名前が出ます
          </div>
        </div>
        <button className="swbtn" aria-pressed={me.discoverable}
          onClick={() => void run('知り合いかもの設定', async () => {
            setMe(await api.updateMe({ discoverable: !me.discoverable }));
            showToast(me.discoverable ? '知り合いかもに出さないようにしました' : '知り合いかもに出るようにしました');
          })}>
          <span className={`switch${me.discoverable ? ' on' : ''}`} />{me.discoverable ? 'オン' : 'オフ'}
        </button>
      </div>
    </div>

    {!!friends?.blocked.length && <>
      <div className="sec"><h3>ブロック中</h3><span>{friends.blocked.length}人</span></div>
      <div className="card">
        {friends.blocked.map((b) => (
          <div className="req" key={b.userId}>
            <Avatar userId={b.userId} name={b.displayName} avatar={b.avatar} off />
            <div className="fbody"><div className="fname">{b.displayName}</div><div className="fmeta">お互いの在校が見えません</div></div>
            <div className="req-actions"><button className="mini-btn" onClick={() => void unblock(b.userId, b.displayName)}>解除</button></div>
          </div>
        ))}
      </div>
    </>}

    <div className="sec"><h3>ご意見・問い合わせ</h3></div>
    <div className="card"><Feedback /></div>

    <div className="sec"><h3>このアプリについて</h3></div>
    <div className="card about"><p>位置情報は使いません。WiFiにつながっているかだけを、大学のAPIで確認します。</p>
      <p className="legal-links"><a href="./about/">COKOYOについて</a><a href="./terms/">利用規約</a><a href="./privacy/">プライバシーポリシー</a></p>
      <p className="muted">試作品・{useMockBackend ? 'バックエンドは模擬' : `接続先 ${config.apiBaseUrl}`}</p></div>
  </>);
}
