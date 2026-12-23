import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Use an empty disposable database, separate from the chat integration test.
test("game numbers survive migration and finished games are hidden per player", {
  skip: !process.env.GAME_LIST_TEST_DATABASE_URL,
}, async (t) => {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.GAME_LIST_TEST_DATABASE_URL });
  Object.assign(globalThis, { pool });
  t.after(async () => {
    Reflect.deleteProperty(globalThis, "pool");
    await pool.end();
  });
  const { listGames, hideFinishedGame } = await import("../lib/conquest-store.ts");
  const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
  await pool.query(`
    CREATE TABLE "user" (id text PRIMARY KEY);
    CREATE TABLE "session" (id text PRIMARY KEY, "userId" text, "expiresAt" timestamptz);
    INSERT INTO "session" VALUES ('phone', 'b', now() + interval '1 day');
    INSERT INTO "user" VALUES ('a'), ('b');
    CREATE TABLE conquest_game (
      id uuid PRIMARY KEY, state jsonb NOT NULL, created_at timestamptz DEFAULT now(),
      deadline timestamptz, reminder_at timestamptz, revision integer DEFAULT 0
    );
  `);
  const finished = crypto.randomUUID();
  const active = crypto.randomUUID();
  const players = [{ name: "Alice", out: false }, { name: "Bob", out: true }];
  const ended = { phase: "finished", players, winner: 0, turn: 0 };
  const waiting = { phase: "waiting", players: players.map(p => ({ ...p, out: false })), turn: 1 };
  await pool.query(`INSERT INTO conquest_game (id,state,created_at)
    VALUES ($1,$2,now()), ($3,$4,now() - interval '1 day')`, [active, waiting, finished, ended]);
  await pool.query(`UPDATE conquest_game SET state = state || '{"diceStats": {}}'::jsonb WHERE id = $1`, [active]);
  await pool.query(schema);
  assert.deepEqual((await pool.query("SELECT state FROM conquest_game WHERE id = $1", [active])).rows[0].state, waiting);
  await pool.query(`INSERT INTO conquest_player (game_id,user_id) VALUES ($1,'a'),($1,'b'),($2,'b')`, [finished, active]);
  await pool.query(schema);
  await pool.query("INSERT INTO conquest_game (id,state) VALUES ($1,$2)", [crypto.randomUUID(), waiting]);
  const games = await listGames();
  assert.deepEqual(games.map(g => g.number), [3, 2, 1]);
  assert.equal(games[2].id, finished);
  assert.deepEqual(games[2].players, players);
  assert.equal(games[2].winner, "Alice");
  assert.equal(games[1].current, "Bob");
  await hideFinishedGame(active, "b");
  await hideFinishedGame(finished, "b");
  assert.deepEqual((await listGames("b")).map(g => g.number), [2]);
  assert.deepEqual((await listGames("a")).map(g => g.number), [1]);
  assert.deepEqual(await listGames(), games);

  const roster = waiting.players.map((player, i) => ({ ...player, id: i ? "b" : "a" }));
  await pool.query("UPDATE conquest_game SET state = $1, deadline = now() + interval '1 hour' WHERE id = $2",
    [{ ...waiting, players: roster }, active]);
  for (const [phase, turn, hours] of [["attack", 1, 1], ["waiting", 0, 1], ["waiting", 1, -1]] as const) {
    const id = crypto.randomUUID();
    await pool.query("INSERT INTO conquest_game (id,state,deadline) VALUES ($1,$2,now() + $3 * interval '1 hour')",
      [id, { phase, players: roster, turn }, hours]);
    await pool.query("INSERT INTO conquest_player (game_id,user_id) VALUES ($1,'a'),($1,'b')", [id]);
  }
  assert.deepEqual((await listGames("b")).map(g => [g.number, g.myTurn]),
    [[4, true], [2, true], [6, false], [5, false]]);
  assert.deepEqual((await listGames("a")).map(g => [g.number, g.myTurn]),
    [[5, true], [6, false], [4, false], [1, false]]);
  assert.deepEqual((await listGames()).map(g => g.number), [6, 5, 4, 3, 2, 1]);
  assert.ok((await listGames()).every(g => !g.myTurn));
  const { countCurrentTurns, currentTurnNumbers } = await import("../lib/turn-count.ts");
  assert.equal(await countCurrentTurns("b"), 2);
  assert.equal(await countCurrentTurns("a"), 1);
  assert.deepEqual(await currentTurnNumbers("b"), [4, 2]);
  assert.deepEqual(await currentTurnNumbers("a"), [5]);
  await pool.query(`UPDATE conquest_game SET state = jsonb_set(state, '{turn}', '0') WHERE game_number = 4`);
  await pool.query(`UPDATE conquest_game SET state = jsonb_set(state, '{turn}', '1') WHERE game_number = 5`);
  assert.equal(await countCurrentTurns("b"), 2);
  assert.deepEqual(await currentTurnNumbers("b"), [5, 2]);

  await t.test("iPhone pushes include the icon badge and replace queued updates when turns change", async t => {
    const { default: webPush } = await import("web-push");
    const { saveTurnSubscription, sendTurnNotifications } = await import("../lib/turn-push.ts");
    const env = process.env;
    process.env = { ...env, PUBLIC_SITE_URL: "https://example.org", BETTER_AUTH_SECRET: crypto.randomUUID() };
    t.after(() => { process.env = env; });
    const pushes: { payload: string; ttl: number; topic: string }[] = [];
    t.mock.method(webPush, "sendNotification", async (_sub: unknown, payload: string, options: { TTL: number; topic: string }) => {
      pushes.push({ payload, ttl: options.TTL, topic: options.topic });
    });
    await saveTurnSubscription("phone", { endpoint: "https://example.invalid", keys: { auth: "fake", p256dh: "fake" } });
    await sendTurnNotifications();
    assert.equal(pushes.length, 0);
    // The previous turn ended and another started within one maintenance interval.
    await pool.query(`UPDATE conquest_game SET state = jsonb_set(state, '{turn}', to_jsonb(1 - (state->>'turn')::int))
      WHERE game_number IN (4,5)`);
    await sendTurnNotifications();
    await sendTurnNotifications();
    await pool.query("UPDATE conquest_game SET deadline = NULL WHERE game_number = 4");
    await sendTurnNotifications();
    await pool.query("UPDATE conquest_game SET deadline = NULL WHERE game_number = 2");
    await sendTurnNotifications();
    assert.deepEqual(pushes.map(push => JSON.parse(push.payload).count), [2, 1, 0]);
    for (const { payload, ttl, topic } of pushes) {
      const message = JSON.parse(payload);
      assert.equal(message.web_push, 8030);
      assert.equal(message.app_badge, String(message.count), "current WebKit reads the outer badge");
      assert.equal(message.notification.app_badge, message.app_badge, "early WebKit reads the nested badge");
      assert.equal(message.notification.navigate, "https://example.org/games");
      assert.equal(message.notification.title, "WarTable");
      assert.equal(ttl, 86400);
      assert.equal(topic, "wartable-turns");
    }
  });

  await t.test("one account can play both private seats without reminders, badges or win emails", async () => {
    const { ensurePracticeGame, readGame, submitMove } = await import("../lib/conquest-store.ts");
    const { territories } = await import("../lib/world.ts");
    await pool.query(`ALTER TABLE "user" ADD COLUMN username text;
      UPDATE "user" SET username = 'Bob' WHERE id = 'b'`);
    const publicBefore = await listGames();
    const notifications = await currentTurnNumbers("b");
    const id = await ensurePracticeGame("Bob");
    assert.equal(await ensurePracticeGame("Bob"), id);
    assert.deepEqual(await listGames(), publicBefore);
    assert.ok(!(await listGames("a")).some(g => g.id === id));
    assert.equal((await listGames("b")).find(g => g.id === id)?.practice, true);
    assert.equal(await readGame(id), null);
    assert.equal(await readGame(id, "a"), null);
    assert.equal(await submitMove(id, "a", 0, { type: "start" }), null);
    const first = await submitMove(id, "b", 0, { type: "start" });
    assert.equal(first!.game.seat, 0);
    const to = first!.game.board.findIndex(tile => tile.owner === 0);
    await submitMove(id, "b", 1, { type: "deploy", to, count: first!.game.troops });
    await submitMove(id, "b", 2, { type: "done-attacking" });
    const second = await submitMove(id, "b", 3, { type: "end" });
    assert.equal(second!.game.seat, 1);
    assert.equal(second!.game.turn, 1);
    assert.deepEqual(await currentTurnNumbers("b"), notifications);
    const saved = (await pool.query("SELECT * FROM conquest_game WHERE id = $1", [id])).rows[0];
    assert.equal(saved.deadline, null);
    assert.equal(saved.reminder_at, null);
    const game = saved.state;
    game.players[1].cards = [2];
    game.deadline = 1;
    game.board.forEach((tile: { owner: number }) => { tile.owner = 1; });
    const target = territories[0].adjacent[0];
    game.board[target] = { owner: 0, armies: 1 };
    game.board[0].armies = 500;
    await pool.query("UPDATE conquest_game SET state = $2 WHERE id = $1", [id, game]);
    const start = await submitMove(id, "b", 4, { type: "start" });
    assert.equal(start!.game.hand[0].id, 2);
    await submitMove(id, "b", 5, { type: "deploy", to: 0, count: start!.game.troops });
    const win = await submitMove(id, "b", 6, { type: "attack", from: 0, to: target, dice: 3, auto: true });
    assert.equal(win!.game.winner, 1);
    assert.equal((await pool.query("SELECT FROM conquest_email WHERE game_id = $1", [id])).rowCount, 0);
    assert.deepEqual(await listGames(), publicBefore);
  });
});
