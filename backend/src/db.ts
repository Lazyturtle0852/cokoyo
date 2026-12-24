import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import type { DatabaseSync } from "node:sqlite";

const nodeRequire = createRequire(import.meta.url);
const { DatabaseSync: Sqlite } = nodeRequire("node:sqlite") as {
  DatabaseSync: new (path: string) => DatabaseSync;
};

export type Db = DatabaseSync;

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL UNIQUE,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT,
  avatar TEXT,
  avatar_source TEXT NOT NULL DEFAULT 'unset' CHECK (avatar_source IN ('unset', 'google', 'custom', 'disabled')),
  share_key TEXT UNIQUE,
  hidden INTEGER NOT NULL DEFAULT 0,
  discoverable INTEGER NOT NULL DEFAULT 1,   -- 「知り合いかも」に自分を出してよいか
  onboarding_completed_at TEXT,
  created_at TEXT NOT NULL,
  slime_color TEXT                           -- 本人が選んだスライムの色（SLIME_COLORS の鍵）。NULL は未選択
);
CREATE TABLE mac_addresses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mac TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  registered_at TEXT NOT NULL
);
CREATE INDEX idx_macs_user ON mac_addresses(user_id);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE TABLE auth_flows (
  state_hash TEXT PRIMARY KEY,
  code_verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  return_to TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE friendships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_low INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_high INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'friends')),
  requested_by INTEGER,
  request_id TEXT UNIQUE,
  best_low INTEGER NOT NULL DEFAULT 0,
  best_high INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  friends_since TEXT,
  UNIQUE(user_low, user_high),
  CHECK (user_low < user_high)
);
CREATE TABLE blocks (
  blocker_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id)
);
CREATE TABLE point_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  kind TEXT NOT NULL,
  label TEXT NOT NULL,
  pts INTEGER NOT NULL,
  other_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  days INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_points_user_date ON point_events(user_id, date);
CREATE UNIQUE INDEX idx_points_daily_base ON point_events(user_id, date, kind)
  WHERE kind IN ('base', 'streak', 'rain');
CREATE UNIQUE INDEX idx_points_daily_match ON point_events(user_id, date, other_user_id)
  WHERE kind IN ('match', 'reunion', 'first');
CREATE TABLE visits (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  PRIMARY KEY (user_id, date)
);
CREATE TABLE reactions (
  from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  count INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (from_id, to_id)
);
CREATE TABLE matches (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  other_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_date TEXT NOT NULL,
  PRIMARY KEY (user_id, other_user_id)
);
CREATE TABLE feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL,              -- JST の YYYY-MM-DD。1日の上限に使う
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_feedback_user_date ON feedback(user_id, date);
CREATE TABLE access_daily (
  date TEXT NOT NULL,              -- JST の YYYY-MM-DD
  user_id INTEGER NOT NULL,        -- users.id。ログインしていない呼び出しは 0
  hits INTEGER NOT NULL,
  PRIMARY KEY (date, user_id)
);
CREATE TABLE access_routes (
  date TEXT NOT NULL,
  method TEXT NOT NULL,
  route TEXT NOT NULL,             -- Hono のルート（/api/v1/friends/:userId/best など。値は入れない）
  hits INTEGER NOT NULL,
  PRIMARY KEY (date, method, route)
);
CREATE TABLE ops_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at TEXT NOT NULL,                -- 起きた時刻。ブラウザから届いたものは端末の時計
  reported_at TEXT NOT NULL,       -- バックエンドが記録した時刻
  source TEXT NOT NULL CHECK (source IN ('server', 'client')),
  kind TEXT NOT NULL CHECK (kind IN ('start', 'error', 'slow', 'network')),
  method TEXT,
  route TEXT,                      -- ルートの形だけ（値は伏せる）
  status INTEGER,
  ms INTEGER,
  online INTEGER,
  visible INTEGER,
  since_load_ms INTEGER,
  message TEXT
);
CREATE INDEX idx_ops_events_at ON ops_events(at);
CREATE TABLE push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,     -- ブラウザの通知の宛先（Apple・Google などの通知サーバーのURL）
  p256dh TEXT NOT NULL,              -- 通知の中身を暗号化する鍵（ブラウザが作る）
  auth TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_push_user ON push_subscriptions(user_id);
CREATE TABLE app_secrets (
  name TEXT PRIMARY KEY,             -- vapid_public / vapid_private（通知を送るための鍵。初回に作る）
  value TEXT NOT NULL
);
CREATE TABLE greetings (
  from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,          -- 「YO！」を押した時刻。30分以内の送り直しの判定にも使う
  seen_at TEXT,                      -- 受け手が見た時刻。見たものは出さない（行は残して送り直しの判定に使う）
  PRIMARY KEY (from_id, to_id)
);
CREATE TABLE user_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id TEXT NOT NULL UNIQUE,     -- 画面とのやりとりに使う番号
  name TEXT NOT NULL,
  invite_key TEXT NOT NULL UNIQUE,   -- 招待リンクに載せる鍵。作り直せる
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE user_group_members (
  group_ref INTEGER NOT NULL REFERENCES user_groups(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (group_ref, user_id)
);
CREATE INDEX idx_group_members_user ON user_group_members(user_id);
PRAGMA user_version = 8;
`;

/**
 * 古いスキーマを、今の形まで上げる。
 * 鍵は「上げる前のバージョン」。入れたら user_version も上げること。
 */
const MIGRATIONS: Record<number, string> = {
  2: `
    CREATE TABLE feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX idx_feedback_user_date ON feedback(user_id, date);
    PRAGMA user_version = 3;
  `,
  3: `
    ALTER TABLE users ADD COLUMN discoverable INTEGER NOT NULL DEFAULT 1;
    PRAGMA user_version = 4;
  `,
  4: `
    CREATE TABLE access_daily (
      date TEXT NOT NULL,              -- JST の YYYY-MM-DD
      user_id INTEGER NOT NULL,        -- users.id。ログインしていない呼び出しは 0
      hits INTEGER NOT NULL,
      PRIMARY KEY (date, user_id)
    );
    CREATE TABLE access_routes (
      date TEXT NOT NULL,
      method TEXT NOT NULL,
      route TEXT NOT NULL,             -- Hono のルート（/api/v1/friends/:userId/best など。値は入れない）
      hits INTEGER NOT NULL,
      PRIMARY KEY (date, method, route)
    );
    PRAGMA user_version = 5;
  `,
  5: `
    CREATE TABLE ops_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL,                -- 起きた時刻。ブラウザから届いたものは端末の時計
      reported_at TEXT NOT NULL,       -- バックエンドが記録した時刻
      source TEXT NOT NULL CHECK (source IN ('server', 'client')),
      kind TEXT NOT NULL CHECK (kind IN ('start', 'error', 'slow', 'network')),
      method TEXT,
      route TEXT,                      -- ルートの形だけ（値は伏せる）
      status INTEGER,
      ms INTEGER,
      online INTEGER,
      visible INTEGER,
      since_load_ms INTEGER,
      message TEXT
    );
    CREATE INDEX idx_ops_events_at ON ops_events(at);
    PRAGMA user_version = 6;
  `,
  6: `
    ALTER TABLE users ADD COLUMN slime_color TEXT;
    CREATE TABLE push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,     -- ブラウザの通知の宛先（Apple・Google などの通知サーバーのURL）
      p256dh TEXT NOT NULL,              -- 通知の中身を暗号化する鍵（ブラウザが作る）
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX idx_push_user ON push_subscriptions(user_id);
    CREATE TABLE app_secrets (
      name TEXT PRIMARY KEY,             -- vapid_public / vapid_private（通知を送るための鍵。初回に作る）
      value TEXT NOT NULL
    );
    CREATE TABLE greetings (
      from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,          -- 「YO！」を押した時刻。30分以内の送り直しの判定にも使う
      seen_at TEXT,                      -- 受け手が見た時刻。見たものは出さない（行は残して送り直しの判定に使う）
      PRIMARY KEY (from_id, to_id)
    );
    PRAGMA user_version = 7;
  `,
  7: `
    CREATE TABLE user_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id TEXT NOT NULL UNIQUE,     -- 画面とのやりとりに使う番号
      name TEXT NOT NULL,
      invite_key TEXT NOT NULL UNIQUE,   -- 招待リンクに載せる鍵。作り直せる
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE user_group_members (
      group_ref INTEGER NOT NULL REFERENCES user_groups(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL,
      PRIMARY KEY (group_ref, user_id)
    );
    CREATE INDEX idx_group_members_user ON user_group_members(user_id);
    PRAGMA user_version = 8;
  `,
};

const LATEST = 8;

export function openDb(path: string): Db {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Sqlite(path);
  db.exec("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;");
  let version = Number((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version);
  if (version === LATEST) return db;

  // 動いているDBは、足りないぶんだけ足して上げる
  for (let step = MIGRATIONS[version]; version < LATEST && step; step = MIGRATIONS[version]) {
    // 途中で失敗したら、上げる前の形に戻す
    db.exec("BEGIN IMMEDIATE");
    try { db.exec(step); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; }
    version = Number((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version);
  }
  if (version === LATEST) return db;

  if (version !== 0 || db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='users'").get()) {
    db.close();
    throw new Error(`Unsupported database schema (v${version}); use a fresh v${LATEST} volume`);
  }
  db.exec(SCHEMA);
  return db;
}
