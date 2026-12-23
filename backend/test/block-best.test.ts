import { describe, expect, it } from "vitest";
import type { FriendsResponse } from "../../shared/app-types.js";
import { createHarness, MAC } from "./helpers.js";

async function friends(blocked: boolean) {
  const h = createHarness();
  const alice = await h.signUp("ゆうき", MAC.alice);
  const bob = await h.signUp("佐藤", MAC.bob);
  await alice.post("/v1/friends", bob.qr());
  if (blocked) await alice.post(`/v1/friends/${bob.userId}/block`);
  const best = async (p: typeof alice) =>
    (await h.json<FriendsResponse>(await p.get("/v1/friends"))).friends[0]?.best;
  return { h, alice, bob, best };
}

describe("自分をブロックしている相手への、ベストフレンドの申請", () => {
  it("返事も、そのあとの一覧も、取り消しも、ブロックされていないときと同じ", async () => {
    const seen = async (blocked: boolean) => {
      const { h, alice, bob, best } = await friends(blocked);
      const path = `/v1/friends/${alice.userId}/best`;
      const log: unknown[] = [];
      for (const send of [() => bob.post(path), () => bob.post(path), () => bob.del(path)]) {
        const res = await send();
        const { best: state } = await h.json<{ best: string }>(res);
        log.push([res.status, state, await best(bob)]);
      }
      return log;
    };
    const blocked = await seen(true);
    expect(blocked).toEqual(await seen(false));
    expect(blocked).toEqual([[200, "outgoing", "outgoing"], [200, "outgoing", "outgoing"], [200, "none", "none"]]);
  });

  it("ブロックした側には出ず、成立もしない。解除すると、ふつうの申請として届く", async () => {
    const { h, alice, bob, best } = await friends(true);
    await bob.post(`/v1/friends/${alice.userId}/best`);

    const mine = await h.json<FriendsResponse>(await alice.get("/v1/friends"));
    expect(mine.friends).toHaveLength(0);
    expect(mine.blocked).toHaveLength(1);
    // ブロックしている側からは、これまでどおり断る
    expect((await alice.post(`/v1/friends/${bob.userId}/best`)).status).toBe(409);
    expect(await best(bob)).toBe("outgoing");

    await alice.del(`/v1/friends/${bob.userId}/block`);
    expect(await best(alice)).toBe("incoming");
  });
});
