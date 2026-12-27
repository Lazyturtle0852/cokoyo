// ホーム：在校確認 → フレンドの在校 → 今日の獲得 → かくれんぼ
// （上のフィールドはスクロールさせないので、src/phone/Phone.tsx で置いている）

import { useEffect, useState } from 'react';
import { useApp } from '../app/AppContext';
import { api } from '../api/client';
import { HideCard } from './HideCard';
import { InstallCard } from './Install';
import { NewsCard } from './NewsCard';
import { Avatar, Icon, isToday, when } from './ui';
import { PushNudge } from './PushNudge';
import { Section } from './Section';
import { jp } from './jp';

/** 前の確認からこれだけたったら、押し直しをすすめる */
const STALE_MS = 5 * 60 * 1000;

/** 開いているあいだ、時間の経過で表示を変えるための「今」 */
function useNow(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function Home() {
  const { me, friends, points, lastCheck: lc, presenceDiff: diff, checking, check, openAddSheet, showToast, run, setTab } = useApp();
  const now = useNow(30 * 1000);
    if (!me || !friends || !points) return null;

  const fresh = !!lc && isToday(lc.checkedAt);
  const present = lc?.me.presence === 'present';
  const unknown = lc?.me.presence === 'unknown';
  const today = points.today;
  // 今日の来校ポイントがもう入っている＝その日はじめての在校確認は終わっている
  const visited = today.items.some((i) => i.kind === 'base');

  // 端末が未登録でも、フレンドの様子は見られる。自分の在校だけは分からない
  const noDevice = me.macs.length === 0;
  const openDevices = () => {
    setTab('settings');
    window.setTimeout(() => document.getElementById('devices')?.scrollIntoView({ block: 'start' }), 60);
  };

  const kick = !lc && visited ? '今日は確認ずみ' : lc ? `${when(lc.checkedAt)} に確認` : 'まだ確認していません';
  const seen = friends.friends.filter((f) => lc?.friends.some((r) => r.userId === f.userId && r.present));
  const title = noDevice ? (seen.length ? `${seen[0].displayName}さん${seen.length > 1 ? `たち${seen.length}人` : ''}がキャンパスにいます` : 'フレンド、来てるかな？') : !lc ? (visited ? '今日は来校ずみです' : 'キャンパスにいる？') : unknown ? '在校を判定できません' : present ? 'キャンパスにいます' : 'キャンパス外です';
  const sub = noDevice ? (seen.length ? '端末を登録すると、あなたが来たことも分かります' : 'ボタンで、フレンドの様子を確認') : !lc ? (visited ? 'ボタンで、今の様子を確認' : 'ボタンで、あなたとフレンドの様子を確認') : unknown ? '大学側の通信を確認できませんでした。もう一度お試しください' : present ? lc.me.building : visited ? '今日の来校ポイントは獲得ずみです' : '登録した端末がWiFiで見つかりません';
  const minutes = lc ? Math.floor((now - new Date(lc.checkedAt).getTime()) / 60000) : 0;
  const stale = fresh && minutes * 60000 >= STALE_MS;
  const hint = noDevice
    ? '登録すると、来た日にポイントも入ります'
    : stale
    ? `${minutes}分前の確認です。もう一度確認してください`
    : me.hidden
    ? 'かくれんぼ中は来校ポイントだけ入ります（マッチは入りません）'
    : 'キャンパス外でもフレンドの様子は見られます（ポイントはキャンパスでだけ）';

  const results = new Map((lc?.friends ?? []).map((f) => [f.userId, f]));
  const awardedNow = new Map(fresh ? lc!.points.awarded.filter((a) => a.userId).map((a) => [a.userId as string, a]) : []);
  const matchedToday = new Set(today.items.map((i) => i.userId).filter(Boolean));
  const came = new Set(fresh ? diff?.came ?? [] : []);
  const left = new Set(fresh ? diff?.left ?? [] : []);
  // 今キャンパスにいて、今日のポイントをまだもらっていないフレンド
  const waiting = fresh && present && !me.hidden ? friends.friends.filter((f) => results.get(f.userId)?.present && !matchedToday.has(f.userId)).length : 0;
  const liveCount = friends.friends.filter((f) => results.get(f.userId)?.present).length;
  const changes = [came.size && `${came.size}人来た`, left.size && `${left.size}人帰った`].filter(Boolean).join('・');
  // キャンパスにいる → さっき帰った → いない → 未確認 の順
  const rank = (id: string) => { const r = results.get(id); return !r ? 3 : r.present ? 0 : left.has(id) ? 1 : 2; };
  const sorted = [...friends.friends].sort((a, b) => rank(a.userId) - rank(b.userId));

  // 「YO！」：自分も相手もキャンパスにいるとき、相手に「わたしもキャンパスにいるよ」と知らせる（よっ友の「よっ」）。
  // 相手には通知と、アプリの中の知らせ（src/phone/GreetingCard.tsx）が届き、在校確認をすすめる
  const canGreet = fresh && present;
  const greet = (userId: string, name: string) => run('YO！', async () => {
    const r = await api.greet(userId);
    showToast(r.status === 'sent' ? `${name}さんにYO！しました` : `${name}さんには、さっきYO！したところです`);
  });



  return jp(
    <>
      <InstallCard />
      <NewsCard />

      <div className="card check-card">
        <div className="check-head">
          <div className="kick"><span className={`pulse${fresh && present ? ' live' : ''}`} /><span>{kick}</span></div>
          {me.hidden && <span className="hidechip">かくれんぼ中</span>}
        </div>
        <div className="check-title"><span>{title}</span><span className="check-sub">{sub}</span></div>
        <button className={`btn btn-check ${noDevice && seen.length ? 'btn-quiet' : 'btn-primary'}`} onClick={() => void check()} disabled={checking}>
          {checking ? '確認しています…' : noDevice ? 'フレンドの様子を見る' : !visited ? <>ポイント獲得<span className="btn-sub">（在校確認）</span></> : waiting ? <>ポイント獲得<span className="btn-sub">（フレンド{waiting}人ぶん）</span></> : '今の様子に更新'}
        </button>
        {noDevice && <button className={`btn btn-check ${seen.length ? 'btn-primary first' : 'btn-quiet'}`} onClick={openDevices}>自分の端末を登録する</button>}
        {lc?.me.presence === 'absent' && !noDevice && (
          <details className="manual">
            <summary>キャンパスにいるのに出ないとき</summary>
            <ol className="steps">
              <li><span>スマホが <b>keiomobile2・eduroam・CNS</b> のどれかにつながっているか見る</span></li>
              <li><span>つないですぐは出ません。<b>10分ほどたってから</b>もう一度押す</span></li>
              <li><span>今つないでいるWiFiの番号（iPhoneなら「Wi-Fiアドレス」）が、登録したものと同じか見る（WiFiごとに違います）</span></li>
              <li><span>iPhone は、キャンパスのWiFiの<b>プライベートWi-Fiアドレス</b>を「<b>固定</b>」にする（「ローテーション」だと番号が変わります）</span></li>
            </ol>
            <button className="btn btn-quiet" onClick={openDevices}>登録した端末を見る</button>
          </details>
        )}
        <p className={`btn-hint${stale && !noDevice ? ' stale' : ''}`}>{hint}</p>
      </div>

      {canGreet && seen.length > 0 && <PushNudge friend={seen[0].displayName} />}

      <Section id="home.friends" title="フレンド" aside={lc ? `${when(lc.checkedAt)} 時点・${liveCount}人がキャンパスに${changes ? `（${changes}）` : ''}` : '未確認'}>
      <div className="card">
        {sorted.length === 0 && (
          <>
            <div className="pt-empty">{friends.requests.outgoing.length ? `${friends.requests.outgoing[0].displayName}さんの承認を待っています` : 'まずは、キャンパスでよく会う1人を誘ってみよう'}</div>
            <button className="btn btn-quiet" onClick={() => openAddSheet()}>{friends.requests.outgoing.length ? 'ほかの人も誘う' : '1人誘う'}</button>
          </>
        )}
        {sorted.map((f) => {
          const r = results.get(f.userId);
          const a = awardedNow.get(f.userId);
          let chip = null;
          if (r?.present) {
            if (a) {
              chip = a.kind === 'first' ? <span className="chip first">+{a.pts} はじめて</span>
                : a.kind === 'reunion' ? <span className="chip reunion">+{a.pts} {a.days}日ぶり</span>
                : <span className="chip normal">+{a.pts}</span>;
            } else if (came.has(f.userId)) {
              chip = <span className="chip came">来た</span>;
            } else if (fresh && matchedToday.has(f.userId)) {
              chip = <span className="chip done">獲得済み</span>;
            }
          } else if (left.has(f.userId)) {
            chip = <span className="chip left">帰った</span>;
          }
          const meta = !r ? '未確認' : r.present ? (r.building ? `${r.building}にいます` : 'キャンパスにいます') : r.noDevice ? '端末が未登録のため分かりません' : 'いません';
          return jp(
            <div className="friend" key={f.userId}>
              <Avatar userId={f.userId} name={f.displayName} avatar={f.avatar} on={!!r?.present} />
              <div className="fbody">
                <div className="fname">{f.displayName}{f.best === 'best' && <span className="star">ベスト</span>}</div>
                <div className={`fmeta${r?.present ? ' live' : ''}`}>{meta}</div>
                {canGreet && r?.present && (
                  <button className="share-btn" aria-label={`${f.displayName}さんにYO！する（わたしもキャンパスにいると知らせる）`}
                    onClick={() => void greet(f.userId, f.displayName)}><Icon.Greet />YO！</button>
                )}
              </div>
              {chip}
            </div>
          );
        })}
      </div>

      {liveCount > 0 && <p className="footnote tap-hint">上のスライムを連打すると、そのフレンドに「つんつん」が届きます。{canGreet && '「YO！」で、あなたもキャンパスにいることをそのフレンドに知らせられます'}</p>}
      </Section>

      <div className="sec"><h3>今日の獲得</h3></div>
      <div className="card">
        <div className="pt-head"><span className="pt-label">今日</span><span className="pt-value">{today.total.toLocaleString()}<small>pt</small></span></div>
        {today.items.length
          ? today.items.map((i, n) => <div className="pt-row" key={n}><span>{i.label}</span><span className="n">+{i.pts.toLocaleString()}</span></div>)
          : <div className="pt-empty">キャンパスで「ポイント獲得」を押すと入ります</div>}
        <div className="pt-foot"><span>累計</span><span>{points.total.toLocaleString()} pt</span></div>
      </div>

      <HideCard />
    </>
  );
}
