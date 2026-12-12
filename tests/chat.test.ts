import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Run with CHAT_TEST_DATABASE_URL pointing to an empty disposable PostgreSQL database.
test("chat is private to each game's players and tracks unread messages per player", {
  skip: !process.env.CHAT_TEST_DATABASE_URL,
}, async (t) => {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: process.env.CHAT_TEST_DATABASE_URL });
  Object.assign(globalThis, { pool });
  t.after(async () => {
    Reflect.deleteProperty(globalThis, "pool");
    await pool.end();
  });
  const { chatPage, hasUnread, markRead, postChat } = await import("../lib/game-chat.ts");
  await pool.query('CREATE TABLE "user" (id text PRIMARY KEY, username text); CREATE TABLE "session" (id text PRIMARY KEY)');
  const schema = await readFile(new URL("../database/schema.sql", import.meta.url), "utf8");
  await pool.query(schema);
  await pool.query(schema);
  const game = crypto.randomUUID();
  const other = crypto.randomUUID();
  await pool.query(`INSERT INTO "user" VALUES ('a','Alice'), ('b','Bob'), ('c','Cam')`);
  await pool.query(`INSERT INTO conquest_game (id,state) VALUES ($1,'{}'), ($2,'{}')`, [game, other]);
  await pool.query(`INSERT INTO conquest_player (game_id,user_id) VALUES ($1,'a'),($1,'b'),($2,'b'),($2,'c')`, [game, other]);

  assert.equal(await postChat(game, "c", "outsider"), false);
  assert.equal(await postChat(game, "a", "  "), false);
  assert.equal(await postChat(game, "a", "x".repeat(1001)), false);
  assert.equal(await postChat(game, "a", " hello "), true);
  assert.deepEqual(await chatPage(game, "c", null), []);
  assert.equal(await hasUnread(game, "c"), false);
  assert.equal(await hasUnread(game, "a"), false);
  assert.equal(await hasUnread(game, "b"), true);
  assert.equal(await hasUnread(other, "b"), false);
  const [first] = await chatPage(game, "b", null);
  assert.equal(first.name, "Alice");
  assert.equal(first.body, "hello");
  assert.equal(first.mine, false);
  await postChat(other, "c", "separate game");
  const [foreign] = await chatPage(other, "b", null);
  await markRead(game, "b", foreign.id);
  assert.equal(await hasUnread(game, "b"), true);
  await markRead(game, "b", first.id);
  assert.equal(await hasUnread(game, "b"), false);
  assert.equal(await hasUnread(other, "b"), true);

  await Promise.all(Array.from({ length: 50 }, (_, i) => postChat(game, "a", String(i))));
  assert.equal(await hasUnread(game, "b"), true);
  const page = await chatPage(game, "b", null);
  assert.equal(page.length, 50);
  assert.deepEqual(await chatPage(game, "b", page[49].id), [first]);
  await markRead(game, "b", page[0].id);
  await markRead(game, "b", first.id);
  assert.equal(await hasUnread(game, "b"), false);
});
