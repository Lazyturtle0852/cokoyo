import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Repo } from "./repo.js";

/**
 * 目の前で見せるQRに入れる、短い時間だけ有効な合言葉。
 *
 * 共有キーは招待リンクにも載っていて、SNSなどで知らない人の手にも渡る。
 * なので「QRを読んだ」という申告だけでは、すぐフレンドにはしない。
 * いまアプリでQRを開いている本人にだけ合言葉を渡し、それを読み取った人だけをすぐフレンドにする。
 *
 * 形は「期限（ミリ秒の36進数）.署名」。署名に本人の番号と共有キーを混ぜてあるので、
 * ほかの人の合言葉としては使えない。DBには何も残さない。
 * 有効な間は何人でも読める（数人に続けて見せることがあるため）。
 */
export const FRIEND_QR_TTL_MS = 2 * 60 * 1000;

type Owner = { id: number; share_key: string | null };

export function createFriendQr(repo: Repo) {
  let secret: Buffer | null = null;
  const key = () => (secret ??= Buffer.from(repo.secret("friend_qr", () => randomBytes(32).toString("hex")), "hex"));
  const sign = (owner: Owner, exp: string) =>
    createHmac("sha256", key()).update(`${owner.id}:${owner.share_key ?? ""}:${exp}`).digest().subarray(0, 16);

  return {
    issue(owner: Owner, now = Date.now()) {
      const expiresAt = now + FRIEND_QR_TTL_MS;
      const exp = expiresAt.toString(36);
      return { token: `${exp}.${sign(owner, exp).toString("base64url")}`, expiresInMs: FRIEND_QR_TTL_MS };
    },
    verify(owner: Owner, token: unknown, now = Date.now()): boolean {
      const m = typeof token === "string" ? /^([0-9a-z]{1,11})\.([A-Za-z0-9_-]{22})$/.exec(token) : null;
      if (!m) return false;
      const [, exp, signature] = m as unknown as [string, string, string];
      if (!timingSafeEqual(Buffer.from(signature, "base64url"), sign(owner, exp))) return false;
      return Number.parseInt(exp, 36) > now;
    },
  };
}
