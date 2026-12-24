/**
 * 契約の一致を型で確かめる。
 *
 * shared/app-types.ts（バックエンドが実装する形）と
 * frontend-v2/src/api/types.ts（画面が期待する形）が
 * 食い違ったら、ここが型エラーになる。
 *
 * 実行はしない。npm run typecheck が通ることがテスト。
 */
import type * as App from "../../shared/app-types.js";
import type * as Fe from "../../frontend-v2/src/api/types.js";

type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
const assert = <T extends true>(_: T) => undefined;

assert<Exact<App.BestState, Fe.BestState>>(true);
assert<Exact<App.UserRef, Fe.UserRef>>(true);
assert<Exact<App.Me, Fe.Me>>(true);
assert<Exact<App.MacAddressView, Fe.MacAddressView>>(true);
assert<Exact<App.Friend, Fe.Friend>>(true);
assert<Exact<App.FriendRequest, Fe.FriendRequest>>(true);
assert<Exact<App.BlockedUser, Fe.BlockedUser>>(true);
assert<Exact<App.FriendsResponse, Fe.FriendsResponse>>(true);
assert<Exact<App.PointKind, Fe.PointKind>>(true);
assert<Exact<App.PointItem, Fe.PointItem>>(true);
assert<Exact<App.PointsResponse, Fe.PointsResponse>>(true);
assert<Exact<App.BuildingKey, Fe.BuildingKey>>(true);
assert<Exact<App.FriendPresence, Fe.FriendPresence>>(true);
assert<Exact<App.CheckResponse, Fe.CheckResponse>>(true);
assert<Exact<App.AddFriendResponse, Fe.AddFriendResponse>>(true);
assert<Exact<App.FriendQrResponse, Fe.FriendQrResponse>>(true);
assert<Exact<App.InviteResponse, Fe.InviteResponse>>(true);
assert<Exact<App.BestResponse, Fe.BestResponse>>(true);
assert<Exact<App.BlockResponse, Fe.BlockResponse>>(true);
assert<Exact<App.ApiErrorBody, Fe.ApiErrorBody>>(true);
assert<Exact<App.DbTable, Fe.DbTable>>(true);
assert<Exact<App.DebugDbResponse, Fe.DebugDbResponse>>(true);
assert<Exact<App.AdminSessionResponse, Fe.AdminSessionResponse>>(true);
assert<Exact<App.AdminStatsResponse, Fe.AdminStatsResponse>>(true);
assert<Exact<App.ClientNetworkError, Fe.ClientNetworkError>>(true);
assert<Exact<App.ClientErrorsRequest, Fe.ClientErrorsRequest>>(true);
assert<Exact<App.OpsEvent, Fe.OpsEvent>>(true);
assert<Exact<App.AdminLogsResponse, Fe.AdminLogsResponse>>(true);
assert<Exact<App.Reaction, Fe.Reaction>>(true);
assert<Exact<App.ReactionResponse, Fe.ReactionResponse>>(true);
assert<Exact<App.FeedbackResponse, Fe.FeedbackResponse>>(true);
assert<Exact<App.Suggestion, Fe.Suggestion>>(true);
assert<Exact<App.Group, Fe.Group>>(true);
assert<Exact<App.GroupsResponse, Fe.GroupsResponse>>(true);
assert<Exact<App.GroupMember, Fe.GroupMember>>(true);
assert<Exact<App.GroupDetailResponse, Fe.GroupDetailResponse>>(true);
assert<Exact<App.AdminGroupsResponse, Fe.AdminGroupsResponse>>(true);
assert<Exact<App.GroupInviteResponse, Fe.GroupInviteResponse>>(true);
assert<Exact<App.SuggestionsResponse, Fe.SuggestionsResponse>>(true);
assert<Exact<App.SlimeColor, Fe.SlimeColor>>(true);
assert<Exact<typeof App.SLIME_COLORS, typeof Fe.SLIME_COLORS>>(true);
assert<Exact<App.PushKeyResponse, Fe.PushKeyResponse>>(true);
assert<Exact<App.PushSubscriptionBody, Fe.PushSubscriptionBody>>(true);
assert<Exact<App.GreetResponse, Fe.GreetResponse>>(true);
assert<Exact<App.Greeting, Fe.Greeting>>(true);
assert<Exact<App.GreetingsResponse, Fe.GreetingsResponse>>(true);
assert<Exact<App.InsightsResponse, Fe.InsightsResponse>>(true);
