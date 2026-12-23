import { describe, expect, it } from "vitest";
import type { AddFriendResponse, FriendsResponse } from "../../shared/app-types.js";
import { createHarness, MAC } from "./helpers.js";

/** bob が alice に申請した状態から始める */
async function requested() {
  const h = createHarness();
  const alice = await h.signUp("ゆうき", MAC.alice);
  const bob = await h.signUp("佐藤", MAC.bob);
  await bob.post("/v1/friends", { shareKey: alice.shareKey, via: "link" });
  const list = async (p: typeof alice) => h.json<FriendsResponse>(await p.get("/v1/friends"));
  const requestId = (await list(alice)).requests.incoming[0]!.requestId;
  const requestBack = async () => {
    const res = await alice.post("/v1/friends", { shareKey: bob.shareKey, via: "link" });
    return { http: res.status, status: (await h.json<AddFriendResponse>(res)).status };
  };
  const accept = async () => (await alice.post(`/v1/friend-requests/${requestId}/accept`)).status;
  return { h, alice, bob, list, requestBack, accept };
}

describe("申請した後で、その相手をブロックしたとき", () => {
  it("申請は取り下げられ、相手が承認しても申請し返してもフレンドにならない", async () => {
    const { alice, bob, list, requestBack, accept } = await requested();
    expect((await bob.post(`/v1/friends/${alice.userId}/block`)).status).toBe(200);

    expect((await list(alice)).requests.incoming).toHaveLength(0);
    expect(await accept()).toBe(404);
    expect(await requestBack()).toEqual({ http: 202, status: "requested" });

    await bob.del(`/v1/friends/${alice.userId}/block`);
    for (const p of [alice, bob]) expect((await list(p)).friends).toHaveLength(0);
  });

  it("前からブロックと申請の両方が残っていても、フレンドにならない", async () => {
    const { h, alice, bob, list, requestBack, accept } = await requested();
    // 取り下げの処理を通さずに、ブロックだけを足す
    const id = (key: string) => h.repo.findByShareKey(key)!.id;
    h.repo.addBlock(id(bob.shareKey), id(alice.shareKey));

    expect(await accept()).toBe(404);
    expect(await requestBack()).toEqual({ http: 202, status: "requested" });
    for (const p of [alice, bob]) expect((await list(p)).friends).toHaveLength(0);
  });

  it("相手から届いていた申請は、ブロックしても消さない（相手に気づかせない）", async () => {
    const { alice, bob, list } = await requested();
    await alice.post(`/v1/friends/${bob.userId}/block`);
    expect((await list(bob)).requests.outgoing).toHaveLength(1);
  });

  it("ブロックしていなければ、これまでどおり承認でフレンドになる", async () => {
    const { alice, list, accept } = await requested();
    expect(await accept()).toBe(200);
    expect((await list(alice)).friends).toHaveLength(1);
  });
});
