// バックエンドとの通信
//
// 画面はこのファイルの api.* だけを使う。
// 接続先は src/config.ts で決まる（模擬バックエンドか、本物のURLか）。
// パス・受け取るもの・返すものは docs/api-for-backend.md と src/api/types.ts を見る。

import { config, useMockBackend } from '../config';
import { pendingInvite } from '../app/invite';
import { mockBackend } from './mockBackend';
import { flushNetworkErrors, rememberNetworkError } from './networkReport';
import type { AdminGroupsResponse, Group, GroupDetailResponse, GroupInviteResponse, GroupsResponse,
  AddFriendResponse, ApiErrorBody, FriendQrResponse, InviteResponse, BestResponse, BlockResponse, CheckResponse,
  AdminLogsResponse, AdminSessionResponse, AdminStatsResponse, DebugDbResponse, FeedbackResponse, SuggestionsResponse, FriendsResponse, MacAddressView, Me, PointsResponse, GreetResponse, InsightsResponse, GreetingsResponse, PushKeyResponse, PushSubscriptionBody, ReactionResponse, SlimeColor, UserRef,
} from './types';

// ---------------------------------------------------------------
// 通信の記録（画面右の「バックエンドとの通信」に出す）
// ---------------------------------------------------------------
export interface CallRecord {
  method: string;
  path: string;
  body?: unknown;
  status: number;
  json: unknown;
  withToken: boolean;
}

let log: { actionName: string; calls: CallRecord[] } = { actionName: '', calls: [] };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export const callLog = {
  subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
  get: () => log,
  begin(actionName: string) { log = { actionName, calls: [] }; emit(); },
};

const push = (c: CallRecord) => { log = { ...log, calls: [...log.calls, c] }; emit(); };

// ---------------------------------------------------------------
// 送る
// ---------------------------------------------------------------
export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 返事まで届かなかった GET を送り直すまでの待ち時間。長さが送り直す回数 */
const NETWORK_RETRY_DELAYS = [500, 1500];

/**
 * silent: 「バックエンドとの通信」に記録しない。
 * 説明用ページが裏で叩くもの（DBの中身）に使う。直前の操作の記録を汚さないため。
 * retry: 返事まで届かなかったら送り直す。二重に届いても結果が同じものだけに付ける（GET は常に送り直す）。
 */
async function request<T>(method: string, path: string, body?: Record<string, unknown>, silent = false, retry = method === 'GET'): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const withSession = useMockBackend ? mockBackend.sim.signedIn() : true;

  let status: number;
  let json: unknown;
  if (useMockBackend) {
    await wait(160); // 通信している感じを出す
    ({ status, json } = await mockBackend.handle(method, path, headers, body));
  } else {
    // fetch が投げるのは、サーバーの返事まで届かなかったとき（電波の切れ目、
    // 開いた直後や裏から戻った直後でまだ繋がっていない、など）。たいていは一瞬なので、
    // 何度送っても結果が同じもの（GET と、retry を付けた書き込み）だけ、少し待って送り直す。
    // ほかの書き込みは、届いていたのに返事だけ失われた場合に二重になるので送り直さない。
    // iPhone では、裏に回っているあいだに切れた接続へ送って十数秒後に失敗することがあり、
    // 送り直せば新しい接続で届く。
    const base = config.apiBaseUrl.replace(/\/$/, '');
    const retryDelays = retry ? NETWORK_RETRY_DELAYS : [];
    for (let attempt = 0; ; attempt++) {
      const started = performance.now();
      try {
        const res = await fetch(base + path, {
          method, headers, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined,
        });
        status = res.status;
        json = status === 204 ? null : await res.json().catch(() => null);
        flushNetworkErrors(base); // 繋がらなかった記録が溜まっていれば、繋がった今のうちに送る
        break;
      } catch (e) {
        if (attempt < retryDelays.length) { await wait(retryDelays[attempt]); continue; }
        // 送り直しても駄目だったものだけ残す。ms は最後の1回ぶん
        const message = String((e as Error).message ?? e);
        rememberNetworkError({
          method, path, ms: Math.round(performance.now() - started),
          message: attempt > 0 ? `${message}（${attempt + 1}回送って全部失敗）` : message,
        });
        if (!silent) push({ method, path, body, status: 0, json: { error: { message } }, withToken: withSession });
        throw new ApiError(
          navigator.onLine === false
            ? 'インターネットに繋がっていないようです。電波の良いところでもう一度お試しください'
            : '通信できませんでした。電波の良いところでもう一度お試しください',
          0,
        );
      }
    }
  }

  if (!silent) push({ method, path, body, status, json, withToken: withSession });

  if (status >= 400) {
    const err = (json as ApiErrorBody | null)?.error;
    throw new ApiError(err?.message ?? `通信に失敗しました（${status}）`, status, err?.code);
  }
  return json as T;
}

const id = encodeURIComponent;

/**
 * 前にログインした keio.jp のアドレス。ログインし直すときに Google へ渡す（アカウントを選ぶ手間を減らす）。
 * 自分でログアウトしたら消す（共用の端末で、次の人に前の人のアドレスが出ないように）。
 */
const LAST_EMAIL_KEY = 'cokoyo-last-email:v1';
export function rememberLoginEmail(email: string | null) {
  try { if (email) localStorage.setItem(LAST_EMAIL_KEY, email); else localStorage.removeItem(LAST_EMAIL_KEY); } catch { /* 保存できない環境 */ }
}
function lastLoginEmail(): string {
  try { return localStorage.getItem(LAST_EMAIL_KEY) ?? ''; } catch { return ''; }
}

/** 送り直しても同じものだと分かるように、書き込み1回ごとに付ける使い捨ての ID */
const newSendId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;

export const api = {
  // 認証・初回登録
  getSession: () => request<{ email: string; displayName: string; status: 'onboarding' | 'ready' }>('GET', '/v1/auth/session'),
  beginLogin: () => {
    if (useMockBackend) { mockBackend.sim.login(); window.location.reload(); return; }
    const params = new URLSearchParams();
    const invite = pendingInvite();
    if (invite) params.set('add', invite);
    // 前にログインしたアドレスを渡すと、Google のアカウント選びが1つ減る
    const hint = lastLoginEmail();
    if (hint) params.set('hint', hint);
    const q = params.toString();
    window.location.assign(`${config.apiBaseUrl.replace(/\/$/, '')}/v1/auth/google${q ? `?${q}` : ''}`);
  },
  logout: () => request<null>('POST', '/v1/auth/logout'),
  logoutAll: () => request<null>('POST', '/v1/auth/logout-all'),
  deleteAccount: () => request<null>('DELETE', '/v1/me'),
  /** 表示名だけで登録を終える。端末はこのあと addMac で足す（後回しにもできる） */
  completeOnboarding: (displayName: string) =>
    request<Me>('POST', '/v1/onboarding', { displayName }),
  getMe: (silent = false) => request<Me>('GET', '/v1/me', undefined, silent),
  // 同じ値で上書きするだけなので、二重に届いても同じ
  updateMe: (patch: { displayName?: string; hidden?: boolean; discoverable?: boolean; color?: SlimeColor | null }) => request<Me>('PATCH', '/v1/me', patch, false, true),
  updateAvatar: (image: string) => request<Me>('PUT', '/v1/me/avatar', { image }),
  removeAvatar: () => request<Me>('DELETE', '/v1/me/avatar'),
  // プッシュ通知（この端末に送ってよいか）。登録・取り消しは同じ宛先なら何度届いても同じ
  getPushKey: () => request<PushKeyResponse>('GET', '/v1/push/key', undefined, true),
  subscribePush: (sub: PushSubscriptionBody) => request<null>('POST', '/v1/push/subscriptions', { ...sub }, false, true),
  unsubscribePush: (endpoint: string) => request<null>('DELETE', '/v1/push/subscriptions', { endpoint }, false, true),
  getMacs: () => request<{ macs: MacAddressView[]; limit: number }>('GET', '/v1/me/macs'),
  addMac: (mac: string, label: string) => request<MacAddressView>('POST', '/v1/me/macs', { mac, label }),
  editMac: (id: number, patch: { mac?: string; label?: string }) =>
    request<MacAddressView>('PATCH', `/v1/me/macs/${id}`, patch),
  deleteMac: (id: number) => request<null>('DELETE', `/v1/me/macs/${id}`),

  // 在校確認とポイント
  // ポイントは1日1回（マッチは相手ごとに1日1回）しか入らないので、二重に届いても増えない
  check: (silent = false) => request<CheckResponse>('POST', '/v1/checks', undefined, silent, true),
  /** 様子を見るだけ。ポイントは入らない */
  look: () => request<CheckResponse>('GET', '/v1/presence', undefined, true),
  getPoints: (silent = false) => request<PointsResponse>('GET', '/v1/points', undefined, silent),

  // フレンド
  getFriends: (silent = false) => request<FriendsResponse>('GET', '/v1/friends', undefined, silent),
  // 知り合いかも（フレンドのフレンド）
  getSuggestions: (silent = false) => request<SuggestionsResponse>('GET', '/v1/friends/suggestions', undefined, silent),
  // おすすめから申請する（相手の承認でフレンドになる）
  addFriendById: (userId: string) => request<AddFriendResponse>('POST', '/v1/friends', { userId, via: 'suggestion' }),
  // グループ（サークル・研究会など）
  getGroups: (silent = false) => request<GroupsResponse>('GET', '/v1/groups', undefined, silent),
  getGroup: (groupId: string) => request<GroupDetailResponse>('GET', `/v1/groups/${id(groupId)}`),
  createGroup: (name: string) => request<Group>('POST', '/v1/groups', { name }),
  renameGroup: (groupId: string, name: string) => request<Group>('PATCH', `/v1/groups/${id(groupId)}`, { name }),
  renewGroupLink: (groupId: string) => request<Group>('POST', `/v1/groups/${id(groupId)}/invite-key`),
  leaveGroup: (groupId: string) => request<null>('DELETE', `/v1/groups/${id(groupId)}/members/me`),
  removeGroupMember: (groupId: string, userId: string) => request<Group>('DELETE', `/v1/groups/${id(groupId)}/members/${id(userId)}`),
  /** 招待リンクの中身を見る（まだ入らない） */
  getGroupInvite: (key: string) => request<GroupInviteResponse>('GET', `/v1/group-invites/${id(key)}`),
  joinGroup: (key: string) => request<Group>('POST', `/v1/group-invites/${id(key)}/join`),
  // qrToken は、相手がいま見せているQRの合言葉。無い・切れているときは申請になる
  addFriend: (shareKey: string, via: 'qr' | 'link', qrToken?: string) =>
    request<AddFriendResponse>('POST', '/v1/friends', { shareKey, via, ...(qrToken ? { qrToken } : {}) }),
  /** 自分のQRに入れる合言葉（短い時間で切れる） */
  getFriendQr: () => request<FriendQrResponse>('GET', '/v1/me/friend-qr', undefined, true),
  /** 招待リンク・QRの相手を調べる（申請はしない） */
  getInvite: (shareKey: string) => request<InviteResponse>('GET', `/v1/invites/${id(shareKey)}`),
  acceptRequest: (requestId: string) => request<{ status: 'friends'; user: UserRef }>('POST', `/v1/friend-requests/${id(requestId)}/accept`),
  declineRequest: (requestId: string) => request<null>('POST', `/v1/friend-requests/${id(requestId)}/decline`),
  requestBest: (userId: string) => request<BestResponse>('POST', `/v1/friends/${id(userId)}/best`),
  endBest: (userId: string) => request<BestResponse>('DELETE', `/v1/friends/${id(userId)}/best`),
  block: (userId: string) => request<BlockResponse>('POST', `/v1/friends/${id(userId)}/block`),
  unblock: (userId: string) => request<BlockResponse>('DELETE', `/v1/friends/${id(userId)}/block`),

  // スライムの連打（相手の画面にあなたのスライムが出たときに届く）
  // sendId で送り直しを見分けてもらうので、二重に届いても足されない
  react: (userId: string, count: number) =>
    request<ReactionResponse>('POST', `/v1/friends/${id(userId)}/reactions`, { count, sendId: newSendId() }, false, true),

  // YO！（キャンパスにいるフレンドに「わたしもいるよ」と知らせる）。30分以内の送り直しはサーバーが知らせない
  greet: (userId: string) => request<GreetResponse>('POST', `/v1/friends/${id(userId)}/greet`, undefined, false, true),
  getGreetings: (silent = false) => request<GreetingsResponse>('GET', '/v1/greetings', undefined, silent),
  clearGreetings: () => request<null>('DELETE', '/v1/greetings', undefined, true, true),

  // 説明用ページ（/explain）だけが使う。アプリ本体は使わない。
  // 問い合わせ・ご意見（アプリの中から送る）
  sendFeedback: (message: string) => request<FeedbackResponse>('POST', '/v1/feedback', { message }),

  debugDb: () => request<DebugDbResponse>('GET', '/v1/debug/db', undefined, true),

  // 管理用パスワード（/admin と /explain の入口）。どれも「バックエンドとの通信」には記録しない。
  adminSession: () => request<AdminSessionResponse>('GET', '/v1/admin/session', undefined, true),
  adminLogin: (password: string) => request<null>('POST', '/v1/admin/login', { password }, true),
  adminLogout: () => request<null>('POST', '/v1/admin/logout', undefined, true),
  adminStats: () => request<AdminStatsResponse>('GET', '/v1/admin/stats', undefined, true),
  adminDb: () => request<DebugDbResponse>('GET', '/v1/admin/db', undefined, true),
  adminLogs: () => request<AdminLogsResponse>('GET', '/v1/admin/logs', undefined, true),
  adminGroups: () => request<AdminGroupsResponse>('GET', '/v1/admin/groups', undefined, true),
  adminDeleteGroup: (groupId: string) => request<null>('DELETE', `/v1/admin/groups/${id(groupId)}`, undefined, true),
  adminInsights: () => request<InsightsResponse>('GET', '/v1/admin/insights', undefined, true),
};
