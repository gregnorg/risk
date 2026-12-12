import { pool } from "./db.ts";
import { withTransaction } from "./transaction.ts";

export type ChatMessage = { id: number; name: string; mine: boolean; body: string; sent: Date };

export async function hasUnread(game: string, user: string) {
  const { rows } = await pool.query<{ unread: boolean }>(
    `SELECT EXISTS (SELECT FROM conquest_message m WHERE m.game_id = p.game_id
       AND m.user_id <> p.user_id AND m.id > p.chat_read_id) AS unread
     FROM conquest_player p WHERE game_id = $1 AND user_id = $2`, [game, user]);
  return rows[0]?.unread ?? false;
}

export async function chatPage(game: string, user: string, before: number | null) {
  const { rows } = await pool.query<ChatMessage>(
    `SELECT m.id, u.username AS name, m.user_id = $2 AS mine, m.body, m.sent_at AS sent
     FROM conquest_message m JOIN "user" u ON u.id = m.user_id
     JOIN conquest_player p ON p.game_id = m.game_id AND p.user_id = $2
     WHERE m.game_id = $1 AND ($3::integer IS NULL OR m.id < $3)
     ORDER BY m.id DESC LIMIT 50`, [game, user, before]);
  return rows;
}

export async function markRead(game: string, user: string, id: number) {
  await pool.query(
    `UPDATE conquest_player SET chat_read_id = $3
     WHERE game_id = $1 AND user_id = $2 AND chat_read_id < $3
       AND EXISTS (SELECT FROM conquest_message WHERE game_id = $1 AND id = $3)`, [game, user, id]);
}

export async function postChat(game: string, user: string, text: string) {
  const body = text.trim();
  if (!body || body.length > 1000 || body.includes("\0")) return false;
  return withTransaction(async (client) => {
    // Allocate message IDs in commit order within this game so read markers cannot skip a concurrent post.
    const member = await client.query(
      `SELECT FROM conquest_game g JOIN conquest_player p ON p.game_id = g.id
       WHERE g.id = $1 AND p.user_id = $2 FOR UPDATE OF g`, [game, user]);
    if (!member.rowCount) return false;
    await client.query("INSERT INTO conquest_message (game_id, user_id, body) VALUES ($1, $2, $3)", [game, user, body]);
    return true;
  });
}
