import { createAdminAuth } from "../src/admin.js";
import { createApp } from "../src/app.js";
import { openDb } from "../src/db.js";
import type { DtcClient, Lookup } from "../src/dtc.js";
import type { PushMessage, PushSender } from "../src/push.js";
import { createFriendQr } from "../src/friendQr.js";
import { createRepo } from "../src/repo.js";
import { newSecret } from "../src/auth.js";

/** 在校と天気を明示的に決められるスタブ。 */
export class StubDtc implements DtcClient {
  readonly asked: string[] = [];
  private readonly byMac = new Map<string, Lookup>();
  private condition = "cloudy";

  set(mac: string, lookup: Lookup): void {
    this.byMac.set(mac, lookup);
  }
  setWeather(condition: string): void {
    this.condition = condition;
  }
  async latest(mac: string): Promise<Lookup> {
    this.asked.push(mac);
    return this.byMac.get(mac) ?? { status: "absent" };
  }
  async weather(): Promise<string | null> {
    return this.condition;
  }
}

/** 通知を送ったことにして、送った中身を覚えておく。 */
export class StubPush implements PushSender {
  readonly sent: Array<{ userId: number; message: PushMessage }> = [];
  publicKey() { return "test-public-key"; }
  async send(userId: number, message: PushMessage) { this.sent.push({ userId, message }); }
}

export function createHarness() {
  const dtc = new StubDtc();
  const push = new StubPush();
  const repo = createRepo(openDb(":memory:"));
  const app = createApp(repo, dtc, null, createAdminAuth(ADMIN_PASSWORD), push);

  const call = async (
    path: string,
    init: (RequestInit & { token?: string }) | undefined = undefined,
  ) => {
    const headers = new Headers(init?.headers);
    headers.set("content-type", "application/json");
    headers.set("origin", "http://localhost:5173");
    if (init?.token) headers.set("cookie", `cokoyo_session=${init.token}`);
    return app.request(`/api${path}`, { ...init, headers });
  };

  const json = async <T>(res: Response): Promise<T> => (await res.json()) as T;

  /** 管理用パスワードで入り、その Cookie を付けて呼ぶ関数を返す。 */
  const adminLogin = async () => {
    const res = await call("/v1/admin/login", { method: "POST", body: JSON.stringify({ password: ADMIN_PASSWORD }) });
    if (res.status !== 204) throw new Error(`admin login failed: ${res.status}`);
    const cookie = (res.headers.get("set-cookie") ?? "").split(";", 1)[0] ?? "";
    return (path: string) => call(path, { headers: { cookie } });
  };

  /** 登録して、その人を操作するための一式を返す。 */
  const signUp = async (displayName: string, mac: string) => {
    const sub = newSecret();
    const email = `${sub.slice(0, 12).toLowerCase()}@keio.jp`;
    const pending = repo.findOrCreateGoogleUser(sub, email);
    const user = repo.completeUser(pending.id, displayName, { mac: mac.replace(/[:-]/g, "").toLowerCase(), label: "端末" });
    const sessionToken = newSecret();
    repo.createSession(user.id, sessionToken);
    const me = { userId: user.user_id, shareKey: user.share_key as string, sessionToken };
    return {
      ...me,
      mac,
      /** この人がいま見せているQRを、アプリのカメラで読んだときに送る中身 */
      qr: () => ({ shareKey: me.shareKey, via: "qr", qrToken: createFriendQr(repo).issue(user).token }),
      get: (p: string) => call(p, { token: me.sessionToken }),
      post: (p: string, body?: unknown) =>
        call(p, { method: "POST", token: me.sessionToken, body: body ? JSON.stringify(body) : undefined }),
      patch: (p: string, body: unknown) =>
        call(p, { method: "PATCH", token: me.sessionToken, body: JSON.stringify(body) }),
      del: (p: string, body?: unknown) =>
        call(p, { method: "DELETE", token: me.sessionToken, body: body ? JSON.stringify(body) : undefined }),
    };
  };

  return { app, repo, dtc, push, call, json, signUp, adminLogin };
}

export const ADMIN_PASSWORD = "test-admin-password";

export const MAC = {
  alice: "a2b41c9e7703",
  bob: "6e0d33b1c840",
  carol: "55e0a1b7cc94",
} as const;

export const present = (buildingKey?: string): Lookup =>
  ({ status: "present", ...(buildingKey ? { buildingKey } : {}) }) as Lookup;
