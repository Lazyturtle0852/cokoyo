import { createHash, randomBytes } from "node:crypto";

/**
 * 外向けのIDは、MACなどから導出せずランダムに作る。
 * MACの空間は狭いので、ハッシュにすると総当たりで元に戻せてしまう。
 */
function rand(bytes: number): string {
  return randomBytes(bytes).toString("hex");
}

export const newUserId = () => `u_${rand(8)}`;
export const newShareKey = () => `sk_${rand(8)}`;
export const newRequestId = () => `fr_${rand(8)}`;
/** セッションの秘密値は平文で保存しない。256bit乱数なのでストレッチングは不要。 */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** グループの番号。画面とのやりとりに使う */
export const newGroupId = (): string => `g_${randomBytes(9).toString("hex")}`;
/** グループの招待リンクに載せる鍵。当てられない長さにする */
export const newGroupKey = (): string => `gk_${randomBytes(16).toString("hex")}`;
