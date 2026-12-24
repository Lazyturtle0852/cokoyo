import { describe, expect, it } from "vitest";
import type { AdminGroupsResponse, Group, GroupDetailResponse, GroupInviteResponse, GroupsResponse, SuggestionsResponse } from "../../shared/app-types.js";
import { createHarness } from "./helpers.js";

const mac = (n: number) => `aa00000000${String(n).padStart(2, "0")}`;
type H = ReturnType<typeof createHarness>;
type P = Awaited<ReturnType<H["signUp"]>>;

async function setup(n: number) {
  const h = createHarness();
  const people: P[] = [];
  for (let i = 0; i < n; i++) people.push(await h.signUp(`人${i}`, mac(i)));
  const make = async (p: P, name: string) => h.json<Group>(await p.post("/v1/groups", { name }));
  const join = (p: P, g: Group) => p.post(`/v1/group-invites/${g.inviteKey}/join`);
  const detail = async (p: P, g: Group) => h.json<GroupDetailResponse>(await p.get(`/v1/groups/${g.groupId}`));
  const suggested = async (p: P) => (await h.json<SuggestionsResponse>(await p.get("/v1/friends/suggestions"))).suggestions;
  return { h, people, make, join, detail, suggested };
}

describe("グループ", () => {
  it("フレンド0人でも、同じグループの人が知り合いかもに出る。入っただけではフレンドにならない", async () => {
    const { h, people: [a, b, c], make, join, suggested } = await setup(3);
    const g = await make(a!, "　中村研究会\n");
    expect(g).toMatchObject({ name: "中村研究会", memberCount: 1, owner: true });
    expect(await suggested(b!)).toEqual([]);

    const seen = await h.json<GroupInviteResponse>(await b!.get(`/v1/group-invites/${g.inviteKey}`));
    expect(seen).toEqual({ groupId: g.groupId, name: "中村研究会", joined: false });
    expect(await h.json<Group>(await join(b!, g))).toMatchObject({ memberCount: 2, owner: false });

    expect((await suggested(b!)).map((s) => [s.displayName, s.groups])).toEqual([["人0", ["中村研究会"]]]);
    expect(await suggested(c!)).toEqual([]);
    expect((await h.json<{ friends: unknown[] }>(await b!.get("/v1/friends"))).friends).toEqual([]);
    // 申請は、いつもの承認待ちになる
    expect((await b!.post("/v1/friends", { userId: a!.userId, via: "suggestion" })).status).toBe(202);
    expect(await suggested(b!)).toEqual([]);
  });

  it("1人がいくつものグループに入れて、両方のグループ名が出る", async () => {
    const { h, people: [a, b], make, join, suggested } = await setup(2);
    const g1 = await make(a!, "軽音");
    const g2 = await make(b!, "研究会");
    await join(b!, g1);
    await join(a!, g2);
    const mine = await h.json<GroupsResponse>(await a!.get("/v1/groups"));
    expect(mine.groups.map((g) => [g.name, g.owner])).toEqual([["軽音", true], ["研究会", false]]);
    const s = await suggested(a!);
    expect(s).toHaveLength(1);
    expect([...s[0]!.groups].sort()).toEqual(["研究会", "軽音"].sort());
  });

  it("グループの人が先、フレンドのフレンドがあと。両方に当てはまる人は1回だけ", async () => {
    const { people: [me, friend, both, foaf, grp], make, join, suggested } = await setup(5);
    await me!.post("/v1/friends", friend!.qr());
    await friend!.post("/v1/friends", both!.qr());
    await friend!.post("/v1/friends", foaf!.qr());
    const g = await make(me!, "軽音");
    await join(both!, g);
    await join(grp!, g);
    const s = await suggested(me!);
    expect(s.map((x) => x.displayName).slice(0, 2).sort()).toEqual(["人2", "人4"]);
    expect(s.map((x) => x.displayName)[2]).toBe("人3");
    expect(s).toHaveLength(3);
    expect(s.find((x) => x.displayName === "人2")!.mutual.map((m) => m.displayName)).toEqual(["人1"]);
  });

  it("入っていない人には、中身もあるかどうかも分からない", async () => {
    const { people: [a, b], make } = await setup(2);
    const g = await make(a!, "軽音");
    for (const res of [await b!.get(`/v1/groups/${g.groupId}`), await b!.patch(`/v1/groups/${g.groupId}`, { name: "x" }),
      await b!.post(`/v1/groups/${g.groupId}/invite-key`), await b!.del(`/v1/groups/${g.groupId}/members/me`)]) {
      expect(res.status).toBe(404);
    }
    expect((await b!.get("/v1/group-invites/gk_wrong")).status).toBe(404);
  });

  it("ブロックがある相手は、どちらからも一覧・人数・知り合いかもに出ない", async () => {
    const { people: [a, b, c], make, join, detail, suggested } = await setup(3);
    const g = await make(a!, "軽音");
    await join(b!, g);
    await join(c!, g);
    await b!.post(`/v1/friends/${c!.userId}/block`);
    for (const [who, other] of [[b!, c!], [c!, b!]] as const) {
      const d = await detail(who, g);
      expect(d.members.map((m) => m.userId)).not.toContain(other.userId);
      expect(d.group.memberCount).toBe(2);
      expect((await suggested(who)).map((s) => s.userId)).toEqual([a!.userId]);
    }
  });

  it("「知り合いかもに出す」をオフにした人は、知り合いかもには出ず、メンバーの一覧には出る", async () => {
    const { people: [a, b], make, join, detail, suggested } = await setup(2);
    const g = await make(a!, "軽音");
    await join(b!, g);
    await b!.patch("/v1/me", { discoverable: false });
    expect(await suggested(a!)).toEqual([]);
    expect((await detail(a!, g)).members.map((m) => m.relation)).toEqual(["me", "none"]);
  });

  it("まとめ役だけが、名前の変更・リンクの作り直し・メンバーを外すことができる", async () => {
    const { h, people: [a, b, c], make, join, detail } = await setup(3);
    const g = await make(a!, "軽音");
    await join(b!, g);
    expect((await b!.patch(`/v1/groups/${g.groupId}`, { name: "x" })).status).toBe(403);
    expect((await b!.del(`/v1/groups/${g.groupId}/members/${a!.userId}`)).status).toBe(403);
    expect((await h.json<Group>(await a!.patch(`/v1/groups/${g.groupId}`, { name: "軽音楽部" }))).name).toBe("軽音楽部");

    // 外すとリンクも変わるので、同じリンクでは戻れない
    const after = await h.json<Group>(await a!.del(`/v1/groups/${g.groupId}/members/${b!.userId}`));
    expect(after.inviteKey).not.toBe(g.inviteKey);
    expect((await join(b!, g)).status).toBe(404);
    expect((await join(c!, after)).status).toBe(200);
    expect((await detail(a!, g)).members).toHaveLength(2);
  });

  it("まとめ役が抜ける・退会すると、いちばん早く入った人に替わる。だれもいなくなったら消える", async () => {
    const { h, people: [a, b, c], make, join } = await setup(3);
    const g = await make(a!, "軽音");
    await join(b!, g);
    await join(c!, g);
    expect((await a!.del("/v1/me")).status).toBe(204);
    expect((await h.json<GroupsResponse>(await b!.get("/v1/groups"))).groups[0]).toMatchObject({ owner: true, memberCount: 2 });
    expect((await h.json<GroupsResponse>(await c!.get("/v1/groups"))).groups[0]!.owner).toBe(false);
    await b!.del(`/v1/groups/${g.groupId}/members/me`);
    expect((await c!.get(`/v1/group-invites/${g.inviteKey}`)).status).toBe(200);
    await c!.del("/v1/me");
    expect(h.repo.database().prepare("SELECT COUNT(*) AS n FROM user_groups").get()).toEqual({ n: 0 });
  });

  it("まとめ役をブロックした人も、まとめ役には見えて外せる。まとめ役がブロックした人も出る", async () => {
    const { people: [a, b, c], make, join, detail } = await setup(3);
    const g = await make(a!, "軽音");
    await join(b!, g);
    await join(c!, g);
    await b!.post(`/v1/friends/${a!.userId}/block`);
    await a!.post(`/v1/friends/${c!.userId}/block`);
    const d = await detail(a!, g);
    expect(d.group.memberCount).toBe(3);
    expect(d.members.map((m) => m.relation)).toEqual(["me", "none", "blocked"]);
    expect((await detail(b!, g)).members.map((m) => m.userId)).not.toContain(a!.userId);
    expect((await a!.del(`/v1/groups/${g.groupId}/members/${b!.userId}`)).status).toBe(200);
    expect((await b!.get(`/v1/groups/${g.groupId}`)).status).toBe(404);
  });

  it("作った人が抜けて入り直しても、まとめ役には戻らない", async () => {
    const { h, people: [a, b], make, join } = await setup(2);
    const g = await make(a!, "軽音");
    await join(b!, g);
    await a!.del(`/v1/groups/${g.groupId}/members/me`);
    expect((await h.json<Group>(await join(a!, g))).owner).toBe(false);
    expect((await h.json<GroupsResponse>(await b!.get("/v1/groups"))).groups[0]!.owner).toBe(true);
  });

  it("作って抜けるのを繰り返しても、1日5個まで", async () => {
    const { h, people: [a] } = await setup(1);
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) {
      const res = await a!.post("/v1/groups", { name: `g${i}` });
      codes.push(res.status);
      if (res.status === 201) await a!.del(`/v1/groups/${(await h.json<Group>(res)).groupId}/members/me`);
    }
    expect(codes).toEqual([201, 201, 201, 201, 201, 429]);
  });

  it("運営者だけが、全部のグループを見て消せる。フレンドは残る", async () => {
    const { h, people: [a, b], make, join } = await setup(2);
    const g = await make(a!, "軽音");
    await join(b!, g);
    await a!.post("/v1/friends", b!.qr());
    expect((await a!.get("/v1/admin/groups")).status).toBe(401);
    expect((await a!.del(`/v1/admin/groups/${g.groupId}`)).status).toBe(401);
    const login = await h.call("/v1/admin/login", { method: "POST", body: JSON.stringify({ password: "test-admin-password" }) });
    const cookie = (login.headers.get("set-cookie") ?? "").split(";", 1)[0]!;
    const list = await h.json<AdminGroupsResponse>(await h.call("/v1/admin/groups", { headers: { cookie } }));
    expect(list.groups).toMatchObject([{ groupId: g.groupId, name: "軽音", members: 2 }]);
    expect((await h.call(`/v1/admin/groups/${g.groupId}`, { method: "DELETE", headers: { cookie } })).status).toBe(204);
    expect((await h.json<GroupsResponse>(await a!.get("/v1/groups"))).groups).toEqual([]);
    expect((await h.json<{ friends: unknown[] }>(await a!.get("/v1/friends"))).friends).toHaveLength(1);
  });

  it("名前は1〜30文字。見えない字は除く。作れるのは1日5個まで", async () => {
    const { h, people: [a], make } = await setup(1);
    for (const name of ["", "  ", "\u3164", "！！", "www.example.com", "https://x.jp", "登録はx.com", "\u200b\u202e", "あ".repeat(31), 3]) expect((await a!.post("/v1/groups", { name })).status).toBe(400);
    expect((await make(a!, "軽\u202e音")).name).toBe("軽 音");
    for (let i = 0; i < 4; i++) expect((await a!.post("/v1/groups", { name: `g${i}` })).status).toBe(201);
    expect((await a!.post("/v1/groups", { name: "6つめ" })).status).toBe(429);
    expect((await h.call("/v1/groups")).status).toBe(401);
  });
});
