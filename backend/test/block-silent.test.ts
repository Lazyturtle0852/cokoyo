import { describe, expect, it } from "vitest";
import type { FriendsResponse, GreetingsResponse, GreetResponse, InviteResponse } from "../../shared/app-types.js";
import { createHarness, MAC, present } from "./helpers.js";

/** alice が bob に送る側。blocked なら、bob が alice をブロックしている */
async function setup(blocked: boolean, friends: boolean) {
  const h = createHarness();
  const alice = await h.signUp("ゆうき", MAC.alice);
  const bob = await h.signUp("佐藤", MAC.bob);
  if (friends) await alice.post("/v1/friends", bob.qr());
  if (blocked) await bob.post(`/v1/friends/${alice.userId}/block`);
  const list = async (p: typeof alice) => h.json<FriendsResponse>(await p.get("/v1/friends"));
  return { h, alice, bob, list };
}

describe("ブロックされているかどうかが、フレンド申請から分からない", () => {
  it("返事・申請中の一覧・招待の画面・送り直し・取り消しが、ブロックされていないときと同じ", async () => {
    const seen = async (blocked: boolean) => {
      const { h, alice, bob, list } = await setup(blocked, false);
      const ids = new Map<string, string>();
      // 毎回変わる値は、同じものが同じ名前になるように置き換えて比べる
      const plain = (v: unknown) => JSON.stringify(v)
        .replace(/fr_[0-9a-zA-Z_-]+/g, (id) => ids.get(id) ?? (ids.set(id, `申請${ids.size + 1}`), ids.get(id)!))
        .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "時刻").replaceAll(bob.userId, "bob");
      const log: string[] = [];
      const add = async () => {
        const res = await alice.post("/v1/friends", { shareKey: bob.shareKey, via: "link" });
        const body = await h.json<{ requestId: string }>(res);
        expect(body.requestId).not.toMatch(/^fr_0+$/);
        log.push(`${res.status} ${plain(body)}`, plain(await list(alice)),
          (await h.json<InviteResponse>(await alice.get(`/v1/invites/${bob.shareKey}`))).relation);
        return body.requestId;
      };
      await add();
      const id = await add();
      log.push(String((await alice.post(`/v1/friend-requests/${id}/decline`)).status), plain(await list(alice)));
      await add();
      return log;
    };
    const blocked = await seen(true);
    expect(blocked).toEqual(await seen(false));
    expect(blocked[2]).toBe("requested");
  });

  it("ブロックした側には出ず、承認もできない。解除すると、ふつうの申請として届く", async () => {
    const { h, alice, bob, list } = await setup(true, false);
    const { requestId } = await h.json<{ requestId: string }>(
      await alice.post("/v1/friends", { shareKey: bob.shareKey, via: "link" }));
    expect((await list(bob)).requests.incoming).toHaveLength(0);
    expect((await bob.post(`/v1/friend-requests/${requestId}/accept`)).status).toBe(409);
    expect((await list(alice)).friends).toHaveLength(0);

    await bob.del(`/v1/friends/${alice.userId}/block`);
    expect((await list(bob)).requests.incoming.map((r) => r.requestId)).toEqual([requestId]);
    expect((await bob.post(`/v1/friend-requests/${requestId}/accept`)).status).toBe(200);
  });
});

describe("ブロックされているかどうかが、YO！から分からない", () => {
  it("送り直したときの返事が同じ。相手には、ブロックを解除しても届かない", async () => {
    const replies = async (blocked: boolean) => {
      const s = await setup(blocked, true);
      s.h.dtc.set(MAC.alice, present("kappa"));
      await s.alice.post("/v1/checks");
      const out: string[] = [];
      for (let i = 0; i < 3; i++) {
        const res = await s.alice.post(`/v1/friends/${s.bob.userId}/greet`);
        out.push(`${res.status} ${(await s.h.json<GreetResponse>(res)).status}`);
      }
      return { ...s, out };
    };
    const blocked = await replies(true);
    expect(blocked.out).toEqual(["202 sent", "202 already", "202 already"]);
    expect((await replies(false)).out).toEqual(blocked.out);

    expect(blocked.h.push.sent).toHaveLength(0);
    await blocked.bob.del(`/v1/friends/${blocked.alice.userId}/block`);
    expect((await blocked.h.json<GreetingsResponse>(await blocked.bob.get("/v1/greetings"))).greetings).toEqual([]);
  });
});
