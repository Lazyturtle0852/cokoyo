// 接続先と、ページの外枠の設定
//
// バックエンドのURLは次の順で決まる。どれもなければ、ブラウザの中の模擬バックエンドを使う。
//   1. ページのURLの ?api=<URL>        例）http://localhost:5173/?api=http://localhost:8080
//      手元（開発サーバーか localhost）でだけ効く。本番の接続先は、ビルドで決めたものから変えない。
//   2. 環境変数 VITE_API_BASE_URL       例）app/.env.local に VITE_API_BASE_URL=http://localhost:8080
//
// 外枠は2種類ある。
//   app     … スマホ枠も説明も無し。画面いっぱいにアプリだけ。本番（/）で使う。
//   explain … スマホ枠・デモ操作・通信の中身つき。説明用（/explain と /test）。
// 開発中は explain のまま動かしたいので、こちらを既定にしてある。
// 本番のビルドだけ VITE_SHELL=app を渡す（deploy/update.sh）。?shell=app でも切り替えられる。

const query = (name: string) => {
  try { return new URLSearchParams(window.location.search).get(name) ?? ''; } catch { return ''; }
};

const isLocalPage = () => {
  try { return ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname); } catch { return false; }
};
const apiFromUrl = import.meta.env.DEV || isLocalPage() ? query('api') : '';

export const config = {
  apiBaseUrl: apiFromUrl || import.meta.env.VITE_API_BASE_URL || '',
};

/**
 * 招待リンク。今いるページ（/ ・ /explain/ ・ /test/）のURLに ?add=<共有キー> を足す。
 * 配った先でも同じビルドに戻ってくるので、本番のドメインを埋め込む必要がない。
 * 開発中の ?api= などもそのまま残るので、手元でも受け取り側を試せる。
 * 受け取る側は src/app/invite.ts。
 */
export const shareLink = (shareKey: string) => {
  try {
    const url = new URL(window.location.href);
    url.hash = '';
    url.searchParams.set('add', shareKey);
    // LINE はこれが付いていると、アプリの中の小さなブラウザではなく
    // ふだん使っているブラウザで開いてくれる。登録ずみの人が
    // 「はじめての登録」からやり直しになるのを防ぐ（src/app/browser.ts）。
    url.searchParams.set('openExternalBrowser', '1');
    return url.toString();
  } catch { return `?add=${shareKey}&openExternalBrowser=1`; }
};

/** グループの招待リンク（?group=<鍵>）。受け取る側は src/app/invite.ts */
export const groupLink = (inviteKey: string) => {
  try {
    const url = new URL(window.location.href);
    url.hash = '';
    url.search = query('shell') ? `?shell=${encodeURIComponent(query('shell'))}` : '';
    url.searchParams.set('group', inviteKey);
    url.searchParams.set('openExternalBrowser', '1'); // LINE の中ではなく、ふだんのブラウザで開く
    return url.toString();
  } catch { return `?group=${inviteKey}&openExternalBrowser=1`; }
};

/**
 * 目の前の相手に見せるQR。招待リンクに、短い時間だけ有効な合言葉（t）を付ける。
 * アプリのカメラで読むと、すぐフレンドになる。標準のカメラで開いたときは、ふつうの招待リンクと同じ。
 */
export const meetLink = (shareKey: string, token: string) => {
  try {
    const url = new URL(shareLink(shareKey));
    url.searchParams.set('t', token);
    return url.toString();
  } catch { return `${shareLink(shareKey)}&t=${token}`; }
};

/**
 * ストーリーズの画像に載せるQR。招待リンクに from=story の印を付ける。
 * ストーリーズは知らない人も見るので、アプリのカメラで読まれたときも
 * すぐにはフレンドにせず、申請にする（src/phone/QrScanner.tsx）。
 */
export const storyLink = (shareKey: string) => {
  try {
    const url = new URL(shareLink(shareKey));
    url.searchParams.set('from', 'story');
    return url.toString();
  } catch { return `${shareLink(shareKey)}&from=story`; }
};

/**
 * 問い合わせ・ご意見の Google フォーム（設定タブ・/about/ などから開く）。
 * フォームを作り直したときは VITE_FEEDBACK_URL で差し替えられる。
 * public/ の静的ページ（about・terms・privacy）には直接書いてあるので、そちらも直す。
 */
export const feedbackFormUrl = import.meta.env.VITE_FEEDBACK_URL || 'https://forms.gle/7kGjMCf6GCTB4bWU6';

export const useMockBackend = !config.apiBaseUrl;

export type Shell = 'app' | 'explain';
export const shell: Shell =
  (query('shell') || import.meta.env.VITE_SHELL) === 'app' ? 'app' : 'explain';
