import { describe, expect, it } from "vitest";
import type { AddFriendResponse, FriendQrResponse, FriendsResponse } from "../../shared/app-types.js";
import { createFriendQr, FRIEND_QR_TTL_MS } from "../src/friendQr.js";
import { createHarness, MAC } from "./helpers.js";

async function setup() {
  const h = createHarness();
  const alice = await h.signUp("ゆうき", MAC.alice);
  const bob = await h.signUp("佐藤", MAC.bob);
  const carol = await h.signUp("田中", MAC.carol);
  const tokenOf = async (p: typeof bob) => (await h.json<FriendQrResponse>(await p.get("/v1/me/friend-qr"))).token;
  const add = async (qrToken?: unknown, via = "qr") => {
    const res = await alice.post("/v1/friends", { shareKey: bob.shareKey, via, ...(qrToken === undefined ? {} : { qrToken }) });
    return { http: res.status, status: (await h.json<AddFriendResponse>(res)).status };
  };
  const friendsOfBob = async () => h.json<FriendsResponse>(await bob.get("/v1/friends"));
  return { h, alice, bob, carol, tokenOf, add, friendsOfBob };
}

describe("対面のQRの合言葉", () => {
  it("相手がいま見せているQRなら、すぐフレンドになる", async () => {
    const { bob, tokenOf, add } = await setup();
    expect(await add(await tokenOf(bob))).toEqual({ http: 201, status: "friends" });
  });

  it("共有キーだけで「QRを読んだ」と申告しても、申請にしかならない", async () => {
    const { add, friendsOfBob } = await setup();
    expect(await add()).toEqual({ http: 202, status: "requested" });
    // 申請が残った状態でもう一度申告しても、フレンドにはならない
    expect(await add()).toEqual({ http: 202, status: "requested" });
    const list = await friendsOfBob();
    expect(list.friends).toHaveLength(0);
    expect(list.requests.incoming).toHaveLength(1);
  });

  it("でたらめ・ほかの人・自分の合言葉では、すぐフレンドにならない", async () => {
    const { alice, bob, carol, tokenOf, add, friendsOfBob } = await setup();
    const good = await tokenOf(bob);
    const [exp, sig] = good.split(".") as [string, string];
    const later = (Number.parseInt(exp, 36) + 60_000).toString(36);
    const flipped = (sig[0] === "A" ? "B" : "A") + sig.slice(1);
    for (const bad of ["", "x", `${exp}.${flipped}`, `${later}.${sig}`, `${good}x`, await tokenOf(carol), await tokenOf(alice), 1, null, {}, [good]]) {
      expect(await add(bad)).toEqual({ http: 202, status: "requested" });
    }
    expect((await friendsOfBob()).friends).toHaveLength(0);
  });

  it("期限が切れた合言葉は使えない", async () => {
    const { h, bob, add } = await setup();
    const owner = h.repo.findByShareKey(bob.shareKey)!;
    const old = createFriendQr(h.repo).issue(owner, Date.now() - FRIEND_QR_TTL_MS - 1).token;
    expect(await add(old)).toEqual({ http: 202, status: "requested" });
  });

  it("リンクの申請に合言葉を付けても、承認待ちのまま", async () => {
    const { bob, tokenOf, add } = await setup();
    expect(await add(await tokenOf(bob), "link")).toEqual({ http: 202, status: "requested" });
  });

  it("ログインしていない人には合言葉を渡さない", async () => {
    const { h } = await setup();
    expect((await h.call("/v1/me/friend-qr")).status).toBe(401);
  });

  it("ブロックされている相手のQRを読んでも、フレンドにならない", async () => {
    const { alice, bob, tokenOf, add, friendsOfBob } = await setup();
    expect((await bob.post(`/v1/friends/${alice.userId}/block`)).status).toBe(200);
    expect(await add(await tokenOf(bob))).toEqual({ http: 202, status: "requested" });
    expect((await friendsOfBob()).friends).toHaveLength(0);
  });
});
