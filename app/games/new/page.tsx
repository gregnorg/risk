import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { NewGameForm } from "@/components/new-game-form";

export default async function NewGame() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const { rows } = await pool.query<{ id: string; name: string }>(
    'SELECT id, username AS name FROM "user" WHERE id <> $1 AND username IS NOT NULL ORDER BY lower(username), username',
    [session.user.id],
  );
  return <section className="panel auth-panel">
    <h1>Start a game</h1>
    <p>Choose up to five opponents. Play begins as soon as you start the game.</p>
    {rows.length ? <NewGameForm players={rows} /> : <p>No other players have registered yet.</p>}
  </section>;
}
