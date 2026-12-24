// グループ（サークル・研究会など）
//
// 団体の一覧は持たない。だれかが作って招待リンクを配り、リンクから入った人どうしを「知り合いかも」に出す。
// 1人がいくつでも（MAX_JOINED まで）入れる。
//
// 入っただけではフレンドにならず、キャンパスにいるかも見えない。見えるのは名前・アイコン・スライムの色だけ。
// ブロックしている・されている相手は、メンバーの一覧にも人数にも出さない（どちらからも）。
// ただし、まとめ役には全員を出す（まとめ役をブロックして居座る人を、外せるように）。

import type { DatabaseSync } from "node:sqlite";
import { newGroupId, newGroupKey } from "./lib/ids.js";

export const GROUP = {
  NAME_MAX: 30,
  /** 1人が入れるグループの数 */
  MAX_JOINED: 20,
  /** 1つのグループに入れる人数 */
  MAX_MEMBERS: 300,
  /** 1人が24時間に作れるグループの数 */
  CREATE_PER_DAY: 5,
} as const;

export interface GroupRow { id: number; group_id: string; name: string; invite_key: string; created_by: number | null; created_at: string }

export function createGroups(db: DatabaseSync) {
  const one = (sql: string, ...args: Array<string | number>) => db.prepare(sql).get(...args) as Record<string, unknown> | undefined;
  const all = (sql: string, ...args: Array<string | number>) => db.prepare(sql).all(...args) as Array<Record<string, unknown>>;
  const run = (sql: string, ...args: Array<string | number>) => void db.prepare(sql).run(...args);
  const row = (r: Record<string, unknown> | undefined) => (r ? ({ ...r } as unknown as GroupRow) : undefined);

  /** ?1 と col の人のあいだに、どちら向きのブロックも無い */
  const noBlock = (me: string, col: string) => `NOT EXISTS (SELECT 1 FROM blocks b
    WHERE (b.blocker_id = ${me} AND b.blocked_id = ${col}) OR (b.blocker_id = ${col} AND b.blocked_id = ${me}))`;

  const groups = {
    byGroupId: (groupId: string) => row(one("SELECT * FROM user_groups WHERE group_id = ?", groupId)),
    byKey: (key: string) => row(one("SELECT * FROM user_groups WHERE invite_key = ?", key)),
    isMember: (g: GroupRow, userId: number) => Boolean(one("SELECT 1 FROM user_group_members WHERE group_ref = ? AND user_id = ?", g.id, userId)),

    /** まとめ役。作った人。作った人が抜けた・退会したら、いちばん早く入った人 */
    ownerOf: (g: GroupRow): number => Number(one(`SELECT user_id FROM user_group_members WHERE group_ref = ?1
      ORDER BY user_id = COALESCE((SELECT created_by FROM user_groups WHERE id = ?1), 0) DESC, joined_at, rowid LIMIT 1`, g.id)?.user_id ?? 0),

    /** その人から見えるメンバーの人数 */
    countFor: (g: GroupRow, viewer: number): number => groups.memberIds(g, viewer).length,
    realCount: (g: GroupRow) => Number(one("SELECT COUNT(*) AS n FROM user_group_members WHERE group_ref = ?", g.id)!.n),

    listOf: (userId: number) => all(`SELECT g.* FROM user_groups g JOIN user_group_members m ON m.group_ref = g.id
      WHERE m.user_id = ? ORDER BY m.joined_at, m.rowid`, userId).map((r) => row(r)!),

    /** その人から見えるメンバー（users.id）。入った順 */
    memberIds: (g: GroupRow, viewer: number): number[] => all(`SELECT m.user_id FROM user_group_members m
      WHERE m.group_ref = ?2 AND (?3 = 1 OR ${noBlock("?1", "m.user_id")}) ORDER BY m.joined_at, m.rowid`, viewer, g.id, groups.ownerOf(g) === viewer ? 1 : 0).map((r) => Number(r.user_id)),

    create(name: string, by: number): GroupRow {
      const id = newGroupId();
      const now = new Date().toISOString();
      db.exec("BEGIN IMMEDIATE");
      try {
        run("INSERT INTO user_groups (group_id, name, invite_key, created_by, created_at) VALUES (?, ?, ?, ?, ?)", id, name, newGroupKey(), by, now);
        run("INSERT INTO user_group_members (group_ref, user_id, joined_at) SELECT id, ?, ? FROM user_groups WHERE group_id = ?", by, now, id);
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      return groups.byGroupId(id)!;
    },
    join: (g: GroupRow, userId: number) =>
      run("INSERT OR IGNORE INTO user_group_members (group_ref, user_id, joined_at) VALUES (?, ?, ?)", g.id, userId, new Date().toISOString()),
    rename: (g: GroupRow, name: string) => run("UPDATE user_groups SET name = ? WHERE id = ?", name, g.id),
    /** 招待リンクを作り直す。前のリンクはその場で使えなくなる */
    newKey: (g: GroupRow) => run("UPDATE user_groups SET invite_key = ? WHERE id = ?", newGroupKey(), g.id),
    /** 抜ける・外す。だれもいなくなったグループは消す */
    remove(g: GroupRow, userId: number): void {
      run("DELETE FROM user_group_members WHERE group_ref = ? AND user_id = ?", g.id, userId);
      // 作った人が抜けたら、入り直しても、まとめ役には戻らない
      run("UPDATE user_groups SET created_by = NULL WHERE id = ? AND created_by = ?", g.id, userId);
      groups.dropEmpty();
    },
    /** 運営者がグループごと消す（偽の団体名など） */
    destroy: (g: GroupRow) => run("DELETE FROM user_groups WHERE id = ?", g.id),
    /** 運営者向けの一覧。新しい順 */
    listAll: () => all(`SELECT g.group_id, g.name, g.created_at, COUNT(m.user_id) AS members FROM user_groups g
      LEFT JOIN user_group_members m ON m.group_ref = g.id GROUP BY g.id ORDER BY g.id DESC`).map((r) => ({
      groupId: String(r.group_id), name: String(r.name), createdAt: String(r.created_at), members: Number(r.members) })),
    dropEmpty: () => run("DELETE FROM user_groups WHERE id NOT IN (SELECT group_ref FROM user_group_members)"),

    /**
     * 「知り合いかも」に出す、同じグループの人。同じグループが多い人・入ったばかりの人が先。
     * すでにフレンド・申請中・ブロック関係・「知り合いかもに出す」をオフにした人は外す。
     */
    suggestions: (me: number, limit: number) => all(`SELECT o.user_id AS other_id, json_group_array(g.name) AS names
      FROM user_group_members mine
      JOIN user_group_members o ON o.group_ref = mine.group_ref AND o.user_id <> ?1
      JOIN user_groups g ON g.id = mine.group_ref
      JOIN users u ON u.id = o.user_id
      WHERE mine.user_id = ?1 AND u.discoverable = 1 AND u.onboarding_completed_at IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM friendships f
          WHERE (f.user_low = ?1 AND f.user_high = o.user_id) OR (f.user_low = o.user_id AND f.user_high = ?1))
        AND ${noBlock("?1", "o.user_id")}
      GROUP BY o.user_id ORDER BY COUNT(*) DESC, MAX(o.joined_at) DESC, o.user_id DESC LIMIT ?2`, me, limit)
      .map((r) => ({ otherId: Number(r.other_id), names: JSON.parse(String(r.names)) as string[] })),
  };
  return groups;
}
