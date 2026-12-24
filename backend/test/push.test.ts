import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FriendsResponse, Me, PushKeyResponse } from "../../shared/app-types.js";
import { createHarness, MAC } from "./helpers.js";

const SUB = {
  endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
  keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" },
};

async function friends() {
  const h = createHarness();
  const alice = await h.signUp("ゆうき", MAC.alice);
  const bob = await h.signUp("佐藤", MAC.bob);
  await alice.post("/v1/friends", bob.qr());
  const bobId = h.repo.findByUserId(bob.userId)!.id;
  return { h, alice, bob, bobId };
}

describe("スライムの色", () => {
  it("選んだ色が自分とフレンドに返り、null で選ばない状態に戻る", async () => {
    const { h, alice, bob } = await friends();
    const me = await h.json<Me>(await alice.patch("/v1/me", { color: "mint" }));
    expect(me.color).toBe("mint");
    const list = await h.json<FriendsResponse>(await bob.get("/v1/friends"));
    expect(list.friends.find((f) => f.userId === alice.userId)?.color).toBe("mint");

    const back = await h.json<Me>(await alice.patch("/v1/me", { color: null }));
    expect(back.color).toBeUndefined();
  });

  it("色を変えても、ほかの設定は変わらない。決まっていない色は断る", async () => {
    const { h, alice } = await friends();
    await alice.patch("/v1/me", { hidden: true });
    const me = await h.json<Me>(await alice.patch("/v1/me", { color: "blue" }));
    expect(me.hidden).toBe(true);
    expect((await alice.patch("/v1/me", { color: "gold" })).status).toBe(400);
    expect((await alice.patch("/v1/me", { color: "__proto__" })).status).toBe(400);
  });
});

describe("プッシュ通知", () => {
  it("公開鍵はログインした人にだけ返す", async () => {
    const { h, alice } = await friends();
    expect((await h.call("/v1/push/key")).status).toBe(401);
    expect(await h.json<PushKeyResponse>(await alice.get("/v1/push/key"))).toEqual({ publicKey: "test-public-key" });
  });

  it("知っている通知サーバー以外の宛先は受け付けない", async () => {
    const { alice } = await friends();
    expect((await alice.post("/v1/push/subscriptions", { ...SUB, endpoint: "https://10.0.0.1/x" })).status).toBe(400);
    expect((await alice.post("/v1/push/subscriptions", { ...SUB, endpoint: "http://fcm.googleapis.com/x" })).status).toBe(400);
    expect((await alice.post("/v1/push/subscriptions", { ...SUB, endpoint: "https://fcm.googleapis.com.evil.example/x" })).status).toBe(400);
    expect((await alice.post("/v1/push/subscriptions", { ...SUB, keys: { p256dh: "a b", auth: "c" } })).status).toBe(400);
    expect((await alice.post("/v1/push/subscriptions", { ...SUB, endpoint: "https://web.push.apple.com/QGx" })).status).toBe(204);
  });

  it("つんつんでは通知しない", async () => {
    const { h, alice, bob } = await friends();
    await bob.post("/v1/push/subscriptions", SUB);
    await alice.post(`/v1/friends/${bob.userId}/reactions`, { count: 5 });
    expect(h.push.sent).toHaveLength(0);
  });

  it("どの端末でもログインが切れた人には送らず、宛先も消す", async () => {
    const { h, alice, bob, bobId } = await friends();
    await bob.post("/v1/push/subscriptions", SUB);
    h.repo.deleteSessionsOf(bobId);
    // 送るかどうかは、身代わりではなく本物の送信処理が決めるので、ここでは宛先が消えたことを見る
    const { createPushSender } = await import("../src/push.js");
    await createPushSender(h.repo).send(bobId, { title: "t", body: "b", url: "/", tag: "t" });
    expect(h.repo.listPush(bobId)).toHaveLength(0);
  });

  it("同じ宛先は1行のまま、取り消し・全端末ログアウトで消える", async () => {
    const { h, bob, bobId } = await friends();
    await bob.post("/v1/push/subscriptions", SUB);
    await bob.post("/v1/push/subscriptions", SUB);
    expect(h.repo.listPush(bobId)).toHaveLength(1);
    expect((await bob.del("/v1/push/subscriptions", { endpoint: SUB.endpoint })).status).toBe(204);
    expect(h.repo.listPush(bobId)).toHaveLength(0);

    await bob.post("/v1/push/subscriptions", SUB);
    await bob.post("/v1/auth/logout-all");
    expect(h.repo.listPush(bobId)).toHaveLength(0);
  });
});

describe("フレンド申請の通知", () => {
  // 鳴らすのは申請の1分後
  beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }); });
  afterEach(() => { vi.useRealTimers(); });
  const wait = () => vi.advanceTimersByTime(61_000);
  const link = (p: { shareKey: string }) => ({ shareKey: p.shareKey, via: "link" });
  async function strangers() {
    const h = createHarness();
    const alice = await h.signUp("ゆうき", MAC.alice);
    const bob = await h.signUp("佐藤", MAC.bob);
    return { h, alice, bob, id: (p: { userId: string }) => h.repo.findByUserId(p.userId)!.id };
  }

  it("申請が届いた人にだけ知らせる。送った人の名前は入れない", async () => {
    const { h, alice, bob, id } = await strangers();
    expect((await alice.post("/v1/friends", link(bob))).status).toBe(202);
    expect(h.push.sent).toHaveLength(0);
    wait();
    expect(h.push.sent).toHaveLength(1);
    expect(h.push.sent[0]!.userId).toBe(id(bob));
    expect(h.push.sent[0]!.message.url).toBe("/?open=friends");
    expect(JSON.stringify(h.push.sent[0]!.message)).not.toContain("ゆうき");
  });

  it("送り直し・取り消して出し直しでは、もう一度鳴らさない", async () => {
    const { h, alice, bob } = await strangers();
    const first = (await (await alice.post("/v1/friends", link(bob))).json()) as { requestId: string };
    wait();
    await alice.post("/v1/friends", link(bob));
    expect((await alice.post(`/v1/friend-requests/${first.requestId}/decline`)).status).toBe(204);
    expect((await alice.post("/v1/friends", link(bob))).status).toBe(202);
    wait();
    expect(h.push.sent).toHaveLength(1);
  });

  it("すぐ取り消した申請では鳴らさず、あとで申請し直したら鳴らす", async () => {
    const { h, alice, bob } = await strangers();
    const first = (await (await alice.post("/v1/friends", link(bob))).json()) as { requestId: string };
    await alice.post(`/v1/friend-requests/${first.requestId}/decline`);
    wait();
    expect(h.push.sent).toHaveLength(0);
    await alice.post("/v1/friends", link(bob));
    wait();
    expect(h.push.sent).toHaveLength(1);
  });

  it("退会して登録し直しても、同じ相手をもう一度は鳴らせない", async () => {
    const { h, alice, bob, id } = await strangers();
    const sub = h.repo.findByUserId(alice.userId)!.google_sub;
    await alice.post("/v1/friends", link(bob));
    wait();
    expect((await alice.del("/v1/me")).status).toBe(204);
    const again = h.repo.findOrCreateGoogleUser(sub, "again@keio.jp");
    h.repo.completeUser(again.id, "ゆうき", { mac: MAC.alice.replace(/[:-]/g, "").toLowerCase(), label: "端末" });
    h.repo.createSession(again.id, "again-session-token");
    const res = await h.call("/v1/friends", { method: "POST", token: "again-session-token", body: JSON.stringify(link(bob)) });
    expect(res.status).toBe(202);
    wait();
    expect(h.push.sent.filter((p) => p.userId === id(bob))).toHaveLength(1);
  });

  it("QRや、相手の申請への返事でフレンドになったときは鳴らさない", async () => {
    const { h, alice, bob } = await strangers();
    const carol = await h.signUp("鈴木", "02:00:00:00:00:77");
    await alice.post("/v1/friends", carol.qr());
    wait();
    expect(h.push.sent).toHaveLength(0);
    await alice.post("/v1/friends", link(bob));
    expect((await bob.post("/v1/friends", link(alice))).status).toBe(201);
    wait();
    expect(h.push.sent).toHaveLength(0);
  });

  it("ブロックされている相手には知らせず、返事は変わらない", async () => {
    const { h, alice, bob } = await strangers();
    await bob.post(`/v1/friends/${alice.userId}/block`);
    const res = await alice.post("/v1/friends", link(bob));
    expect(res.status).toBe(202);
    expect(((await res.json()) as { status: string }).status).toBe("requested");
    wait();
    expect(h.push.sent).toHaveLength(0);
  });

  it("申請のあとでブロックされたら鳴らさない", async () => {
    const { h, alice, bob } = await strangers();
    await alice.post("/v1/friends", link(bob));
    await bob.post(`/v1/friends/${alice.userId}/block`);
    wait();
    expect(h.push.sent).toHaveLength(0);
  });

  it("1人に鳴らすのは1日10回まで。申請そのものは届く", async () => {
    const { h, bob } = await strangers();
    for (let i = 0; i < 12; i++) {
      const p = await h.signUp(`人${i}`, `02:00:00:00:01:${String(i).padStart(2, "0")}`);
      await p.post("/v1/friends", link(bob));
    }
    wait();
    expect(h.push.sent).toHaveLength(10);
    const list = await h.json<FriendsResponse>(await bob.get("/v1/friends"));
    expect(list.requests.incoming).toHaveLength(12);
  });
});
