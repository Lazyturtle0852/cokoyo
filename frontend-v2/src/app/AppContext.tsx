// アプリ全体の状態と操作
//
// 画面（src/phone/*）は useApp() でここから状態と操作を受け取る。
// バックエンドとのやりとりは src/api/client.ts の api.* を通す。

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, ApiError, callLog, rememberLoginEmail } from '../api/client';
import type { CheckResponse, FriendsResponse, Greeting, Group, InviteResponse, Me, PointsResponse } from '../api/types';
import { createCampusField, setSlimeColors, type CampusField } from '../field/campusField';
import { clearPendingInvite, pendingInvite, takeInviteFromUrl } from './invite';
import { onOpenFriends, resyncPush, takeOpenFriends } from './push';
import { isToday } from '../phone/ui';

export type View = 'loading' | 'login' | 'onboarding' | 'app' | 'error';
export type Tab = 'home' | 'friends' | 'settings';
/** show: 自分のQR  scan: 相手のQRを読む（どちらも「QR」タブ）  link: リンクで共有 */
export type AddMode = 'show' | 'scan' | 'link';

/** 右上の累計ポイント（src/phone/TotalPoints.tsx）が登録する操作 */
export interface CounterHandle {
  animate(from: number, to: number): void;
  pop(text: string): void;
}

interface AppState {
  view: View;
  initialDisplayName: string;
  error: string;
  tab: Tab;
  me: Me | null;
  friends: FriendsResponse | null;
  points: PointsResponse | null;
  lastCheck: CheckResponse | null;
  /** 前回の確認からの変化（このタブで2回目以降の確認のときだけ入る） */
  presenceDiff: PresenceDiff | null;
  checking: boolean;
  sheet: { open: boolean; mode: AddMode };
  /** キャンパスの地図をひらいているか */
  mapOpen: boolean;
  /** ポイント加算の演出中に、右上に出している累計 */
  displayTotal: number | null;
  toast: { id: number; message: string } | null;
  /** 招待リンク・QRで開かれたときの相手。申請するかを確かめているあいだだけ入る */
  invite: { shareKey: string; user: InviteResponse['user']; incoming: boolean } | null;
  /** フレンドから届いている「YO！」（新しい順）。空でなければ在校確認をすすめる */
  greetings: Greeting[];
  /** 入っているグループ。まだ読んでいなければ null */
  groups: Group[] | null;
  /** 開いているグループの画面 */
  openGroupId: string | null;
}

interface AppActions {
  field: CampusField;
  counter: React.MutableRefObject<CounterHandle | null>;
  screenRef: React.RefObject<HTMLDivElement | null>;

  setTab(tab: Tab): void;
  openAddSheet(mode?: AddMode): void;
  closeSheet(): void;
  openMap(): void;
  closeMap(): void;
  setAddMode(mode: AddMode): void;
  /** 確認の結果を捨てる。端末を登録・変更したら、前の結果はもう合わない */
  forgetCheck(): void;
  showToast(message: string): void;

  /** バックエンドを呼ぶ操作を包む。失敗したらメッセージを出す。成功したら true */
  run(name: string, fn: () => Promise<void>): Promise<boolean>;
  /** 結果も返す。押せなかった・失敗したときは undefined。quiet なら、ポイントが入らなかったお知らせを出さない */
  check(quiet?: boolean): Promise<CheckResponse | undefined>;
  toggleHide(): Promise<void>;
  reloadFriends(silent?: boolean): Promise<void>;
  reloadGroups(): Promise<void>;
  openGroup(groupId: string): void;
  closeGroup(): void;
  setMe(me: Me): void;
  /** 招待の相手に申請する（相手から申請が来ていれば、その場でフレンドになる） */
  acceptInvite(): Promise<void>;
  dismissInvite(): void;
  /** YO！してきたフレンドにこたえて、在校確認する（届いた YO！は見た扱いになる） */
  answerGreeting(): Promise<void>;
  dismissGreeting(): void;

  // 登録
  completeRegistration(): Promise<void>;
  finishOnboarding(tab: Tab): void;

  // デモ操作から使う
  refresh(): Promise<void>;
  restart(): Promise<void>;
  restartFromOnboarding(): void;
}

type Ctx = AppState & AppActions;
const AppContext = createContext<Ctx | null>(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp は AppProvider の中で使ってください');
  return ctx;
}

/** 前回の確認から、キャンパスに来たフレンド・いなくなったフレンド */
export interface PresenceDiff { came: string[]; left: string[] }

// ---------------------------------------------------------------
// 在校確認の結果は、アプリ（タブ）を開いているあいだだけ覚えておく
//
// sessionStorage は、再読み込みや別のアプリから戻ってきたときは残り、タブやアプリを閉じると消える。
// 閉じて開き直したら「まだ確認していません」から始まり、ボタンを押して今の様子を見る。
// ただし iPhone のホーム画面アプリは、閉じずに裏へ回すだけのことが多い。そのまま何時間もたってから
// 戻ってきても古い判定が残らないよう、RECORD_TTL_MS より前の記録は、開き直したとき・戻ってきたときに捨てる。
// 開いて画面に出しているあいだは捨てない。日付が変わった記録も出さない。
// ---------------------------------------------------------------
/** これより前の確認結果は、開き直したとき・画面に戻ってきたときに捨てる */
const RECORD_TTL_MS = 30 * 60 * 1000;
const isLive = (c: CheckResponse) => isToday(c.checkedAt) && Date.now() - new Date(c.checkedAt).getTime() < RECORD_TTL_MS;

interface SavedCheck { check: CheckResponse; diff: PresenceDiff | null }
const LASTCHECK_KEY = (uid: string) => `cokoyo-lastcheck:v3:${uid}`;
const readLastCheck = (uid: string): SavedCheck | null => {
  try {
    localStorage.removeItem(`cokoyo-lastcheck:v2:${uid}`); // 前は閉じても残していたので、その分を片づける
    const s = sessionStorage.getItem(LASTCHECK_KEY(uid));
    const v = s ? (JSON.parse(s) as SavedCheck) : null;
    return v?.check && isLive(v.check) ? v : null;
  } catch { return null; }
};
const writeLastCheck = (uid: string, v: SavedCheck) => {
  try { sessionStorage.setItem(LASTCHECK_KEY(uid), JSON.stringify(v)); } catch { /* 保存できない環境 */ }
};
const removeLastCheck = () => {
  try { Object.keys(sessionStorage).filter((k) => k.startsWith('cokoyo-lastcheck:')).forEach((k) => sessionStorage.removeItem(k)); } catch { /* 保存できない環境 */ }
};

/** 前回と今回の確認を比べる。前回がなければ（このタブで初めての確認なら）比べない */
const diffPresence = (prev: CheckResponse | null, next: CheckResponse): PresenceDiff | null => {
  if (!prev) return null;
  const was = new Set(prev.friends.filter((f) => f.present).map((f) => f.userId));
  const now = new Set(next.friends.filter((f) => f.present).map((f) => f.userId));
  return { came: [...now].filter((id) => !was.has(id)), left: [...was].filter((id) => !now.has(id)) };
};

/** 「佐藤さん・田中さんから」のように、名前を並べる */
const names = (list: string[]) => (list.length > 2 ? `${list.slice(0, 2).join('さん・')}さんほか${list.length - 2}人` : `${list.join('さん・')}さん`);

// 招待リンクで開かれたなら、URLからキーを預かる（表示の前に一度だけ）
takeInviteFromUrl();
// フレンド申請の通知から開かれたなら、最初にフレンドの画面を出す
const openFriendsFirst = takeOpenFriends();

export function AppProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<View>('loading');
  const [initialDisplayName, setInitialDisplayName] = useState('');
  const [error, setError] = useState('');
  const [tab, setTabState] = useState<Tab>(openFriendsFirst ? 'friends' : 'home');
  const [me, setMe] = useState<Me | null>(null);
  const [friends, setFriends] = useState<FriendsResponse | null>(null);
  const [points, setPoints] = useState<PointsResponse | null>(null);
  const [lastCheck, setLastCheck] = useState<CheckResponse | null>(null);
  const [presenceDiff, setPresenceDiff] = useState<PresenceDiff | null>(null);
  const [checking, setChecking] = useState(false);
  const [sheet, setSheet] = useState<{ open: boolean; mode: AddMode }>({ open: false, mode: 'show' });
  const [mapOpen, setMapOpen] = useState(false);
  const [displayTotal, setDisplayTotal] = useState<number | null>(null);
  const [toast, setToast] = useState<{ id: number; message: string } | null>(null);
  const [greetings, setGreetings] = useState<Greeting[]>([]);

  const busy = useRef(false);
  const fieldRef = useRef<CampusField | null>(null);
  if (!fieldRef.current) fieldRef.current = createCampusField();
  const field = fieldRef.current;
  const counter = useRef<CounterHandle | null>(null);
  const screenRef = useRef<HTMLDivElement | null>(null);
  const friendsRef = useRef(friends);
  friendsRef.current = friends;
  // 選んだスライムの色。描く前に覚えさせ、変わったら出ているスライムも塗り直す
  if (setSlimeColors(me, friends?.friends ?? [])) queueMicrotask(() => field.recolor());
  const timers = useRef<number[]>([]);

  const showToast = useCallback((message: string) => setToast({ id: Date.now() + Math.random(), message }), []);

  const loadAll = useCallback(async (silent = false) => {
    const [m, f, p] = await Promise.all([api.getMe(silent), api.getFriends(silent), api.getPoints(silent)]);
    setMe(m); setFriends(f); setPoints(p);
    // YO！は届いていなくても困らないので、取れなければ空のまま
    api.getGreetings(true).then((g) => setGreetings(g.greetings)).catch(() => { /* 次に開いたときにまた取る */ });
    const saved = readLastCheck(m.userId);
    setLastCheck(saved?.check ?? null);
    setPresenceDiff(saved?.diff ?? null);
    // 前に確認したときが雨なら、開いた時点から降らせておく
    if (saved) field.setRain(saved.check.weather.rainy);
    return m.userId;
  }, [field]);

  const goOnboarding = useCallback(() => {
    field.clear();
    setDisplayTotal(null);
    setSheet({ open: false, mode: 'show' });
    setMapOpen(false);
    setView('onboarding');
  }, [field]);

  const goLogin = useCallback(() => {
    setMe(null); setFriends(null); setPoints(null); setLastCheck(null); setPresenceDiff(null);
    field.clear();
    setInitialDisplayName('');
    setView('login');
  }, [field]);

  const boot = useCallback(async () => {
    callLog.begin('アプリを開いた');
    try {
      const session = await api.getSession();
      rememberLoginEmail(session.email);
      if (session.status === 'onboarding') { setInitialDisplayName(session.displayName ?? ''); goOnboarding(); return; }
      const userId = await loadAll();
      setView('app');
      void resyncPush(userId);
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 401) goLogin();
      else { setError(err.message); setView('error'); }
    }
  }, [goLogin, goOnboarding, loadAll]);

  const booted = useRef(false);
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void boot();
  }, [boot]);

  const run = useCallback(async (name: string, fn: () => Promise<void>) => {
    if (busy.current) return false;
    busy.current = true;
    callLog.begin(name);
    try {
      await fn();
      return true;
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 401) goLogin();
      showToast(err.message);
      return false;
    } finally {
      busy.current = false;
    }
  }, [goLogin, showToast]);

  const reloadFriends = useCallback(async (silent = false) => { setFriends(await api.getFriends(silent)); }, []);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const reloadGroups = useCallback(async () => { try { setGroups((await api.getGroups(true)).groups); } catch { /* 前のまま。次に開いたときに取り直す */ } }, []);
  const openGroup = useCallback((groupId: string) => { setMapOpen(false); setTabState('friends'); setOpenGroupId(groupId); }, []);
  const closeGroup = useCallback(() => setOpenGroupId(null), []);

  // 開いたままのときに、フレンド申請の通知が押された
  useEffect(() => {
    if (view !== 'app') return;
    return onOpenFriends(() => {
      setMapOpen(false);
      setTabState('friends');
      void reloadFriends(true).catch(() => { /* 次に開いたときに取り直す */ });
    });
  }, [view, reloadFriends]);

  // ---------------------------------------------------------------
  // 招待リンク（?add=<共有キー>）で開かれたとき
  //
  // 登録ずみならすぐ、まだなら invite.ts が預かっているので、登録が終わって
  // アプリの画面に入った時点でここに来る。
  // 黙って申請はしない。相手の名前を出して「申請しますか？」と確かめる
  // （ストーリーズのQRなどは知らない人の手にも渡るので、本人が選べるようにする）。
  // ---------------------------------------------------------------
  const [invite, setInvite] = useState<AppState['invite']>(null);
  const inviting = useRef(false);
  useEffect(() => {
    if (view !== 'app' || !me || inviting.current) return;
    const shareKey = pendingInvite();
    if (!shareKey) return;
    inviting.current = true;

    if (shareKey === me.shareKey) {
      clearPendingInvite();
      showToast('これはあなた自身の招待リンクです');
      return;
    }

    void (async () => {
      try {
        const r = await api.getInvite(shareKey);
        if (r.relation === 'none' || r.relation === 'incoming') {
          setInvite({ shareKey, user: r.user, incoming: r.relation === 'incoming' });
          return; // 預かったキーは、答えを聞いてから捨てる
        }
        showToast(r.relation === 'friends'
          ? `${r.user.displayName}さんとは、すでにフレンドです`
          : `${r.user.displayName}さんには申請ずみです。相手の承認を待っています`);
      } catch (e) {
        showToast(e instanceof ApiError ? e.message : '招待の相手を確かめられませんでした');
      }
      clearPendingInvite();
    })();
  }, [view, me, showToast]);

  const acceptInvite = useCallback(async () => {
    const target = invite;
    if (!target) return;
    await run('招待の相手にフレンド申請', async () => {
      const r = await api.addFriend(target.shareKey, 'link');
      await reloadFriends();
      setTabState('friends');
      showToast(r.status === 'friends'
        ? `${r.user.displayName}さんとフレンドになりました`
        : `${r.user.displayName}さんに申請しました。相手が承認するとフレンドになります`);
    });
    // 失敗しても（すでにフレンド・ブロック中など）同じ確認を出し続けないよう、預かりは捨てる
    clearPendingInvite();
    setInvite(null);
  }, [invite, run, reloadFriends, showToast]);

  const dismissInvite = useCallback(() => { clearPendingInvite(); setInvite(null); }, []);

  // ---------------------------------------------------------------
  // 在校確認のあとの演出：スライムが現れ、ポイントが1つずつ累計に足される
  // ---------------------------------------------------------------
  const celebrate = useCallback((r: CheckResponse, before: number, quiet = false, looking = false) => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    const later = (ms: number, fn: () => void) => { timers.current.push(window.setTimeout(fn, ms)); };

    const list = friendsRef.current?.friends ?? [];
    const nameOf = (id: string) => list.find((x) => x.userId === id)?.displayName ?? '';
    // フィールドに出せる数には上限があるので、つんつんをくれた人・ベストフレンドを先にする
    const first = (id: string) => ((r.reactions ?? []).some((x) => x.userId === id) ? 0 : list.find((x) => x.userId === id)?.best === 'best' ? 1 : 2);
    const present = r.friends.filter((f) => f.present).map((f) => ({ userId: f.userId, name: nameOf(f.userId) })).sort((a, b) => first(a.userId) - first(b.userId));
    field.setRain(r.weather.rainy);
    let landed = field.sync(present, { present: r.me.presence === 'present', ghost: r.me.hidden });
    if (looking) return; // 開いたときに様子を出すだけ。ポイントも知らせも、ボタンを押したときに

    // 届いていたリアクション（つんつん）を、そのフレンドのスライムで見せてから、ポイントに移る
    const reactions = r.reactions ?? [];
    if (reactions.length) {
      reactions.forEach((x, i) => later(landed + 150 + i * 700, () => { field.react(x.userId, x.count); }));
      later(landed + 150, () => showToast(`${names(reactions.map((x) => nameOf(x.userId)))}から つんつんが届きました`));
      landed += 150 + reactions.length * 700 + 900;
    }
    const items = r.points.awarded;

    if (!items.length) {
      setDisplayTotal(null);
      if (!quiet) later(reactions.length ? landed : Math.min(landed, 400), () => showToast(r.points.notice ?? '今の様子に更新しました'));
      return;
    }
    if (r.points.notice) later(landed + items.length * 460 + 300, () => showToast(r.points.notice as string));

    let shown = before;
    items.forEach((it, i) => later(landed + i * 460, () => {
      const text = `+${it.pts.toLocaleString()}pt`;
      if (!(it.userId && field.pop(it.userId, text))) counter.current?.pop(text);
      const from = shown;
      shown += it.pts;
      counter.current?.animate(from, shown);
      setDisplayTotal(shown);
      if (i === items.length - 1) later(420, () => setDisplayTotal(null));
    }));
  }, [field, showToast]);

  const lastCheckRef = useRef(lastCheck);
  lastCheckRef.current = lastCheck;
  const check = useCallback(async (quiet = false) => {
    if (busy.current || !points || !me) return;
    const before = points.total;
    const box: { result?: CheckResponse } = {};
    await run('ポイント獲得（在校確認）', async () => {
      setChecking(true);
      try {
        const r = await api.check();
        box.result = r;
        const prev = lastCheckRef.current;
        const diff = diffPresence(prev && isLive(prev) ? prev : null, r);
        writeLastCheck(me.userId, { check: r, diff });
        setLastCheck(r);
        setPresenceDiff(diff);
        setPoints({ date: r.points.date, today: r.points.today, total: r.points.total });
        setMe((m) => (m ? { ...m, hidden: r.me.hidden } : m));
        if (r.points.awarded.length) setDisplayTotal(before); // 演出で少しずつ足すので、いったん前の値のまま出す
      } finally {
        setChecking(false);
      }
    });
    if (box.result) celebrate(box.result, before, quiet);
    return box.result;
  }, [celebrate, me, points, run]);

  // ---------------------------------------------------------------
  // その日にもう在校確認をした人には、開いたとき・戻ってきたときに今の様子を出す
  //
  // 一度確認したのに、開き直すと誰もいない画面に戻るのを避ける。
  // ポイントが入るのは、これまでどおりボタンを押したときだけ（GET /v1/presence は何も加えない）。
  // 残っている記録があるとき（30分以内）はそれを出すので、取りに行かない。
  // ---------------------------------------------------------------
  const visitedToday = !!points && isToday(`${points.date}T12:00:00+09:00`) && points.today.items.some((i) => i.kind === 'base');
  const looking = useRef(false);
  useEffect(() => {
    if (view !== 'app' || !me || !visitedToday || lastCheck || looking.current || busy.current) return;
    looking.current = true;
    const uid = me.userId;
    api.look()
      .then((r) => {
        if (lastCheckRef.current || busy.current) return; // 待っているあいだにボタンが押された
        writeLastCheck(uid, { check: r, diff: null });
        setLastCheck(r);
        celebrate(r, 0, true, true);
      })
      .catch(() => { /* 取れなければ、ボタンを押してもらう */ })
      .finally(() => { looking.current = false; });
  }, [view, me, visitedToday, lastCheck, celebrate]);

  // フレンドのスライムを連打し終えたら送る。すぐには届かず、相手の画面にこちらのスライムが出たときに届く
  useEffect(() => {
    field.onReact((userId, count) => {
      const name = friendsRef.current?.friends.find((f) => f.userId === userId)?.displayName ?? '';
      callLog.begin('スライムを連打した');
      api.react(userId, count)
        .then(() => showToast(`${name}さんに つんつん×${count} を送りました`))
        .catch((e: ApiError) => showToast(e.message));
    });
    return () => field.onReact(null);
  }, [field, showToast]);

  const dismissGreeting = useCallback(() => {
    setGreetings([]);
    api.clearGreetings().catch(() => { /* 3時間たてば出なくなる */ });
  }, []);
  const answerGreeting = useCallback(async () => {
    dismissGreeting();
    setMapOpen(false);
    setTabState('home');
    await check();
  }, [check, dismissGreeting]);

  const toggleHide = useCallback(async () => {
    if (!me) return;
    await run('かくれんぼを切り替え', async () => {
      const m = await api.updateMe({ hidden: !me.hidden });
      setMe(m);
      field.setGhost(m.hidden); // 自分のスライムがいれば、おばけに変わる／戻る
      showToast(m.hidden ? 'かくれんぼをオンにしました' : 'かくれんぼをオフにしました');
    });
  }, [field, me, run, showToast]);

  const refresh = useCallback(async () => {
    if (view !== 'app') return;
    try { await loadAll(); } catch { /* 次の操作で表示する */ }
  }, [loadAll, view]);

  /** 確認の結果を捨てて「まだ確認していません」に戻す */
  const forgetCheck = useCallback(() => {
    removeLastCheck();
    setLastCheck(null);
    setPresenceDiff(null);
    field.clear();
    field.setRain(false);
  }, [field]);

  // ---------------------------------------------------------------
  // 画面に戻ってきたら、裏で取り直す
  //
  // フレンドは相手の操作でも変わる（QRを読み取ってもらった・申請を承認された）。
  // 自分が何かするまで古いままだと、片方の画面にだけ「承認待ち」が残って見える。
  // ---------------------------------------------------------------
  useEffect(() => {
    if (view !== 'app') return;
    let last = Date.now();
    const catchUp = () => {
      if (document.visibilityState !== 'visible') return;
      // 裏に回していたあいだに古くなった確認結果は捨てて、「まだ確認していません」に戻す
      const lc = lastCheckRef.current;
      if (lc && !isLive(lc) && !busy.current) {
        forgetCheck();
      }
      const now = Date.now();
      if (now - last < 5000) return; // 戻るたびに何度も叩かない
      last = now;
      loadAll(true).catch(() => { /* 次の操作で表示する */ });
    };
    document.addEventListener('visibilitychange', catchUp);
    window.addEventListener('focus', catchUp);
    return () => {
      document.removeEventListener('visibilitychange', catchUp);
      window.removeEventListener('focus', catchUp);
    };
  }, [view, loadAll, forgetCheck]);

  const restart = useCallback(async () => {
    timers.current.forEach(clearTimeout);
    field.clear();
    setDisplayTotal(null);
    setSheet({ open: false, mode: 'show' });
    setMapOpen(false);
    setTabState('home');
    setView('loading');
    await boot();
  }, [boot, field]);

  // ---------------------------------------------------------------
  // 開いたときに繋がらなかったら、繋がり直した・画面に戻ってきた時点で自動でやり直す
  //
  // 「もう一度試す」を押さなくても、電波が戻れば元の画面に戻れるようにする。
  // ---------------------------------------------------------------
  useEffect(() => {
    if (view !== 'error') return;
    const retry = () => {
      if (document.visibilityState !== 'visible') return;
      void restart();
    };
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', retry);
    };
  }, [view, restart]);

  const value = useMemo<Ctx>(() => ({
    view, initialDisplayName, error, tab, me, friends, points, lastCheck, presenceDiff, checking, sheet, mapOpen, displayTotal, toast, invite, greetings, groups, openGroupId,
    field, counter, screenRef,
    // タブを移ると地図は閉じる
    setTab: (t) => { setMapOpen(false); setTabState(t); },
    openAddSheet: (mode = 'show') => setSheet({ open: true, mode }),
    closeSheet: () => setSheet((s) => ({ ...s, open: false })),
    setAddMode: (mode) => setSheet((s) => ({ ...s, mode })),
    openMap: () => setMapOpen(true),
    closeMap: () => setMapOpen(false),
    forgetCheck,
    showToast,
    run,
    check,
    toggleHide,
    reloadFriends,
    reloadGroups,
    openGroup,
    closeGroup,
    setMe: (m) => setMe(m),
    acceptInvite,
    dismissInvite,
    answerGreeting,
    dismissGreeting,
    completeRegistration: async () => { await loadAll(); },
    finishOnboarding: (t) => {
      setView('app');
      setTabState(t);
      // 招待リンクから来た人には、先に「申請しますか？」を出すので、追加のシートは開かない
      if (t === 'friends' && !pendingInvite()) setSheet({ open: true, mode: 'show' });
    },
    refresh,
    restart,
    restartFromOnboarding: () => { void api.logout().finally(() => { setTabState('home'); goLogin(); }); },
  }), [view, initialDisplayName, error, tab, me, friends, points, lastCheck, presenceDiff, checking, sheet, mapOpen, displayTotal, toast, invite, greetings, groups, openGroupId, reloadGroups, openGroup, closeGroup,
    field, forgetCheck, showToast, run, check, toggleHide, reloadFriends, acceptInvite, dismissInvite, answerGreeting, dismissGreeting, loadAll, refresh, restart, goLogin]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
