import { pool } from "./db.ts";

export const currentTurnCondition = `g.state->>'practice' IS DISTINCT FROM 'true' AND g.deadline > now() AND g.state->>'phase' <> 'finished'
     AND g.state->'players'->((g.state->>'turn')::int)->>'id' = p.user_id`;

const currentTurnsFrom = (userId: "$1" | 's."userId"') =>
  `FROM conquest_player p
   JOIN conquest_game g ON g.id = p.game_id
   WHERE p.user_id = ${userId} AND ${currentTurnCondition}`;

export const subscriptionTurnsQuery = `SELECT count(*)::int AS count,
  COALESCE(array_agg(g.game_number ORDER BY g.game_number DESC), '{}') AS games
  ${currentTurnsFrom('s."userId"')}`;

export async function currentTurnNumbers(userId: string) {
  const { rows } = await pool.query<{ game_number: number }>(
    `SELECT g.game_number ${currentTurnsFrom("$1")} ORDER BY g.game_number DESC`, [userId],
  );
  return rows.map(row => row.game_number);
}

export async function countCurrentTurns(userId: string) {
  const { rows } = await pool.query<{ count: number }>(`SELECT count(*)::int AS count ${currentTurnsFrom("$1")}`, [userId]);
  return rows[0].count;
}
