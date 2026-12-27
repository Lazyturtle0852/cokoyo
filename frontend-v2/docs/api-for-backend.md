# COKOYO API 契約

アプリは同一オリジンの `/api/v1/*` に JSON でアクセスする。型の正本は `shared/app-types.ts` と `frontend-v2/src/api/types.ts`。認証済み API は HttpOnly セッション Cookie を使い、変更要求は `Origin` が `APP_ORIGIN` と一致する必要がある。エラーは `{ "error": { "code": "...", "message": "..." } }`。

## 認証と初回登録

| メソッド・パス | 内容 |
|---|---|
| `GET /auth/google` | Google OIDC にリダイレクト。任意の `?add=<shareKey>` を callback 後まで保存 |
| `GET /auth/google/callback` | code/state/nonce/PKCE を検証し、`keio.jp` の ID に限ってセッション発行 |
| `GET /auth/session` | `{email, displayName, status: "onboarding"\|"ready"}`。未ログインは 401。初回登録前の `displayName` は Google 名（取得できなければ空文字） |
| `POST /auth/logout` | 現在のセッションを失効。204 |
| `POST /auth/logout-all` | 当該アカウントの全セッションを失効。204 |
| `POST /onboarding` | `{displayName, mac, label}`。初回のみ。最初の MAC を必須として `Me` を 201 で返す |

`google_sub` がアカウントの永続キー。メールだけでは所有を判断しない。OAuth トークンは保存しない。`keio.jp` 以外、未検証メール、ホストドメイン不一致は拒否する。

## 自分と MAC

| メソッド・パス | 内容 |
|---|---|
| `GET /me` | `{userId, displayName, email, shareKey, hidden, macs}` |
| `PATCH /me` | `{displayName?, hidden?, discoverable?, color?}`。`color` は `SLIME_COLORS` の鍵、`null` で未選択に戻す。更新した `Me` を返す |
| `PUT /me/avatar` | `{image}`。縮小済み JPEG・PNG・WebP の data URL を登録し、更新した `Me` を返す |
| `DELETE /me/avatar` | 画像を削除し、更新した `Me` を返す |
| `GET /me/macs` | `{macs, limit: 5}` |
| `POST /me/macs` | `{mac, label}`。201 と登録端末 |
| `PATCH /me/macs/:id` | `{mac?, label?}`。MAC を省略すると名前だけ変更 |
| `DELETE /me/macs/:id` | 204。最後の 1 台は削除不可 |
| `GET /push/key` | `{publicKey}`。プッシュ通知の購読に使う VAPID 公開鍵（base64url）。`null` なら通知は使えない |
| `POST /push/subscriptions` | `PushSubscription.toJSON()` の `{endpoint, keys: {p256dh, auth}}`。204。宛先は既知の通知サーバー（FCM・Apple・Mozilla・Windows）の https だけ受け付け、1 人 10 端末まで |
| `DELETE /push/subscriptions` | `{endpoint}`。204。`POST /auth/logout-all` でもその人の宛先をすべて消す |

MAC は 12 桁の 16 進数または `:` / `-` 区切り。アカウント間で一意。返すのは `id`、`label`、`macMasked`、`registeredAt` で原文は返さない。上限は 5 台。MAC の所有は本人申告。
`Me` とフレンドなどの `UserRef` には、登録済みの場合 `avatar` が付き、色を選んだ人には `color` が付く。Google の写真を取得できたときは初期値にする。利用者が画像を変更・削除した後は、再ログインしても Google の写真で上書きしない。画像の data URL は 120KB 以下。公開 DB 表には画像の原文を出さず、大きさだけを表示する。

## 在校・交友

| メソッド・パス | 内容 |
|---|---|
| `POST /checks` | 登録 MAC を確認し、在校・天気・フレンド・今回のポイント・リアクションを返す |
| `GET /presence` | `POST /checks` と同じ形で、今の様子だけを返す。ポイント・リアクション・利用回数は動かさない。その日に在校確認した人がアプリを開いたときに使う |
| `GET /points` | 今日と累計のポイント |
| `GET /friends` | フレンド、申請、ブロックの一覧 |
| `GET /me/friend-qr` | 自分の QR に入れる短時間だけ有効な合言葉。`{token, expiresInMs}`。QR を見せている間、アプリが取り直す |
| `POST /friends` | `{shareKey, via: "qr"\|"link", qrToken?}`。QR は `qrToken` が有効なら即時成立（201）、無い・切れているときは申請（202）。リンクは申請。`{userId, via: "suggestion"}` は「知り合いかも」からの申請。MAC 検索は不可 |
| `GET /invites/:shareKey` | 招待リンク・QR の相手を調べる（申請はしない）。`{user: UserRef, relation: "none"\|"friends"\|"requested"\|"incoming"}`。自分は 400、見つからない 404、こちらがブロック中は 409。相手にブロックされていても分からないよう普通に返す |
| `GET /friends/suggestions` | 「知り合いかも」。`{suggestions: [{userId, displayName, avatar?, mutual: UserRef[], groups: string[]}]}` |
| `GET /groups`・`POST /groups` | 入っているグループの一覧・`{name}` で作る（201）。1日5個まで |
| `GET /groups/:groupId` | `{group, members: [{...UserRef, relation}]}`。入っていなければ 404 |
| `PATCH /groups/:groupId`・`POST /groups/:groupId/invite-key`・`DELETE /groups/:groupId/members/:userId` | 名前の変更・リンクの作り直し・メンバーを外す。まとめ役だけ（ほかは 403） |
| `DELETE /groups/:groupId/members/me` | 抜ける。204 |
| `GET /group-invites/:key`・`POST /group-invites/:key/join` | 招待リンクの中身（名前だけ）・入る |
| `POST /friend-requests/:requestId/accept` / `decline` | 申請の承認・拒否 |
| `POST` / `DELETE /friends/:userId/best` | ベストフレンド申請・解除 |
| `POST` / `DELETE /friends/:userId/block` | ブロック・解除。ブロックすると、自分からその相手に出していた申請は取り下げる |
| `POST /friends/:userId/reactions` | `{count, sendId?}`。スライムへのリアクション。同じ `sendId` の送り直しは足さない |
| `POST /friends/:userId/greet` | YO！（わたしもキャンパスにいるよ）。202 と `{userId, status: "sent"\|"already"}`。今日来校の記録が無ければ 409。同じ相手へは 30 分に 1 回だけ保存・通知（それ以内は `already`）。かくれんぼ中でも送れる。ブロックされていれば黙って捨てる |
| `GET /greetings` | 届いている YO！ `{greetings: [{userId, at}]}`（新しい順、3 時間以内、フレンドのみ） |
| `DELETE /greetings` | 見たので消す。204 |
| `GET /debug/db` | `/explain/` 用の公開全行表示。秘密列は除外またはマスク |

`checks.me.presence` は `present` / `absent` / `unknown`。1 台でも在校なら `present`。建物が食い違う、または別の MAC が判定不能なら建物は返さない。在校が確定しない `unknown` では本人にポイントを付けない。フレンドの不明、かくれんぼ、ブロックは理由を示さず `present:false`。建物は相互ベストフレンドにだけ返す。

## ご意見・問い合わせ

アプリからは使っていません（Google フォームに移しました）。以前の分を読むために残しています。

| メソッド・パス | 内容 |
|---|---|
| `POST /feedback` | `{message}`（2〜1000文字）。201 と `{remaining}`（その日あと何件送れるか） |

1日5件まで（超えると `429 too_many`）。`feedback` テーブルに貯めるだけで、自動では誰にも届きません。
本文が誰にでも読めてしまうため、公開の `GET /debug/db` には出しません。読み方は `backend/README.md`。

## 知り合いかも

`GET /v1/friends/suggestions` は、フレンドのフレンドを最大30人返します。並びは、ベストフレンド（相互）のフレンド、共通のフレンドが多い順、新しく登録した順で、どの理由で先に出したかは返しません。すでにフレンド・申請中（どちらの向きも）・ブロックしている／されている相手、登録の途中の人、`discoverable` を切った人は出しません。

`mutual` は共通のフレンドの一覧（`UserRef`）です。どちらもこちらのフレンドなので名前を返します（申請するかどうかを決める手がかりがこれしかないため）。

申請は `POST /v1/friends` に `{userId, via: "suggestion"}`。共有キーは渡さないので、常に相手の承認待ち（202）になります。`Me.discoverable` は「知り合いかもに自分を出すか」で、`PATCH /me` で切り替えます。

