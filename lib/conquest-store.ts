import type { PoolClient } from "pg";
import { Resend } from "resend";
import { advanceCapture, advanceCompletedDeployment, advanceExpired, gameView, MoveError, newGame, newPracticeGame, play, removeDeletedPlayers, type Game, type Move } from "./conquest.ts";
import { queueGameEmails, sendGameEmails } from "./game-email.ts";
import { pool } from "./db.ts";
import { withTransaction } from "./transaction.ts";
import { currentTurnCondition } from "./turn-count.ts";

type Row = { id: string; game_number: number; state: Game; revision: number; reminder_at: Date | null };
const day = 86_400_000;

function deadlines(game: Game) {
  if (game.practice) return [null, null];
  return [
    game.phase === "finished" ? null : new Date(game.deadline),
    game.phase === "waiting" ? new Date(game.deadline - day) : null,
  ];
}

async function save(client: PoolClient, row: Row) {
  const { rows } = await client.query<{ revision: number }>(
    `UPDATE conquest_game SET state = $2, deadline = $3, revision = revision + 1,
       reminder_at = CASE WHEN $2::jsonb->>'phase' = 'waiting' AND state->>'roundTurn' = $2::jsonb->>'roundTurn'
                          THEN reminder_at ELSE $4 END
     WHERE id = $1 RETURNING revision`,
    [row.id, row.state, ...deadlines(row.state)],
  );
  row.revision = rows[0].revision;
}

export async function createGame(creator: string, opponents: string[]) {
  const ids = [creator, ...opponents];
  if (ids.length < 2 || ids.length > 6 || new Set(ids).size !== ids.length) {
    throw new MoveError("Pick one to five different opponents.");
  }
  return withTransaction(async (client) => {
    const { rows } = await client.query<{ id: string; name: string }>(
      'SELECT id, username AS name FROM "user" WHERE id = ANY($1) AND username IS NOT NULL FOR SHARE', [ids],
    );
    if (rows.length !== ids.length) throw new MoveError("One of those players is unavailable.");
    const game = newGame(rows, Date.now());
    const id = crypto.randomUUID();
    await client.query(
      "INSERT INTO conquest_game (id, state, deadline, reminder_at) VALUES ($1, $2, $3, $4)",
      [id, game, ...deadlines(game)],
    );
    await client.query("INSERT INTO conquest_player (game_id, user_id) SELECT $1, unnest($2::text[])", [id, ids]);
    return id;
  });
}

// Operator-only setup. A single membership controls two independent seats.
export async function ensurePracticeGame(userId: string) {
  return withTransaction(async client => {
    const { rows } = await client.query<{ id: string; name: string }>(
      'SELECT id, username AS name FROM "user" WHERE id = $1 AND username IS NOT NULL FOR UPDATE', [userId],
    );
    if (rows.length !== 1) throw new MoveError("Expected one practice player.");
    const owner = rows[0];
    const existing = await client.query<{ id: string }>(
      `SELECT g.id FROM conquest_game g JOIN conquest_player p ON p.game_id = g.id
       WHERE p.user_id = $1 AND g.state->>'practice' = 'true' AND g.state->>'phase' <> 'finished'`, [owner.id],
    );
    if (existing.rows.length) return existing.rows[0].id;
    const id = crypto.randomUUID();
    await client.query("INSERT INTO conquest_game (id, state) VALUES ($1, $2)", [id, newPracticeGame(owner, Date.now())]);
    await client.query("INSERT INTO conquest_player (game_id, user_id) VALUES ($1, $2)", [id, owner.id]);
    return id;
  });
}

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

async function withGame<T>(id: string, operation: (client: PoolClient, row: Row) => Promise<T>) {
  if (!uuid.test(id)) return null;
  return withTransaction(async (client) => {
    const { rows } = await client.query<Row>("SELECT * FROM conquest_game WHERE id = $1 FOR UPDATE", [id]);
    const row = rows[0];
    if (!row) return null;
    const { revision, state } = row;
    const previousWinner = state.winner;
    const previousOut = state.players.map(player => player.out);
    const result = await operation(client, row);
    if (!state.practice && row.revision !== revision) {
      await queueGameEmails(client, id, row.game_number, state, previousWinner, previousOut);
    }
    return result;
  });
}

export async function readGame(id: string, userId?: string) {
  return withGame(id, async (client, row) => {
    if (row.state.practice && row.state.players[0].id !== userId) return null;
    if (advanceExpired(row.state, Date.now()) || advanceCapture(row.state) || advanceCompletedDeployment(row.state)) await save(client, row);
    return { game: gameView(row.state, userId), revision: row.revision };
  });
}

export async function submitMove(id: string, userId: string, revision: number, move: Move) {
  return withGame(id, async (client, row) => {
    if (row.state.practice && row.state.players[0].id !== userId) return null;
    const now = Date.now();
    if (advanceExpired(row.state, now) || advanceCapture(row.state) || advanceCompletedDeployment(row.state)) await save(client, row);
    let error: string | undefined;
    if (revision !== row.revision) error = "The game changed. Review the board before trying again.";
    else {
      try {
        play(row.state, userId, move, now);
        await save(client, row);
      } catch (caught) {
        if (!(caught instanceof MoveError)) throw caught;
        error = caught.message;
      }
    }
    return { game: gameView(row.state, userId), revision: row.revision, error };
  });
}

export async function hideFinishedGame(id: string, userId: string) {
  if (!uuid.test(id)) return;
  await pool.query(
    `UPDATE conquest_player p SET hidden = true FROM conquest_game g
     WHERE p.game_id = g.id AND g.id = $1 AND p.user_id = $2 AND g.state->>'phase' = 'finished'`,
    [id, userId],
  );
}

export async function listGames(userId?: string) {
  const relation = userId ? "JOIN conquest_player p ON p.game_id = g.id AND p.user_id = $1 AND NOT p.hidden" :
    "WHERE g.state->>'practice' IS DISTINCT FROM 'true'";
  const { rows } = await pool.query<{
    id: string; number: number; players: { name: string; out: boolean }[];
    phase: Game["phase"]; current: string; winner: string | null; myTurn: boolean; practice: boolean;
  }>(`SELECT g.id, g.game_number AS number,
           (g.state->>'practice' = 'true') IS TRUE AS practice,
           ${userId ? `(${currentTurnCondition}) IS TRUE` : "false"} AS "myTurn",
           (SELECT jsonb_agg(jsonb_build_object('name', player->>'name', 'out', player->'out') ORDER BY seat)
            FROM jsonb_array_elements(g.state->'players') WITH ORDINALITY AS roster(player, seat)) AS players,
           g.state->>'phase' AS phase, g.state->'players'->((g.state->>'turn')::int)->>'name' AS current,
           g.state->'players'->((g.state->>'winner')::int)->>'name' AS winner
    FROM conquest_game g ${relation} ORDER BY "myTurn" DESC, g.game_number DESC`, userId ? [userId] : []);
  return rows;
}

// A deleted account disappears from the user table but keeps its seat in saved history.
export async function reconcileDeletedPlayers() {
  const { rows } = await pool.query<{ id: string; deleted: string[] | null }>(`
    SELECT g.id, ARRAY_AGG(player->>'id') FILTER (WHERE u.id IS NULL) AS deleted
    FROM conquest_game g CROSS JOIN jsonb_array_elements(g.state->'players') player
    LEFT JOIN "user" u ON u.id = player->>'id'
    WHERE g.deadline IS NOT NULL AND player->>'out' = 'false'
    GROUP BY g.id HAVING count(*) = 1 OR count(u.id) < count(*)`);
  for (const { id, deleted } of rows) {
    await withGame(id, async (client, row) => {
      if (removeDeletedPlayers(row.state, deleted ?? [], Date.now())) await save(client, row);
    });
  }
}

export async function maintainGames() {
  await reconcileDeletedPlayers();
  const expired = await pool.query<{ id: string }>(
    "SELECT id FROM conquest_game WHERE deadline <= now() ORDER BY deadline LIMIT 100",
  );
  for (const { id } of expired.rows) {
    await withGame(id, async (client, row) => {
      if (advanceExpired(row.state, Date.now())) await save(client, row);
    });
  }

  const { RESEND_API_KEY: key, RESEND_FROM_EMAIL: from, PUBLIC_SITE_URL: url } = process.env;
  if (!key || !from || !url) return;
  const resend = new Resend(key);
  const due = await pool.query<{ id: string }>(
    "SELECT id FROM conquest_game WHERE reminder_at <= now() AND deadline > now() ORDER BY reminder_at LIMIT 25",
  );
  for (const { id } of due.rows) {
    try {
      await withGame(id, async (client, row) => {
        const now = Date.now();
        if (row.state.practice || row.state.phase !== "waiting" || !row.reminder_at || +row.reminder_at > now || row.state.deadline <= now) return;
        const player = row.state.players[row.state.turn];
        const { rows } = await client.query<{ email: string }>('SELECT email FROM "user" WHERE id = $1 AND game_emails', [player.id]);
        if (rows[0]) {
          const result = await resend.emails.send({
            from,
            to: rows[0].email,
            subject: `Your turn in WarTable Game #${row.game_number} is waiting`,
            text: `Start your turn in Game #${row.game_number} before ${new Date(row.state.deadline).toUTCString()}.\n\n${new URL(`/games/${id}`, url)}`,
          }, { idempotencyKey: `conquest-${id}-${row.state.roundTurn}`, signal: AbortSignal.timeout(5000) });
          if (result.error) throw new Error(result.error.message);
        }
        await client.query("UPDATE conquest_game SET reminder_at = NULL WHERE id = $1", [id]);
      });
    } catch (error) {
      console.error("Conquest reminder failed", error);
    }
  }
  await sendGameEmails(resend, from, url);
}
