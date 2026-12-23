import { describe, expect, it } from "vitest";
import type { CheckResponse, InsightsResponse, Me } from "../../shared/app-types.js";
import { createHarness, MAC, present } from "./helpers.js";

type H = ReturnType<typeof createHarness>;
/** 表示名だけで登録を終えた人 */
const join = async (h: H, name: string) => {
  const user = h.repo.findOrCreateGoogleUser(`sub-${name}`, `${name}@keio.jp`);
  const token = `token-${name}`;
  h.repo.createSession(user.id, token);
  const post = (path: string, body?: unknown) => h.call(path, { method: "POST", token, body: JSON.stringify(body ?? {}) });
  const res = await post("/v1/onboarding", { displayName: name });
  return { res, token, post, me: await h.json<Me>(res) };
};

describe("端末をあとから登録する", () => {
  it("表示名だけで登録が終わり、端末はあとから足せる", async () => {
    const h = createHarness();
    const a = await join(h, "aoi");
    expect(a.res.status).toBe(201);
    expect(a.me.macs).toEqual([]);
    expect((await a.post("/v1/me/macs", { mac: MAC.alice, label: "iPhone" })).status).toBe(201);
    h.dtc.set(MAC.alice, present("kappa"));
    const r = await h.json<CheckResponse>(await a.post("/v1/checks"));
    expect(r.me.presence).toBe("present");
  });

  it("登録前に確認していても、同じ日に登録すれば、在校・ポイント・フレンドからの見え方がすぐ切り替わる", async () => {
    const h = createHarness();
    const a = await join(h, "aoi");
    const bob = await h.signUp("佐藤", MAC.bob);
    await a.post("/v1/friends", bob.qr());
    h.dtc.set(MAC.alice, present("iota"));
    h.dtc.set(MAC.bob, present("iota"));
    await a.post("/v1/checks"); // 登録前
    await a.post("/v1/me/macs", { mac: MAC.alice, label: "iPhone" });

    const r = await h.json<CheckResponse>(await a.post("/v1/checks"));
    expect(r.me.presence).toBe("present");
    expect(r.points.awarded.map((p) => p.kind)).toEqual(["base", "first"]);
    const seen = (await h.json<CheckResponse>(await bob.post("/v1/checks"))).friends[0];
    expect(seen).toEqual({ userId: a.me.userId, present: true });
  });

  it("送ってきた MAC が正しくなければ、登録ごと断る", async () => {
    const h = createHarness();
    const user = h.repo.findOrCreateGoogleUser("sub-x", "x@keio.jp");
    h.repo.createSession(user.id, "tx");
    for (const mac of ["", null, "zz"]) {
      const res = await h.call("/v1/onboarding", { method: "POST", token: "tx", body: JSON.stringify({ displayName: "x", mac, label: "端末" }) });
      expect(res.status).toBe(400);
    }
    expect(h.repo.findById(user.id)?.onboarding_completed_at).toBeNull();
  });

  it("未登録のあいだは、来校もポイントも付かない。フレンドの在校は見える", async () => {
    const h = createHarness();
    const a = await join(h, "aoi");
    const bob = await h.signUp("佐藤", MAC.bob);
    await a.post("/v1/friends", bob.qr());
    h.dtc.set(MAC.bob, present("iota"));
    const r = await h.json<CheckResponse>(await a.post("/v1/checks"));
    expect(r.me.presence).toBe("absent");
    expect(r.points.awarded).toEqual([]);
    expect(r.points.notice).toContain("端末を登録");
    expect(r.friends).toEqual([{ userId: bob.userId, present: true }]);
  });

  it("フレンドには端末が未登録と伝える。かくれんぼ・ブロックをしても、相手からの見え方は変わらない", async () => {
    const h = createHarness();
    const a = await join(h, "aoi");
    const bob = await h.signUp("佐藤", MAC.bob);
    await a.post("/v1/friends", bob.qr());
    const seen = async () => (await h.json<CheckResponse>(await bob.post("/v1/checks"))).friends[0];
    expect(await seen()).toEqual({ userId: a.me.userId, present: false, noDevice: true });

    const patch = (hidden: boolean) => h.call("/v1/me", { method: "PATCH", token: a.token, body: JSON.stringify({ hidden }) });
    await patch(true);
    expect(await seen()).toEqual({ userId: a.me.userId, present: false, noDevice: true });
    await patch(false);
    await a.post(`/v1/friends/${bob.userId}/block`);
    expect(await seen()).toEqual({ userId: a.me.userId, present: false, noDevice: true });
  });

  it("分析では、登録を終えた人と端末を登録した人を分けて数える", async () => {
    const h = createHarness();
    const a = await join(h, "aoi");
    await a.post("/v1/checks");
    await h.signUp("佐藤", MAC.bob);
    const admin = await h.adminLogin();
    const r = await h.json<InsightsResponse>(await admin("/v1/admin/insights"));
    const step = (key: string) => r.funnel.find((f) => f.key === key)?.count;
    expect([step("login"), step("onboarded"), step("device"), step("pressed")]).toEqual([2, 2, 1, 0]);
  });
});
