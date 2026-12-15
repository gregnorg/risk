import type { PoolClient } from "pg";
import type { Resend } from "resend";
import type { Game } from "./conquest.ts";
import { pool } from "./db.ts";

export async function queueGameEmails(client: PoolClient, id: string, number: number, game: Game,
  previousWinner: number | null, previousOut: boolean[]) {
  const winner = previousWinner === null && game.winner !== null ? game.players[game.winner] : null;
  const title = `WarTable Game #${number}`;
  for (const [seat, player] of game.players.entries()) {
    const eliminated = player.out && !previousOut[seat];
    if (!winner && !eliminated) continue;

    const subject = winner
      ? `${winner === player ? "You" : winner.name} won ${title}`
      : `You were eliminated from ${title}`;
    const body = [];
    if (eliminated) {
      body.push(player.misses >= 3
        ? `You were eliminated from ${title} after missing three consecutive turns.`
        : `${game.players[game.turn].name} eliminated you from ${title}.`);
    }
    if (winner) body.push(`${subject}!`);

    await client.query(
      `INSERT INTO conquest_email (game_id, user_id, subject, body)
       SELECT game_id, user_id, $3, $4 FROM conquest_player WHERE game_id = $1 AND user_id = $2`,
      [id, player.id, subject, body.join("\n")],
    );
  }
}

type PendingEmail = { id: string; game_id: string; email: string; subject: string; body: string };

export async function sendGameEmails(resend: Resend, from: string, url: string) {
  // Lease a small batch without holding a game lock during delivery.
  const { rows } = await pool.query<PendingEmail>(`
    WITH due AS (
      SELECT id FROM conquest_email WHERE retry_at <= now()
      ORDER BY retry_at LIMIT 6 FOR UPDATE SKIP LOCKED
    )
    UPDATE conquest_email e SET attempts = attempts + 1,
      retry_at = now() + interval '1 minute' * (2 ^ LEAST(attempts, 6))
    FROM due, "user" u WHERE e.id = due.id AND e.user_id = u.id
    RETURNING e.id, e.game_id, e.subject, e.body, u.email`);
  for (const mail of rows) {
    try {
      const result = await resend.emails.send({
        from, to: mail.email, subject: mail.subject,
        text: `${mail.body}\n\nView game: ${new URL(`/games/${mail.game_id}`, url)}`,
      }, { idempotencyKey: `game-email-${mail.id}`, signal: AbortSignal.timeout(5000) });
      if (result.error) throw new Error(result.error.message);
      await pool.query("DELETE FROM conquest_email WHERE id = $1", [mail.id]);
    } catch (error) {
      console.error("Game email failed", mail.id, error);
    }
  }
}
