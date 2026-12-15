import { pool } from "./db.ts";

export const currentTurnCondition = `g.deadline > now() AND g.state->>'phase' <> 'finished'
     AND g.state->'players'->((g.state->>'turn')::int)->>'id' = p.user_id`;

export const currentTurnsQuery = (userId: "$1" | 's."userId"') =>
  `SELECT count(*)::int AS count
   FROM conquest_player p
   JOIN conquest_game g ON g.id = p.game_id
   WHERE p.user_id = ${userId} AND ${currentTurnCondition}`;

export async function countCurrentTurns(userId: string) {
  const { rows } = await pool.query<{ count: number }>(currentTurnsQuery("$1"), [userId]);
  return rows[0].count;
}
