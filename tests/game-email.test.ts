import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { newGame, type Game } from "../lib/conquest.ts";
import { territories } from "../lib/world.ts";

// Run separately with an empty disposable PostgreSQL database. Never contact Resend.
test("email recipients, final elimination, retry, turn reminders and password resets", {
  skip: !process.env.EMAIL_TEST_DATABASE_URL,
}, async t => {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.EMAIL_TEST_DATABASE_URL });
  Object.assign(globalThis, { pool });
  const original = process.env;
  process.env = { ...original, PUBLIC_SITE_URL: "https://game.example.org", BETTER_AUTH_URL: "https://game.example.org",
    BETTER_AUTH_SECRET: crypto.randomUUID(), RESEND_API_KEY: "test", RESEND_FROM_EMAIL: "WarTable <test@example.org>" };
  t.after(async () => {
    process.env = original;
    Reflect.deleteProperty(globalThis, "pool");
    await pool.end();
  });
  const sent: { to: string; subject: string; text: string; key: string | null }[] = [];
  let fail = false;
  t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    const message = JSON.parse(String(options.body));
    sent.push({ ...message, key: new Headers(options.headers).get("Idempotency-Key") });
    return fail ? Response.json({ message: "try again" }, { status: 503 }) : Response.json({ id: crypto.randomUUID() });
  });

  const { auth } = await import("../lib/auth.ts");
  await (await auth.$context).runMigrations();
  await pool.query(await readFile(new URL("../database/schema.sql", import.meta.url), "utf8"));
  const { maintainGames, readGame, submitMove, reconcileDeletedPlayers } = await import("../lib/conquest-store.ts");
  const users = ["Alice", "Bob", "Cam"].map(name => ({ id: name, name }));
  for (const { id } of users) {
    await pool.query(`INSERT INTO "user" (id,name,username,email,"emailVerified","createdAt","updatedAt")
      VALUES ($1,$1,$1,$2,true,now(),now())`, [id, id.toLowerCase() + "@example.org"]);
  }
  async function insert(game: Game) {
    const id = crypto.randomUUID();
    await pool.query(`INSERT INTO conquest_game (id,state,deadline,reminder_at) VALUES ($1,$2,$3,$4)`,
      [id, game, new Date(game.deadline), game.phase === "waiting" ? new Date(game.deadline - 86400000) : null]);
    for (const player of game.players) {
      await pool.query("INSERT INTO conquest_player (game_id,user_id) VALUES ($1,$2)", [id, player.id]);
    }
    return id;
  }
  const game = newGame(users, Date.now());
  const [winner, last, first] = game.players.map(p => p.id.toLowerCase() + "@example.org");
  const [to, other] = territories[0].adjacent;
  game.phase = "attack";
  game.board.forEach(h => { h.owner = 0; });
  game.board[0].armies = 500;
  game.board[to] = { owner: 2, armies: 1 };
  game.board[other] = { owner: 1, armies: 1 };
  const id = await insert(game);
  const attack = { type: "attack", from: 0, to, dice: 3, auto: true } as const;
  await submitMove(id, game.players[0].id, 0, attack);
  await maintainGames();
  assert.deepEqual(sent.map(m => m.to), [first]);
  assert.match(sent[0].subject, /eliminated.*Game #1/);
  await submitMove(id, game.players[0].id, 1, { type: "occupy", count: 3 });
  await submitMove(id, game.players[0].id, 2, { ...attack, to: other });
  await readGame(id);
  await maintainGames();
  await maintainGames();
  const result = sent.slice(1);
  assert.deepEqual(result.map(m => m.to).sort(), [first, last, winner].sort());
  assert.ok(result.every(m => m.subject.includes("won WarTable Game #1") && m.text.includes(id)));
  assert.match(result.find(m => m.to === last)!.text, /eliminated you/);
  assert.match(result.find(m => m.to === winner)!.subject, /You won/);

  const waiting = newGame(users, Date.now());
  await insert(waiting);
  const due = newGame(users, Date.now() - 86400000);
  await insert(due);
  await maintainGames();
  await maintainGames();
  assert.equal(sent.length, 5);
  assert.equal(sent[4].to, due.players[0].id.toLowerCase() + "@example.org");
  assert.match(sent[4].text, /Game #3/);
  assert.ok(sent[4].text.includes(new Date(due.deadline).toUTCString()));

  const missed = newGame(users, Date.now() - 2 * 86400000);
  // Later delete this same account so the earlier timeout game still has two players.
  const deletedId = users.slice(0, 2).find(u => u.id !== due.players[0].id)!.id;
  missed.players.sort((a, b) => Number(b.id === deletedId) - Number(a.id === deletedId));
  missed.players[0].misses = 2;
  await insert(missed);
  fail = true;
  const errors = t.mock.method(console, "error", () => {});
  await maintainGames();
  errors.mock.restore();
  fail = false;
  assert.match(sent[5].text, /three consecutive turns/);
  assert.ok(sent[5].key);
  await pool.query("UPDATE conquest_email SET retry_at = now()");
  await maintainGames();
  assert.deepEqual(sent[6], sent[5]);
  assert.equal((await pool.query("SELECT * FROM conquest_email")).rowCount, 0);

  await auth.api.requestPasswordReset({ body: { email: "alice@example.org", redirectTo: "/reset-password" } });
  assert.equal(sent[7].to, "alice@example.org");
  assert.match(sent[7].subject, /Reset your WarTable password/);
  assert.ok(sent[7].text.includes("https://game.example.org/api/auth/reset-password/"));

  const two = newGame(users.slice(0, 2), Date.now() - 86400000);
  // Delete someone other than the player who already received the Game #3 reminder.
  if (two.players[0].id !== deletedId) two.players.reverse();
  const current = await insert(two);
  await pool.query('DELETE FROM "user" WHERE id = $1', [two.players[0].id]);
  await reconcileDeletedPlayers();
  await maintainGames();
  const { rows: [saved] } = await pool.query("SELECT * FROM conquest_game WHERE id = $1", [current]);
  assert.equal(saved.revision, 1);
  assert.equal(saved.state.players[0].out, true);
  assert.equal(saved.state.turn, 1);
  assert.equal(saved.state.phase, "finished");
  assert.equal(saved.state.winner, 1);
  assert.equal(saved.state.board.filter((tile: Game["board"][number]) => tile.owner === null).length, 21);
  assert.equal(saved.deadline, null);
  assert.equal(saved.reminder_at, null);
  await maintainGames();
  assert.equal(sent.length, 9);
  assert.equal(sent[8].to, two.players[1].id.toLowerCase() + "@example.org");
  assert.match(sent[8].subject, /You won/);
  assert.equal((await pool.query("SELECT revision FROM conquest_game WHERE id = $1", [id])).rows[0].revision, 3);

  await t.test("the third miss ends a duel once and old solo games finish before their deadline", async () => {
    const remaining = users.filter(user => user.id !== deletedId);
    const duel = newGame(remaining, Date.now() - 2 * 86400000);
    duel.players[0].misses = 2;
    const duelId = await insert(duel);
    const solo = newGame(remaining, Date.now());
    solo.players[1].out = true;
    solo.board.forEach(tile => { if (tile.owner === 1) tile.owner = null; });
    const soloId = await insert(solo);
    await maintainGames();
    await maintainGames();
    for (const [gameId, winner] of [[duelId, 1], [soloId, 0]] as const) {
      const result = await readGame(gameId);
      assert.equal(result?.revision, 1);
      assert.equal(result?.game.phase, "finished");
      assert.equal(result?.game.winner, winner);
      const notices = sent.filter(mail => mail.text.includes(gameId));
      assert.equal(notices.length, 2);
      assert.equal(notices.filter(mail => mail.subject.startsWith("You won")).length, 1);
    }
    assert.equal(sent.filter(mail => mail.text.includes(duelId) && mail.text.includes("three consecutive")).length, 1);
  });

  await t.test("settings update active names and verify new addresses while game emails are off", async settings => {
    const initialCount = sent.length;
    const { gameEmailsEnabled, setGameEmails } = await import("../lib/game-email.ts");
    const originalPassword = crypto.randomUUID();
    const signup = await auth.api.signUpEmail({ returnHeaders: true,
      body: { name: "Dana", username: "Dana", email: "dana@example.org", password: originalPassword } });
    let headers = new Headers({ cookie: signup.headers.getSetCookie().map(c => c.split(";")[0]).join("; ") });
    const userId = signup.response.user.id;
    const player = { id: userId, name: "Dana" };
    const active = newGame([player, users[2]], Date.now() - 86400000);
    if (active.players[0].id !== userId) active.players.reverse();
    const gameId = await insert(active);
    assert.equal(await gameEmailsEnabled(userId), true);
    await pool.query("INSERT INTO conquest_email (game_id,user_id,subject,body) VALUES ($1,$2,'test','test')", [gameId, userId]);
    await setGameEmails(userId, false);
    assert.equal(await gameEmailsEnabled(userId), false);
    assert.equal((await pool.query("SELECT FROM conquest_email WHERE user_id=$1", [userId])).rowCount, 0);
    const { ensurePracticeGame, listGames } = await import("../lib/conquest-store.ts");
    const practiceId = await ensurePracticeGame(userId);
    await auth.api.updateUser({ headers, body: { username: "NewName", name: "NewName" } });
    assert.equal((await readGame(gameId))?.game.players[0].name, "NewName");
    const practice = (await readGame(practiceId, userId))!.game;
    assert.equal(practice.log[0], "NewName (Gold) goes first.");
    assert.deepEqual(practice.players.map(p => p.name), ["NewName (Gold)", "NewName (Teal)"]);
    await maintainGames();
    assert.equal(sent.length, initialCount);
    await auth.api.changeEmail({ headers, body: { newEmail: "new@example.org", callbackURL: "/settings" } });
    assert.equal(sent[initialCount].to, "new@example.org");
    assert.equal((await auth.api.getSession({ headers }))?.user.email, "dana@example.org");
    const link = new URL(sent[initialCount].text.split("\n\n")[1]);
    const token = link.searchParams.get("token")!;
    await auth.api.verifyEmail({ headers, query: { token } });
    assert.equal((await auth.api.getSession({ headers }))?.user.email, "new@example.org");
    await auth.api.requestPasswordReset({ body: { email: "new@example.org", redirectTo: "/reset-password" } });
    assert.equal(sent[initialCount + 1].to, "new@example.org");
    assert.match(sent[initialCount + 1].subject, /Reset/);
    const resetUrl = new URL(sent[initialCount + 1].text.split("\n\n")[1]);
    const password = crypto.randomUUID();
    await auth.api.resetPassword({ body: { token: resetUrl.pathname.split("/").at(-1)!, newPassword: password } });
    const login = await auth.api.signInEmail({ returnHeaders: true, body: { email: "new@example.org", password } });
    assert.equal(login.response.user.id, userId);
    headers = new Headers({ cookie: login.headers.getSetCookie().map(c => c.split(";")[0]).join("; ") });
    assert.equal(await ensurePracticeGame(userId), practiceId);
    const final = newGame([player, users[2]], Date.now());
    if (final.players[0].id === userId) final.players.reverse();
    final.phase = "attack";
    final.board.forEach(tile => { tile.owner = 0; });
    final.board[0].armies = 500;
    final.board[to] = { owner: 1, armies: 1 };
    const finalId = await insert(final);
    await submitMove(finalId, users[2].id, 0, attack);
    await maintainGames();
    assert.deepEqual(sent.slice(initialCount + 2).map(mail => mail.to), ["cam@example.org"]);
    await auth.api.updateUser({ headers, body: { username: "Updated", name: "Updated" } });
    assert.equal((await auth.api.getSession({ headers }))?.user.id, userId);
    assert.equal((await listGames(userId)).find(g => g.id === finalId)?.players[1].name, "Updated");
    assert.ok((await readGame(finalId))!.game.log.includes("Cam eliminated Updated."));
    await setGameEmails(userId, true);
    assert.equal(await gameEmailsEnabled(userId), true);

    await settings.test("self-deletion requires the current password and preserves other players and game history", async () => {
      await assert.rejects(auth.api.deleteUser({ headers, body: {} }), /current password/i);
      await assert.rejects(auth.api.deleteUser({ headers, body: { password: "incorrect" } }), /invalid password/i);
      assert.equal((await auth.api.getSession({ headers }))?.user.id, userId);
      const before = (await readGame(gameId))!.game;
      const finished = await readGame(finalId);
      const second = await auth.api.signInEmail({ body: { email: "new@example.org", password } });
      assert.ok(second.token);
      await auth.api.deleteUser({ headers, body: { password } });
      assert.equal(await auth.api.getSession({ headers }), null);
      assert.equal((await pool.query('SELECT FROM "session" WHERE "userId" = $1', [userId])).rowCount, 0);
      assert.equal((await pool.query('SELECT FROM "user" WHERE id = $1', [userId])).rowCount, 0);
      assert.equal((await pool.query('SELECT FROM conquest_player WHERE game_id = $1', [gameId])).rowCount, 1);
      const after = (await readGame(gameId))!.game;
      assert.equal(after.players[0].out, true);
      assert.equal(after.turn, 1);
      assert.equal(after.winner, 1);
      assert.equal(after.phase, "finished");
      assert.deepEqual(after.board, before.board.map(tile => tile.owner === 0 ? { ...tile, owner: null } : tile));
      assert.deepEqual(await readGame(finalId), finished);
    });
  });
});
