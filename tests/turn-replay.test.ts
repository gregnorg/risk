import assert from "node:assert/strict";
import test from "node:test";
import { advanceExpired, gameView, newGame, newPracticeGame, play, removeDeletedPlayers, type Game } from "../lib/conquest.ts";
import { applyStep } from "../lib/turn-replay.ts";
import { territories } from "../lib/world.ts";

const users = ["Ada", "Bea", "Cal"].map(name => ({ id: name, name }));

function takeTurn(game: Game) {
  const id = game.players[game.turn].id;
  const to = game.board.findIndex(tile => tile.owner === game.turn);
  play(game, id, { type: "start" }, 0);
  play(game, id, { type: "deploy", to, count: game.troops }, 0);
  play(game, id, { type: "done-attacking" }, 0);
  play(game, id, { type: "end" }, 0);
}

test("replay contains only actions since this seat last played, across multiple rounds", () => {
  const game = newGame(users, 0);
  for (let turn = 0; turn < 10; turn++) {
    const current = game.players[game.turn].id;
    const view = gameView(game, current);
    const replay = view.replay!;
    assert.equal(replay.steps.length, Math.min(turn, 2) * 5);
    assert.ok(replay.steps.every(step => !view.log[step.index].startsWith(current)));
    assert.equal(gameView(game, undefined).replay, undefined);
    for (const [seat, player] of game.players.entries()) {
      const personal = gameView(game, player.id).replay!;
      const elapsed = (game.turn - seat + 2) % 3;
      assert.equal(personal.steps.length, Math.min(turn, elapsed) * 5);
      assert.deepEqual(personal.steps.reduce(applyStep, personal.board), game.board);
    }
    const before = structuredClone(game);
    assert.deepEqual(replay.steps.reduce(applyStep, replay.board), game.board);
    assert.deepEqual(game, before);
    takeTurn(game);
  }
});

test("replay is unavailable to everyone during active turns", () => {
  const game = newGame(users, 0);
  takeTurn(game);
  for (const phase of ["deploy", "attack", "fortify", "finished"] as const) {
    game.phase = phase;
    for (const player of game.players) assert.equal(gameView(game, player.id).replay, undefined);
  }
});

test("practice seats replay attacks, captures, occupation and fortification in sequence", () => {
  const game = newPracticeGame(users[0], 0);
  const id = users[0].id;
  const to = territories[0].adjacent[0];
  game.board[0] = { owner: 0, armies: 500 };
  game.board[to] = { owner: 1, armies: 1 };
  const initial = structuredClone(game.board);
  play(game, id, { type: "start" }, 0);
  play(game, id, { type: "deploy", to: 0, count: game.troops }, 0);
  play(game, id, { type: "attack", from: 0, to, auto: true, dice: 3 }, 0);
  play(game, id, { type: "occupy", count: 8 }, 0);
  play(game, id, { type: "done-attacking" }, 0);
  play(game, id, { type: "fortify", from: to, to: 0, count: 2 }, 0);
  game.players[0].name = "Renamed (Gold)";
  game.players[1].name = "Renamed (Teal)";
  const view = gameView(JSON.parse(JSON.stringify(game)), id);
  const replay = view.replay!;
  assert.equal(view.log.at(-1), "Renamed (Teal) is up.");
  assert.match(replay.steps[3].label!, /^Renamed \(Gold\) attacked/);
  assert.deepEqual(replay.board, initial);
  const [start, deploy, done, attack, capture, occupy, finish, fortify, draw] = replay.steps;
  assert.deepEqual(deploy.active, [0]);
  assert.deepEqual(attack.active, [0, to]);
  assert.deepEqual(attack.changes[1], { owner: 1, armies: 0 });
  assert.deepEqual(capture.changes, [{ owner: 0, armies: 0 }]);
  assert.deepEqual(occupy.changes[1], { owner: 0, armies: 8 });
  assert.deepEqual(fortify.active, [to, 0]);
  for (const action of [start, done, finish, draw]) assert.equal(action.active.length, 0);
  assert.deepEqual(replay.steps.reduce(applyStep, replay.board), game.board);
  assert.equal(game.turnRolls, undefined);
  takeTurn(game);
  assert.equal(gameView(game, id).replay!.steps.length, 5);
});

test("a trade highlights the bonus country without including the player's cards", () => {
  const game = newGame(users, 0);
  const player = game.players[0];
  game.board[0].owner = 0;
  player.cards = [0, 1, 2];
  play(game, player.id, { type: "start" }, 0);
  play(game, player.id, { type: "trade", cards: [0, 1, 2], bonus: 0 }, 0);
  play(game, player.id, { type: "deploy", to: 0, count: game.troops }, 0);
  play(game, player.id, { type: "done-attacking" }, 0);
  play(game, player.id, { type: "end" }, 0);
  const replay = gameView(game, game.players[1].id).replay!;
  assert.deepEqual(replay.steps[1].active, [0]);
  assert.deepEqual(replay.steps[1].changes, [{ owner: 0, armies: 5 }]);
  assert.ok(!JSON.stringify(replay).includes("cards"));
});

test("automatic deployment and removal replay only affected countries", () => {
  const game = newGame(users, 0);
  const before = structuredClone(game.board);
  game.players[0].misses = 2;
  advanceExpired(game, game.deadline);
  const replay = gameView(game, game.players[1].id).replay!;
  assert.deepEqual(replay.board, before);
  assert.ok(replay.steps[0].active.length > 0);
  assert.equal(replay.steps[1].active.length, 14);
  assert.ok(replay.steps[1].changes.every(tile => tile.owner === null));
  assert.deepEqual(replay.steps.reduce(applyStep, replay.board), game.board);
  const another = newGame(users, 0);
  removeDeletedPlayers(another, [another.players[0].id], 0);
  assert.equal(gameView(another, another.players[1].id).replay!.steps[0].active.length, 14);
});

test("older games fall back to named countries without inventing historical armies", () => {
  const game = newGame(users, 0);
  const [a, b, c] = game.players;
  game.log = [`${a.name} goes first.`, `${a.name} deployed 1 to Brazil.`, `${b.name} is up.`,
    `${b.name} attacked North Africa from Brazil.`, `${c.name} is up.`, `${c.name} ended their turn.`, `${a.name} is up.`];
  game.roundTurn = 3;
  const replay = gameView(game, a.id).replay!;
  assert.deepEqual(replay.steps.map(step => step.index), [3, 5]);
  assert.deepEqual(replay.steps[0].active.map(i => territories[i].name), ["Brazil", "North Africa"]);
  assert.ok(replay.steps[0].legacy);
  assert.ok(replay.steps.every(step => !step.changes.length));
});

test("legacy highlights come from move destinations and sources, never player names", () => {
  const game = newGame(users, 0);
  game.players[0].name = "Brazil";
  game.turn = 1;
  game.roundTurn = 1;
  game.log = ["Brazil goes first.", "Brazil deployed 2 to Egypt.",
    "Brazil attacked North Africa from Egypt (6, 2 vs 3, 1). Losses: 0 attacking, 2 defending.",
    "Brazil captured North Africa.", "Brazil moved 2 armies into North Africa.",
    "Brazil eliminated Japan.", "Brazil moved 1 armies to Egypt.", `${game.players[1].name} is up.`];
  const replay = gameView(game, game.players[1].id).replay!;
  assert.deepEqual(replay.steps.map(step => step.active.map(id => territories[id].name)),
    [["Egypt"], ["North Africa", "Egypt"], ["North Africa"], ["North Africa"], [], ["Egypt"]]);
});

test("a renamed player's legacy replay stops at their last handoff, including skipped seats", () => {
  const game = newGame([...users, { id: "Dan", name: "Dan" }], 0);
  const [a, b, c, d] = game.players;
  b.out = true;
  game.log = [`${a.name} goes first.`, `${a.name} deployed 1 to Brazil.`, `${c.name} is up.`,
    `${c.name} attacked North Africa from Brazil.`, `${d.name} is up.`, `${d.name} ended their turn.`, `${a.name} is up.`];
  game.roundTurn = 3;
  a.name = "Renamed";
  assert.deepEqual(gameView(game, a.id).replay!.steps.map(step => step.index), [3, 5]);
  d.name = "Another";
  assert.deepEqual(gameView(game, d.id).replay!.steps, []);
  assert.deepEqual(gameView(game, c.id).replay!.steps.map(step => step.index), [5]);
});

test("replaying a frozen old snapshot cannot change a newer active turn", () => {
  const game = newGame(users, 0);
  takeTurn(game);
  const previous = gameView(game, game.players[2].id).replay!;
  for (const tile of [...previous.board, ...previous.steps.flatMap(s => s.changes)]) Object.freeze(tile);
  Object.freeze(previous.board);
  const id = game.players[1].id;
  play(game, id, { type: "start" }, 0);
  const to = game.board.findIndex(tile => tile.owner === 1);
  play(game, id, { type: "deploy", to, count: game.troops }, 0);
  const live = structuredClone(game);
  const replayed = previous.steps.reduce(applyStep, previous.board);
  assert.notDeepEqual(replayed, game.board);
  assert.deepEqual(game, live);
  assert.equal(gameView(game, game.players[2].id).replay, undefined);
});

test("history binds both sides of an elimination to IDs through renames and username reuse", () => {
  const game = newGame(["one", "two", "three"].map(id => ({ id, name: "Old" + id })), 0);
  const [actor, victim, next] = game.players;
  const to = territories[0].adjacent[0];
  game.phase = "attack";
  game.board.forEach(tile => { tile.owner = 2; });
  game.board[0] = { owner: 0, armies: 500 };
  game.board[to] = { owner: 1, armies: 1 };
  play(game, actor.id, { type: "attack", from: 0, to, auto: true, dice: 3 }, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(game.log.at(-1))), {
    userId: actor.id, seat: 0, action: "eliminated", target: { userId: victim.id, seat: 1 },
  });
  assert.ok(!JSON.stringify(game.log).includes("Old"));
  next.name = actor.name;
  actor.name = "NewAttacker";
  victim.name = "NewDefender";
  const view = gameView(game, next.id);
  assert.equal(view.log[0], "NewAttacker goes first.");
  assert.equal(view.log.at(-1), "NewAttacker eliminated NewDefender.");
  assert.ok(!JSON.stringify(view).includes('"userId"'));
  removeDeletedPlayers(game, [next.id], 0);
  assert.equal(gameView(game, actor.id).log.at(-1), "NewAttacker won the game.");
  assert.ok(gameView(game, actor.id).log.some(line => line.startsWith(`${next.name} was eliminated`)));
});

test("legacy practice playback changes actual army counts and colors without touching live holdings", () => {
  const game = newPracticeGame(users[0], 0);
  const [gold, teal] = game.players;
  game.turn = 1;
  game.log = [`${gold.name} goes first.`, `${gold.name} started their turn.`,
    `${gold.name} deployed 7 to Afghanistan.`, `${gold.name} finished deploying.`,
    `${gold.name} attacked Middle East from Afghanistan. Attacker lost 43 · Defender lost 50 · Dice were fair`,
    `${gold.name} captured Middle East.`, `${gold.name} moved 13 armies into Middle East.`,
    `${gold.name} finished attacking.`, `${gold.name} ended their turn.`, `${teal.name} is up.`];
  const from = 29, to = 30;
  game.board[from] = { owner: 0, armies: 1 };
  game.board[to] = { owner: 0, armies: 13 };
  const saved = structuredClone(game);
  const { board, steps } = gameView(game, teal.id).replay!;
  assert.ok(steps.every(s => !s.legacy));
  let frame = board;
  const counts = steps.map(step => {
    frame = applyStep(frame, step);
    return [frame[from].armies, frame[to].armies, frame[to].owner];
  });
  assert.deepEqual(counts.slice(0, 6), [[50, 50, 1], [57, 50, 1], [57, 50, 1], [14, 0, 1], [14, 0, 0], [1, 13, 0]]);
  assert.deepEqual(frame, saved.board);
  assert.deepEqual(game, saved);
});

test("older dice and fortification counts flow into newly recorded turns", () => {
  const game = newGame(users, 0);
  const [a, b, c] = game.players;
  game.turn = 1;
  game.log = [`${a.name} goes first.`, `${a.name} deployed 3 to Alberta.`,
    `${a.name} attacked Alaska from Alberta (6, 6, 2 vs 2). Losses: 0 attacking, 1 defending.`,
    `${a.name} captured Alaska.`, `${a.name} moved 5 armies into Alaska.`,
    `${a.name} finished attacking.`, `${a.name} moved 4 armies to Alberta.`, `${b.name} is up.`];
  game.board[0] = { owner: 0, armies: 1 };
  game.board[1] = { owner: 0, armies: 5 };
  game.board[2].owner = 1;
  takeTurn(game);
  const { board, steps } = gameView(game, c.id).replay!;
  assert.equal(board[0].armies, 1);
  assert.equal(board[1].armies, 3);
  assert.deepEqual(steps[3].changes.map(h => h.armies), [1, 5]);
  assert.deepEqual(steps[5].changes.map(h => h.armies), [1, 5]);
  assert.deepEqual(steps[5].active, [0, 1]);
  assert.deepEqual(steps.reduce(applyStep, board), game.board);
});
