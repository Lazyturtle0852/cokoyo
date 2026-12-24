// 招待リンクを受け取る側
//
// リンクの形は「今開いているページ + ?add=<共有キー>」。
//   本番    https://cokoyo.lazyta-toru.net/?add=sk_xxxxxxxx
//   説明用  https://cokoyo.lazyta-toru.net/explain/?add=sk_xxxxxxxx
// パス（/add/<キー>）ではなくクエリにしてあるのは、ビルドの base が './' で、
// 深いパスから開くと assets の相対パスがずれて読み込めなくなるため。
//
// リンクを開いた人がまだ登録していないこともある。その場合は登録が終わるまで
// キーを預かっておきたいので、URLから外すと同時に sessionStorage に写す。

const PARAM = 'add';
const STORE = 'cokoyo-invite:v1';
// グループの招待リンク（?group=<鍵>）。預かり方はフレンドの招待と同じ
const GROUP_PARAM = 'group';
const GROUP_STORE = 'cokoyo-group-invite:v1';
const isGroupKey = (s: string) => /^gk_[0-9a-f]{32}$/.test(s);

const isShareKey = (s: string) => /^sk_[0-9A-Za-z]{4,64}$/.test(s);

/**
 * URLに招待リンクのキーが載っていれば預かり、URLからは消す。
 * アプリの起動時に一度だけ呼ぶ。
 */
export function takeInviteFromUrl() {
  try {
    const url = new URL(window.location.href);
    const key = url.searchParams.get(PARAM) ?? '';
    const group = url.searchParams.get(GROUP_PARAM) ?? '';
    if (!key && !group) return;
    url.searchParams.delete(PARAM);
    url.searchParams.delete(GROUP_PARAM);
    url.searchParams.delete('openExternalBrowser'); // LINE向けの印。残しておく意味は無い
    url.searchParams.delete('t'); // 対面のQRの合言葉。アプリのカメラで読んだときだけ使う
    url.searchParams.delete('from'); // ストーリーズのQRの印。開いた後は使わない（どこから来ても申請の前に確かめる）
    // 履歴に残すと「戻る」で申請をやり直すことになるので、今の履歴を置き換える
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    if (isShareKey(key)) sessionStorage.setItem(STORE, key);
    if (isGroupKey(group)) sessionStorage.setItem(GROUP_STORE, group);
  } catch { /* URLもsessionStorageも使えない環境。招待リンクだけ効かない */ }
}

/** 預かっている共有キー。無ければ空文字 */
export function pendingInvite(): string {
  try { return sessionStorage.getItem(STORE) ?? ''; } catch { return ''; }
}

/** 使い終わった（または使えなかった）ので捨てる */
export function clearPendingInvite() {
  try { sessionStorage.removeItem(STORE); } catch { /* 何もしない */ }
}

/** 預かっているグループの鍵。無ければ空文字 */
export function pendingGroup(): string {
  try { return sessionStorage.getItem(GROUP_STORE) ?? ''; } catch { return ''; }
}
export function clearPendingGroup() {
  try { sessionStorage.removeItem(GROUP_STORE); } catch { /* 何もしない */ }
}
