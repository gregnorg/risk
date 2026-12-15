import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { deletePlayer } from "./actions";

const joinDateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ result?: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  if (!session.user.role?.split(",").includes("admin")) notFound();

  const { result } = await searchParams;
  const { rows } = await pool.query<{
    id: string; name: string; joined: Date; games_played: number; games_active: number;
  }>(`
    SELECT u.id, COALESCE(u.username, u.name) AS name, u."createdAt" AS joined,
           stats.games_played, stats.games_active
    FROM "user" u
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS games_played,
             (count(*) FILTER (WHERE g.state->>'phase' <> 'finished'
               AND (g.state->'players') @> jsonb_build_array(jsonb_build_object('id', u.id, 'out', false))
             ))::int AS games_active
      FROM conquest_player p
      JOIN conquest_game g ON g.id = p.game_id
      WHERE p.user_id = u.id
    ) stats
    ORDER BY lower(COALESCE(u.username, u.name)), u.id
  `);

  return <section className="panel auth-panel admin-panel">
    <h1>Player accounts</h1>
    {result === "deleted" && <p role="status">Player account deleted.</p>}
    {result === "failed" && <p role="alert" className="error">Could not delete the player account.</p>}
    <p>Games played includes all games a player joined. Currently playing counts unfinished games where they are still in play.</p>
    <div className="admin-table-scroll" tabIndex={0} role="region" aria-label="Player accounts">
      <table className="admin-table">
        <thead>
          <tr>
            <th scope="col">Player</th>
            <th scope="col">Joined (UTC)</th>
            <th scope="col">Games played</th>
            <th scope="col">Currently playing</th>
            <th scope="col">Account actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(player => <tr key={player.id}>
            <th scope="row">{player.name}</th>
            <td><time dateTime={player.joined.toISOString()}>{joinDateFormat.format(player.joined)}</time></td>
            <td>{player.games_played}</td>
            <td>{player.games_active}</td>
            <td>{player.id === session.user.id ? "Your account" : <details>
              <summary>Delete account</summary>
              <form action={deletePlayer}>
                <input type="hidden" name="userId" value={player.id} />
                <p>This permanently removes the player’s login and sessions. In active games, the player is eliminated and their armies become neutral. Games keep their history.</p>
                <button type="submit">Delete {player.name}</button>
              </form>
            </details>}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
  </section>;
}
