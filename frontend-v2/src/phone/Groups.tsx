// グループ（サークル・研究会など）
//
//   GroupsCard  … フレンドタブの「グループ」。入っているグループの一覧と、作る入口
//   GroupSheet  … 1つのグループ。メンバーへの申請・招待リンク・抜ける・まとめ役の操作
//   GroupJoin   … 招待リンクを開いた人に「入りますか？」と確かめる（登録ずみの人）
//   GroupMembers… メンバーの一覧と申請ボタン（はじめての登録の途中でも使う）
//
// 入っただけではフレンドにならず、キャンパスにいるかも見えない。見えるのは名前とアイコンだけ。

import { QRCodeSVG } from 'qrcode.react';
import { Fragment, useCallback, useEffect, useState, type ReactNode } from 'react';
import { useApp } from '../app/AppContext';
import { clearPendingGroup, pendingGroup } from '../app/invite';
import { api } from '../api/client';
import type { GroupDetailResponse, GroupInviteResponse, GroupMember } from '../api/types';
import { groupLink } from '../config';
import { Section } from './Section';
import { Avatar, Icon } from './ui';
import { jp } from './jp';

const NAME_MAX = 30;
/** メンバーの一覧で、はじめに出す人数。招待リンクが下に埋もれないようにする */
const FIRST = 10;

/** フレンドタブの「グループ」 */
export function GroupsCard() {
  const { groups, reloadGroups, openGroup, run } = useApp();
  const [making, setMaking] = useState(false);
  const [name, setName] = useState('');
  useEffect(() => { void reloadGroups(); }, [reloadGroups]);
  if (!groups) return null;

  const make = () => run('グループを作る', async () => {
    const g = await api.createGroup(name.trim());
    await reloadGroups();
    setMaking(false); setName('');
    openGroup(g.groupId);
  });

  return jp(
    <Section id="friends.groups" title="グループ" aside={groups.length ? `${groups.length}個` : undefined}>
      <div className="card">
        {groups.length === 0 && !making && (
          <p className="suggest-lead">サークルや研究会でグループを作り、リンクをグループLINEに送ると、入った人どうしが「知り合いかも」に出やすくなります。</p>
        )}
        {groups.map((g) => (
          <button className="group-row" key={g.groupId} onClick={() => openGroup(g.groupId)}>
            <span className="fbody"><span className="fname">{g.name}</span><span className="fmeta">{g.memberCount}人</span></span>
            <span className="chev"><Icon.Chevron /></span>
          </button>
        ))}
        {making ? (
          <div className="group-make">
            <label className="field-label" htmlFor="groupName">グループの名前</label>
            <input className="field" id="groupName" maxLength={NAME_MAX} placeholder="例）〇〇研究会" value={name} autoComplete="off" autoFocus
              onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && name.trim()) void make(); }} />
            <p className="row-note">リンクを開いた人に、この名前が見えます。</p>
            <div className="inline-actions">
              <button className="mini-btn primary" onClick={() => void make()} disabled={!name.trim()}>作る</button>
              <button className="mini-btn" onClick={() => setMaking(false)}>やめる</button>
            </div>
          </div>
        ) : <button className="btn btn-quiet" onClick={() => setMaking(true)}>グループを作る</button>}
      </div>
    </Section>
  );
}

/** メンバーの一覧。申請できる人を先に出す */
export function GroupMembers({ members, onRequested, onRemove, removing, confirm }: {
  members: GroupMember[];
  onRequested(): Promise<void>;
  /** まとめ役のときだけ渡す */
  onRemove?: (m: GroupMember) => void;
  /** 外すか確かめている相手と、その下に出す確認 */
  removing?: string;
  confirm?: ReactNode;
}) {
  const { run, showToast, me } = useApp();
  const [all, setAll] = useState(false);
  const order = { incoming: 0, none: 1, requested: 2, friends: 3, blocked: 4, me: 5 };
  const sorted = [...members].sort((a, b) => order[a.relation] - order[b.relation]);
  const request = (m: GroupMember) => run('グループの人に申請', async () => {
    const r = await api.addFriendById(m.userId);
    await onRequested();
    showToast(r.status === 'friends' ? `${m.displayName}さんとフレンドになりました` : `${m.displayName}さんに申請しました`);
  });
  const status = { friends: 'フレンド', requested: '申請中', blocked: 'ブロック中', me: 'あなた' } as const;
  return jp(
    <div className="group-members">
      {(all ? sorted : sorted.slice(0, FIRST)).map((m) => (
        <Fragment key={m.userId}>
        <div className="req">
          <Avatar userId={m.userId} name={m.displayName} avatar={m.avatar} off={m.userId === me?.userId ? false : m.relation !== 'friends'} />
          <div className="fbody"><div className="fname">{m.displayName}</div></div>
          <div className="req-actions">
            {m.relation === 'none' || m.relation === 'incoming'
              ? <button className="mini-btn primary" onClick={() => void request(m)}>{m.relation === 'incoming' ? '承認' : '申請'}</button>
              : <span className="fmeta">{status[m.relation]}</span>}
            {onRemove && m.relation !== 'me' && <button className="mini-btn" onClick={() => onRemove(m)}>外す</button>}
          </div>
        </div>
        {removing === m.userId && confirm}
        </Fragment>
      ))}
      {!all && sorted.length > FIRST && <button className="btn btn-quiet" onClick={() => setAll(true)}>ほかの{sorted.length - FIRST}人も見る</button>}
    </div>
  );
}

/** 1つのグループの画面（下から出る） */
export function GroupSheet() {
  const { view, openGroupId, closeGroup, reloadGroups, reloadFriends, showToast, run } = useApp();
  const [data, setData] = useState<GroupDetailResponse | null>(null);
  const [manage, setManage] = useState(false);
  const [name, setName] = useState('');
  const [armed, setArmed] = useState<'leave' | 'link' | GroupMember | null>(null);

  const load = useCallback(async (id: string) => {
    try { const d = await api.getGroup(id); setData(d); setName(d.group.name); }
    catch (e) { showToast(e instanceof Error ? e.message : 'グループを開けませんでした'); closeGroup(); }
  }, [showToast, closeGroup]);
  useEffect(() => {
    setData(null); setManage(false); setArmed(null);
    if (openGroupId) void load(openGroupId);
  }, [openGroupId, load]);

  const open = view === 'app' && !!openGroupId;
  const g = data?.group;
  const refresh = async () => { if (openGroupId) await load(openGroupId); await Promise.all([reloadFriends(true), reloadGroups()]); };
  const link = g ? groupLink(g.inviteKey) : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); showToast('招待リンクをコピーしました'); } catch { showToast(link); }
  };
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const send = async () => {
    try { await navigator.share({ title: 'COKOYO', text: `COKOYOに「${g?.name}」のグループを作りました。フレンドが今キャンパスにいるか分かるアプリです。入ると、知っている人にフレンド申請できます。`, url: link }); }
    catch (e) { if ((e as DOMException).name !== 'AbortError') void copy(); }
  };
  const leave = () => run('グループを抜ける', async () => {
    if (!g) return;
    await api.leaveGroup(g.groupId); await reloadGroups(); closeGroup(); showToast(`「${g.name}」を抜けました`);
  });
  const change = (label: string, fn: (id: string) => Promise<unknown>, done: string) => run(label, async () => {
    if (!g) return;
    await fn(g.groupId); await refresh(); setArmed(null); showToast(done);
  });

  return (
    <>
      <div className={`backdrop${open ? ' open' : ''}`} onClick={closeGroup} />
      <div className={`sheet${open ? ' open' : ''}`} role="dialog" aria-labelledby="groupTitle" aria-hidden={!open}>
        {open && jp(
          <div>
            <div className="grab" />
            <h4 id="groupTitle">{g?.name ?? 'グループ'}</h4>
            {!data || !g ? <p className="lead">読み込んでいます…</p> : <>
              <p className="lead">{g.memberCount}人が入っています。入っただけでは、キャンパスにいるかは見えません。フレンドになると見えます。</p>

              {g.memberCount > 1 && <GroupMembers members={data.members} onRequested={refresh} onRemove={g.owner && manage ? setArmed : undefined}
                removing={armed && typeof armed === 'object' ? armed.userId : undefined}
                confirm={armed && typeof armed === 'object' ? (
                  <div className="confirm">
                    <p>{armed.displayName}さんを外しますか？ 相手には知らせません。前の招待リンクは使えなくなります。</p>
                    <div className="confirm-actions">
                      <button className="mini-btn danger" onClick={() => void change('メンバーを外す', (id) => api.removeGroupMember(id, armed.userId), `${armed.displayName}さんを外しました`)}>外す</button>
                      <button className="mini-btn" onClick={() => setArmed(null)}>やめる</button>
                    </div>
                  </div>
                ) : null} />}

              <h5 className="group-h">メンバーを増やす</h5>
              <p className="row-note">リンクをグループLINEに送ってください。リンクを知っている人はだれでも入れるので、SNSには載せないでください。</p>
              {canShare && <button className="btn btn-primary" onClick={() => void send()}>招待リンクを送る</button>}
              <button className={`btn ${canShare ? 'btn-quiet' : 'btn-primary'}`} onClick={() => void copy()}>招待リンクをコピー</button>
              <details className="manual">
                <summary>集まっている人にQRで見せる</summary>
                <div className="qr" aria-label="このグループの招待QRコード"><QRCodeSVG value={link} size={184} level="M" fgColor="#1C1917" bgColor="#FFFFFF" /></div>
                <p className="row-note">スマホのふつうのカメラで読み取ってもらいます。</p>
              </details>

              {g.owner && (
                <details className="manual" open={manage} onToggle={(e) => setManage(e.currentTarget.open)}>
                  <summary>まとめ役（あなた）の操作</summary>
                  <p className="row-note">まとめ役には、ブロックした・された人も含めて、メンバー全員が出ます。</p>
                  <label className="field-label" htmlFor="groupRename">グループの名前</label>
                  <div className="field-row">
                    <input className="field" id="groupRename" maxLength={NAME_MAX} value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} />
                    <button className="mini-btn primary" disabled={!name.trim() || name.trim() === g.name}
                      onClick={() => void change('グループの名前を変える', (id) => api.renameGroup(id, name.trim()), '名前を変えました')}>変える</button>
                  </div>
                  {armed === 'link' ? (
                    <div className="confirm">
                      <p>前のリンクとQRは使えなくなります。もう入っている人は、そのままです。</p>
                      <div className="confirm-actions">
                        <button className="mini-btn danger" onClick={() => void change('招待リンクを作り直す', api.renewGroupLink, '新しいリンクにしました')}>作り直す</button>
                        <button className="mini-btn" onClick={() => setArmed(null)}>やめる</button>
                      </div>
                    </div>
                  ) : <button className="row-btn" onClick={() => setArmed('link')}>招待リンクを作り直す</button>}
                  <p className="row-note">この欄を開いているあいだは、メンバーの横に「外す」が出ます。</p>
                </details>
              )}

              {armed === 'leave' ? (
                <div className="confirm">
                  <p>「{g.name}」を抜けますか？ フレンドになった人とは、フレンドのままです。{g.owner && g.memberCount > 1 ? 'まとめ役は、いちばん早く入った人に替わります。' : ''}もう一度入るには、招待リンクが要ります。</p>
                  <div className="confirm-actions">
                    <button className="mini-btn danger" onClick={() => void leave()}>抜ける</button>
                    <button className="mini-btn" onClick={() => setArmed(null)}>やめる</button>
                  </div>
                </div>
              ) : <button className="row-btn danger" onClick={() => setArmed('leave')}>グループを抜ける</button>}
            </>}
            <button className="btn btn-quiet" onClick={closeGroup}>閉じる</button>
          </div>
        )}
      </div>
    </>
  );
}

/** 入る前に伝えること（登録ずみの人の確認と、はじめての登録で同じ文を使う） */
export const joinNote = (g: GroupInviteResponse) =>
  `「${g.name}」に入ると、知っている人にフレンド申請できます。メンバーに見えるのは名前とアイコンで、「知り合いかも」にも出ます（設定でオフにできます）。まとめ役には、ブロックしていても見えます。キャンパスにいるかは、フレンドになるまで見えません。`;

/** 招待リンクを開いた、登録ずみの人への確認 */
export function GroupJoin() {
  const { view, invite, run, reloadGroups, openGroup, showToast } = useApp();
  const [found, setFound] = useState<(GroupInviteResponse & { key: string }) | null>(null);

  useEffect(() => {
    const key = pendingGroup();
    // フレンドの招待も一緒に届いているときは、そちらを先に答えてもらう
    if (view !== 'app' || invite || !key) return;
    let alive = true;
    api.getGroupInvite(key).then((r) => {
      if (!alive) return;
      if (r.joined) { clearPendingGroup(); openGroup(r.groupId); } else setFound({ ...r, key });
    }).catch((e) => { clearPendingGroup(); if (alive) showToast(e instanceof Error ? e.message : '招待リンクを開けませんでした'); });
    return () => { alive = false; };
  }, [view, invite, openGroup, showToast]);

  if (view !== 'app' || invite || !found) return null;
  const close = () => { clearPendingGroup(); setFound(null); };
  const join = () => run('グループに入る', async () => {
    const g = await api.joinGroup(found.key);
    await reloadGroups();
    close();
    openGroup(g.groupId);
    showToast(`「${g.name}」に入りました`);
  });

  return jp(
    <>
      <div className="backdrop open" onClick={close} />
      <div className="invite-card" role="alertdialog" aria-labelledby="groupJoinTitle" aria-describedby="groupJoinBody">
        <p className="invite-name">{found.name}</p>
        <h4 id="groupJoinTitle">このグループに入りますか？</h4>
        <p id="groupJoinBody" className="invite-body">{joinNote(found)}</p>
        <button className="btn btn-primary" onClick={() => void join()}>入る</button>
        <button className="btn btn-quiet" onClick={close}>やめる</button>
      </div>
    </>
  );
}
