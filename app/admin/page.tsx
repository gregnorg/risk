import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { deletePlayer } from "./actions";

export default async function AdminPage({ searchParams }: {
  searchParams: Promise<{ result?: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  if (!session.user.role?.split(",").includes("admin")) notFound();

  const { result } = await searchParams;
  const { rows } = await pool.query<{ id: string; name: string }>(
    `SELECT id, COALESCE(username, name) AS name FROM "user"
     WHERE id <> $1 ORDER BY lower(COALESCE(username, name)), id`,
    [session.user.id],
  );

  return <section className="panel auth-panel">
    <h1>Player accounts</h1>
    {result === "deleted" && <p role="status">Player account deleted.</p>}
    {result === "failed" && <p role="alert" className="error">Could not delete the player account.</p>}
    {rows.length ? <ul className="stack">
      {rows.map(player => <li key={player.id}>
        <details>
          <summary>{player.name}</summary>
          <form action={deletePlayer}>
            <input type="hidden" name="userId" value={player.id} />
            <p>Deleting this account permanently removes the player’s login and sessions. Games keep their history.</p>
            <button type="submit">Delete {player.name}</button>
          </form>
        </details>
      </li>)}
    </ul> : <p>There are no other player accounts.</p>}
  </section>;
}
