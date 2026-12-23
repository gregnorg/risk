import assert from "node:assert/strict";
import { test } from "node:test";
import { attackLuck } from "../lib/attack-luck.ts";
import { advanceCapture, advanceCompletedDeployment, advanceExpired, gameView, newGame, play, reinforcement, removeDeletedPlayers, tradeValue, validSet } from "../lib/conquest.ts";
import { connections, fortifySources, regions, territories, waterCrossings } from "../lib/world.ts";

const hour = 3_600_000;
const users = Array.from({ length: 6 }, (_, i) => ({ id: `user-${i}`, name: `Player ${i}` }));
const setup = () => newGame(users.slice(0, 2), 0);

test("a connected 42-territory board has the agreed region sizes and even allocations", () => {
  assert.deepEqual(regions.map((_, id) => territories.filter((t) => t.region === id).length), [9, 4, 7, 6, 12, 4]);
  assert.equal(connections.length, 83);
  assert.equal(new Set(connections.map(([a, b]) => [Math.min(a, b), Math.max(a, b)].join("-"))).size, connections.length);
  const visited = new Set([0]);
  for (const id of visited) for (const neighbor of territories[id].adjacent) visited.add(neighbor);
  assert.equal(visited.size, 42);
  for (let size = 2; size <= 6; size++) {
    const game = newGame(users.slice(0, size), 0);
    assert.equal(game.board.filter((tile) => tile.owner === null).length, 42 % size);
    assert.ok(game.board.every((tile) => tile.armies === 3));
    for (const i of game.players.keys()) {
      assert.equal(game.board.filter((tile) => tile.owner === i).length, Math.floor(42 / size));
    }
  }
});

test("classic islands, continent assignments, and intercontinental routes are playable", () => {
  const atlanticRoutes = connections.filter(([a, b]) =>
    regions[territories[a].region].name === "Southern America" && regions[territories[b].region].name === "Africa");
  const australiaRoutes = connections.filter(([a, b]) =>
    territories[a].region !== territories[b].region &&
    [a, b].some((id) => regions[territories[id].region].name === "Oceania"));
  assert.deepEqual(atlanticRoutes.map((route) => route.map((id) => territories[id].name)), [["Brazil", "North Africa"]]);
  assert.deepEqual(australiaRoutes.map((route) => route.map((id) => territories[id].name)), [["Siam", "Indonesia"]]);

  const greenland = territories[5];
  assert.equal(greenland.name, "Greenland");
  assert.ok(greenland.island);
  assert.deepEqual(greenland.adjacent.map((id) => territories[id].name).sort(),
    ["Iceland", "Northwest Territory", "Ontario", "Quebec"]);

  const britain = territories[17];
  assert.equal(britain.name, "Great Britain");
  assert.ok(britain.island);
  assert.deepEqual(britain.adjacent.map((id) => territories[id].name).sort(),
    ["Iceland", "Northern Europe", "Scandinavia", "Western Europe"]);

  const ural = territories[25];
  assert.equal(ural.name, "Ural");
  assert.equal(regions[ural.region].name, "Asia");
  assert.deepEqual(ural.adjacent.map((id) => territories[id].name).sort(),
    ["Afghanistan", "China", "Siberia", "Ukraine"]);
});

test("map crossings and borders match playable routes and corners are unambiguous", () => {
  const edges = new Map<string, number[]>();
  const corners = new Map<string, number>();
  for (const { id, shape } of territories) {
    const vertices = shape.split(" ");
    assert.equal(new Set(vertices).size, vertices.length);
    for (const [index, vertex] of vertices.entries()) {
      corners.set(vertex, (corners.get(vertex) ?? 0) + 1);
      assert.ok(corners.get(vertex)! <= 3, `Too many territories at ${vertex}`);
      const edge = [vertex, vertices[(index + 1) % vertices.length]].sort().join(" ");
      const owners = edges.get(edge) ?? [];
      owners.push(id);
      assert.ok(owners.length <= 2, `Too many territories along ${edge}`);
      edges.set(edge, owners);
    }
  }

  const drawnRoutes = new Set([...edges.values()].filter((owners) => owners.length === 2)
    .map((owners) => owners.join("-")));
  assert.ok(drawnRoutes.has("20-30"), "Egypt and the Middle East share a land border");

  const coastEdges = [...edges].filter(([, owners]) => owners.length === 1);
  const onCoast = (point: string, territory: number) => {
    const [x, y] = point.split(",").map(Number);
    return coastEdges.some(([edge, [owner]]) => {
      if (owner !== territory) return false;
      const [[ax, ay], [bx, by]] = edge.split(" ").map((vertex) => vertex.split(",").map(Number));
      const cross = (x - ax) * (by - ay) - (y - ay) * (bx - ax);
      return Math.abs(cross) < 1e-6 &&
        x >= Math.min(ax, bx) && x <= Math.max(ax, bx) &&
        y >= Math.min(ay, by) && y <= Math.max(ay, by);
    });
  };

  for (const [a, b, ...legs] of waterCrossings) {
    const key = `${a}-${b}`;
    assert.ok(!drawnRoutes.has(key), `Duplicate route ${key}`);
    assert.ok(onCoast(legs[0].split(" ")[0], a), `Route ${key} must start on its coast`);
    assert.ok(onCoast(legs.at(-1)!.split(" ").at(-1)!, b), `Route ${key} must end on its coast`);
    drawnRoutes.add(key);
  }
  assert.deepEqual(drawnRoutes, new Set(connections.map((route) => route.join("-"))));
});

test("starting at the last moment gives a full hour and forfeits unused armies on timeout", () => {
  const game = setup();
  game.players[0].misses = 2;
  const startedAt = 48 * hour - 1;
  play(game, game.players[0].id, { type: "start" }, startedAt);
  assert.equal(game.players[0].misses, 0);
  assert.equal(game.deadline, startedAt + hour);
  const to = game.board.findIndex((tile) => tile.owner === 0);
  play(game, game.players[0].id, { type: "deploy", to, count: 1 }, startedAt);
  assert.equal(advanceExpired(game, startedAt + hour - 1), false);
  assert.equal(advanceExpired(game, startedAt + hour), true);
  assert.equal(game.board[to].armies, 4);
  assert.equal(game.board.reduce((sum, tile) => sum + tile.armies, 0), 127);
  assert.equal(game.troops, 0);
  assert.equal(game.deadline, startedAt + 49 * hour);
});

test("deploying the last available army immediately opens the attack phase", () => {
  const game = setup();
  const player = game.players[0];
  const to = game.board.findIndex(({ owner }) => owner === 0);
  play(game, player.id, { type: "start" }, 0);
  play(game, player.id, { type: "deploy", to, count: 1 }, 0);
  assert.equal(game.phase, "deploy");
  play(game, player.id, { type: "deploy", to, count: game.troops }, 0);
  assert.equal(game.troops, 0);
  assert.equal(game.phase, "attack");
  assert.match(gameView(game, undefined).log.at(-1)!, /finished deploying/);
});

test("saved games with no armies left to deploy can advance once", () => {
  const game = setup();
  game.phase = "deploy";
  assert.equal(advanceCompletedDeployment(game), true);
  assert.equal(game.phase, "attack");
  assert.equal(advanceCompletedDeployment(game), false);
});

test("misses deploy armies, then neutralize holdings and discard the hand on the third consecutive miss", () => {
  const game = setup();
  const original = game.board.flatMap(({ owner }, id) => owner === 0 ? [id] : []);
  const hand = game.deck.splice(0, 2);
  game.players[0].cards = hand.slice();
  const first = reinforcement(game);
  advanceExpired(game, game.deadline);
  assert.equal(original.reduce((total, id) => total + game.board[id].armies, 0), original.length * 3 + first);
  for (let i = 0; i < 4; i++) advanceExpired(game, game.deadline);
  assert.equal(game.players[0].out, true);
  assert.ok(original.every((id) => game.board[id].owner === null));
  assert.deepEqual(game.players[0].cards, []);
  assert.deepEqual(game.discard, hand);
  assert.equal(game.turn, 1);
  assert.equal(game.phase, "finished");
  assert.equal(game.winner, 1);
  assert.equal(advanceExpired(game, game.deadline), false);
  assert.equal(game.players[1].misses, 2);
});

test("expired occupation moves the minimum, preserves the conquest, and draws from reshuffled discards", () => {
  const game = setup();
  const from = 0;
  const to = territories[from].adjacent[0];
  game.phase = "attack";
  game.board[from] = { owner: 0, armies: 7 };
  game.board[to] = { owner: 0, armies: 0 };
  game.occupation = { from, to, minimum: 3 };
  game.captured = true;
  game.deck = [];
  game.discard = [to];
  advanceExpired(game, game.deadline);
  assert.equal(game.board[from].armies, 4);
  assert.equal(game.board[to].armies, 3);
  assert.deepEqual(game.players[0].cards, [to]);
  assert.deepEqual(game.discard, []);
  assert.equal(game.turn, 1);
});

test("mandatory card sets grant escalating armies and one eligible territory bonus", () => {
  const game = setup();
  game.players[0].cards = [0, 1, 2, 3, 4];
  game.board[0].owner = 0;
  assert.ok(validSet([0, 3, 6]));
  assert.ok(validSet([1, 42, 43]));
  assert.equal(validSet([0, 3, 1]), false);
  assert.equal(tradeValue(6), 20);
  play(game, game.players[0].id, { type: "start" }, 0);
  assert.throws(() => play(game, game.players[0].id, { type: "deploy", to: 0, count: 1 }, 0), /trade/i);
  const troops = game.troops;
  play(game, game.players[0].id, { type: "trade", cards: [0, 1, 2], bonus: 0 }, 0);
  assert.equal(game.troops, troops + 4);
  assert.equal(game.board[0].armies, 5);
  assert.deepEqual(game.players[0].cards, [3, 4]);
});

test("spectators and opponents receive card counts with only their own hand revealed", () => {
  const game = setup();
  game.players[0].cards = [1, 2];
  game.players[1].cards = [4];
  const publicView = gameView(game, undefined);
  assert.deepEqual(publicView.players.map((player) => player.count), [2, 1]);
  assert.deepEqual(publicView.players.map((player) => player.nextArmies), [reinforcement(game, 0), reinforcement(game, 1)]);
  assert.deepEqual(publicView.hand, []);
  assert.deepEqual(gameView(game, game.players[1].id).hand.map((card) => card.id), [4]);
  assert.equal("deck" in publicView, false);
  assert.equal("discard" in publicView, false);
});

test("attack luck uses the dice matchup and aggregates all rounds from the attacker's perspective", () => {
  const luck = attackLuck();
  luck.addRoll(3, 2);
  assert.deepEqual([0, 1, 2].map(n => luck.rating(n)), ["unlucky", "fair", "lucky"]);
  luck.addRoll(3, 2);
  luck.addRoll(3, 2);
  assert.deepEqual([0, 2, 3, 5, 6].map(n => luck.rating(n)),
    ["very unlucky", "unlucky", "fair", "lucky", "very lucky"]);
  const underdog = attackLuck();
  underdog.addRoll(1, 2);
  assert.equal(underdog.rating(0), "fair");
  assert.equal(underdog.rating(1), "very lucky");
  const mixed = attackLuck();
  mixed.addRoll(3, 2);
  mixed.addRoll(3, 1);
  assert.equal(mixed.rating(2), "fair");
});

test("manual attack shows the actual losses until the attack phase ends", () => {
  const game = setup();
  const from = 0;
  const to = territories[from].adjacent[0];
  game.board[from] = { owner: 0, armies: 4 };
  game.board[to] = { owner: 1, armies: 3 };
  game.phase = "attack";
  const id = game.players[0].id;
  play(game, id, { type: "attack", from, to, dice: 3, auto: false }, 0);
  const defeated = 3 - game.board[to].armies;
  assert.deepEqual(gameView(game, id).lastAttack, {
    logIndex: 1,
    lost: 4 - game.board[from].armies, defeated, luck: ["unlucky", "fair", "lucky"][defeated],
  });
  const rolls = game.turnRolls![1];
  assert.equal(rolls.length, 1);
  assert.equal(rolls[0].attacker.length, 3);
  assert.equal(rolls[0].defender.length, 2);
  const summary = gameView(game, id).log[1];
  assert.ok(summary.endsWith(`Attacker lost ${2 - defeated} · Defender lost ${defeated} · Dice were ${game.lastAttack!.luck}`));
  assert.ok(!summary.includes(" vs "));
  play(game, id, { type: "attack", from, to, dice: 1, auto: false }, 0);
  assert.deepEqual(game.turnRolls![1], rolls);
  assert.equal(game.turnRolls![2][0].attacker.length, 1);
  const expired = structuredClone(game);
  advanceExpired(expired, expired.deadline);
  assert.equal(expired.turnRolls, undefined);
  if (game.occupation) play(game, id, { type: "occupy", count: 1 }, 0);
  play(game, id, { type: "done-attacking" }, 0);
  assert.equal(gameView(game, id).lastAttack, undefined);
  assert.equal(Object.keys(gameView(game, id).turnRolls!).length, 2);
  play(game, id, { type: "end" }, 0);
  assert.equal(game.turnRolls, undefined);
  assert.equal(gameView(game, id).log[1], summary);
});

test("long auto attacks retain every die in comparison order and match total casualties", () => {
  const game = setup();
  const from = 0;
  const to = territories[from].adjacent[0];
  game.phase = "attack";
  game.board[from] = { owner: 0, armies: 300 };
  game.board[to] = { owner: 1, armies: 200 };
  play(game, game.players[0].id, { type: "attack", from, to, dice: 3, auto: true }, 0);
  const rounds = gameView(game, game.players[0].id).turnRolls![1];
  assert.ok(rounds.length >= 100);
  let lost = 0;
  let defeated = 0;
  for (const { attacker, defender } of rounds) {
    assert.equal(attacker.length, 3);
    assert.equal(defender.length, Math.min(2, 200 - defeated));
    for (const dice of [attacker, defender]) {
      assert.ok(dice.every((die, i) => die >= 1 && die <= 6 && (!i || die <= dice[i - 1])));
    }
    defender.forEach((die, i) => { if (attacker[i] > die) defeated++; else lost++; });
  }
  assert.equal(game.lastAttack?.lost, lost);
  assert.equal(game.lastAttack?.defeated, defeated);
  assert.equal(game.board[from].armies, 300 - lost);
  assert.equal(game.board[to].armies, 200 - defeated);
});

test("auto attack stops at capture, then elimination forces a trade before further action", () => {
  const game = newGame(users.slice(0, 3), 0);
  const from = 0;
  const to = territories[from].adjacent[0];
  game.board.forEach((tile) => { tile.owner = 0; });
  game.board[from].armies = 500;
  game.board[to] = { owner: 1, armies: 1 };
  const remaining = game.board.findIndex((_, id) => id !== from && id !== to);
  game.board[remaining].owner = 2;
  game.players[0].cards = [0, 1, 2];
  game.players[1].cards = [3, 4];
  game.phase = "attack";
  assert.throws(() => play(game, game.players[1].id, { type: "attack", from, to, dice: 3, auto: true }, 0), /cannot act/);
  play(game, game.players[0].id, { type: "attack", from, to, dice: 3, auto: true }, 0);
  assert.deepEqual(game.occupation, { from, to, minimum: 3 });
  assert.equal(game.lastAttack?.lost, 500 - game.board[from].armies);
  assert.equal(game.lastAttack?.defeated, 1);
  assert.equal(game.players[1].out, true);
  assert.deepEqual(game.players[0].cards, [0, 1, 2, 3, 4]);
  const id = game.players[0].id;
  assert.equal(gameView(game, id).phase, "attack");
  const trade = { type: "trade" as const, cards: [0, 1, 2], bonus: 0 };
  assert.throws(() => play(game, id, trade, 0), /captured territory/);
  // Earlier saves entered deployment before the player moved in.
  const saved = structuredClone(game);
  saved.phase = "deploy";
  assert.equal(advanceCapture(saved), true);
  assert.equal(gameView(saved, id).phase, "attack");
  play(saved, id, { type: "occupy", count: 3 }, 0);
  play(saved, id, trade, 0);
  assert.equal(saved.troops, 4);
  play(game, game.players[0].id, { type: "occupy", count: 3 }, 0);
  assert.equal(game.board[to].armies, 3);
  assert.equal(advanceCompletedDeployment(game), false);
  assert.throws(() => play(game, game.players[0].id, { type: "done-deploying" }, 0), /trade/i);
  assert.equal(gameView(game, id).phase, "deploy");
  play(game, id, trade, 0);
  play(game, id, { type: "deploy", to: from, count: 4 }, 0);
  assert.equal(gameView(game, id).phase, "attack");
});

test("six cards after elimination allow stopping after one trade or trading both sets", () => {
  const game = newGame(users.slice(0, 3), 0);
  const id = game.players[0].id;
  const to = territories[0].adjacent[0];
  game.board.forEach(tile => { tile.owner = 0; });
  game.board[0].armies = 500;
  game.board[to] = { owner: 1, armies: 1 };
  game.board[41].owner = 2;
  game.players[0].cards = [0, 1, 2];
  game.players[1].cards = [3, 4, 5];
  game.phase = "attack";
  play(game, id, { type: "attack", from: 0, to, dice: 3, auto: true }, 0);
  play(game, id, { type: "occupy", count: 3 }, 0);
  assert.equal(game.players[0].cards.length, 6);
  assert.throws(() => play(game, id, { type: "deploy", to: 0, count: 1 }, 0), /trade/i);
  play(game, id, { type: "trade", cards: [0, 1, 2], bonus: 0 }, 0);
  assert.equal(gameView(game, id).hasTradeSet, true);
  assert.equal(gameView(game, id).trade, 6);
  assert.equal(gameView(game, undefined).hasTradeSet, false);
  const stop = structuredClone(game);
  play(stop, id, { type: "deploy", to: 0, count: 4 }, 0);
  assert.equal(stop.phase, "attack");
  assert.deepEqual(stop.players[0].cards, [3, 4, 5]);
  play(game, id, { type: "trade", cards: [3, 4, 5], bonus: 3 }, 0);
  assert.equal(game.troops, 10);
  assert.equal(gameView(game, id).hasTradeSet, false);
  play(game, id, { type: "deploy", to: 0, count: 10 }, 0);
  assert.equal(gameView(game, id).phase, "attack");
});

test("optional trades require a valid set among the remaining cards", () => {
  const game = setup();
  const player = game.players[0];
  player.cards = [0, 3, 1, 4];
  assert.equal(gameView(game, player.id).hasTradeSet, false);
  player.cards = [0, 3, 1, 42];
  assert.equal(gameView(game, player.id).hasTradeSet, true);
});

test("eliminating the last opponent wins immediately even with neutral land and five cards", () => {
  const game = setup();
  const id = game.players[0].id;
  const to = territories[0].adjacent[0];
  game.board.forEach((tile) => { tile.owner = 0; });
  game.board[0].armies = 500;
  game.board[to] = { owner: 1, armies: 1 };
  game.board.find((_, i) => i !== 0 && i !== to)!.owner = null;
  game.players[0].cards = game.deck.splice(0, 3);
  game.players[1].cards = game.deck.splice(0, 2);
  game.phase = "attack";
  play(game, id, { type: "attack", from: 0, to, dice: 3, auto: true }, 0);
  assert.equal(game.phase, "finished");
  assert.equal(game.winner, 0);
  assert.equal(game.occupation, null);
  assert.equal(game.board[to].armies, 3);
  assert.equal(game.players[0].cards.length, 5);
  assert.equal(game.trades, 0);
  assert.equal(advanceExpired(game, game.deadline), false);
  assert.throws(() => play(game, id, { type: "start" }, 0), /cannot act/);
});

test("a saved final capture resolves on reload or expiry", () => {
  const game = setup();
  game.phase = "deploy";
  game.players[0].cards = game.deck.splice(0, 5);
  game.players[1].out = true;
  game.board.forEach((tile) => { tile.owner = 0; });
  const to = territories[0].adjacent[0];
  game.board[to].armies = 0;
  game.occupation = { from: 0, to, minimum: 1 };
  const expired = structuredClone(game);
  assert.equal(advanceCapture(game), true);
  assert.equal(advanceCapture(game), false);
  assert.equal(advanceExpired(expired, expired.deadline), true);
  for (const result of [game, expired]) {
    assert.equal(result.phase, "finished");
    assert.equal(result.winner, 0);
    assert.equal(result.occupation, null);
    assert.equal(result.board[to].armies, 1);
  }
});

test("fortification follows a friendly chain and ends the turn after one move", () => {
  const game = setup();
  const from = territories[0];
  const bridge = territories[from.adjacent[0]];
  const to = bridge.adjacent.find((id) => id !== from.id && !from.adjacent.includes(id))!;
  game.board.forEach((tile) => { tile.owner = 1; });
  for (const id of [from.id, bridge.id, to]) game.board[id].owner = 0;
  game.phase = "fortify";
  assert.throws(() => play(game, game.players[0].id, { type: "fortify", from: from.id, to, count: 3 }, 0), /leave one/);
  play(game, game.players[0].id, { type: "fortify", from: from.id, to, count: 2 }, 0);
  assert.equal(game.board[from.id].armies, 1);
  assert.equal(game.board[to].armies, 5);
  assert.equal(game.turn, 1);
  assert.equal(game.phase, "waiting");
});

test("fortify sources need a spare army and a friendly neighbor", () => {
  const game = setup();
  game.phase = "fortify";
  game.board.forEach((holding) => { holding.owner = 1; holding.armies = 3; });
  const origin = territories[0];
  const neighbor = origin.adjacent[0];
  game.board[origin.id].owner = game.turn;
  assert.deepEqual(fortifySources(game), []);
  game.board[neighbor] = { owner: game.turn, armies: 1 };
  assert.deepEqual(fortifySources(game), [origin]);
  game.board[neighbor].armies = 2;
  assert.deepEqual(fortifySources(game), [origin, territories[neighbor]]);
});

test("deleting a noncurrent player preserves the live turn and all army counts", () => {
  const game = newGame(users.slice(0, 3), 0);
  game.phase = "deploy";
  game.troops = 4;
  const original = structuredClone(game.board);
  const deadline = game.deadline;
  const deleted = game.players[1];
  deleted.cards = game.deck.splice(0, 3);
  const cards = [...deleted.cards];
  assert.equal(removeDeletedPlayers(game, [deleted.id], 50), true);
  assert.equal(deleted.out, true);
  assert.deepEqual(deleted.cards, []);
  assert.deepEqual(game.discard, cards);
  assert.deepEqual(game.board, original.map(tile => tile.owner === 1 ? { ...tile, owner: null } : tile));
  assert.equal(game.deadline, deadline);
  assert.equal(game.turn, 0);
  assert.equal(game.troops, 4);
  assert.equal(game.phase, "deploy");
  assert.equal(removeDeletedPlayers(game, [deleted.id], 100), false);
  game.phase = "finished";
  assert.equal(removeDeletedPlayers(game, [game.players[0].id], 100), false);
});

test("deletion resolves pending occupation and skips all deleted players without drawing a card", () => {
  const game = newGame(users.slice(0, 3), 0);
  const to = territories[0].adjacent[0];
  game.phase = "attack";
  game.board[0] = { owner: 0, armies: 7 };
  game.board[to] = { owner: 0, armies: 0 };
  game.occupation = { from: 0, to, minimum: 3 };
  game.captured = true;
  const deckSize = game.deck.length;
  removeDeletedPlayers(game, game.players.slice(0, 2).map(p => p.id), 100);
  assert.equal(game.occupation, null);
  assert.deepEqual(game.board[0], { owner: null, armies: 4 });
  assert.deepEqual(game.board[to], { owner: null, armies: 3 });
  assert.equal(game.deck.length, deckSize);
  assert.equal(game.turn, 2);
  assert.equal(game.roundTurn, 0);
  assert.equal(game.phase, "finished");
  assert.equal(game.winner, 2);
});

test("deleting the last opponent during deployment ends the game without another action", () => {
  const game = setup();
  game.phase = "deploy";
  game.troops = 7;
  assert.ok(removeDeletedPlayers(game, [game.players[1].id], 100));
  assert.equal(game.phase, "finished");
  assert.equal(game.winner, 0);
  assert.equal(game.troops, 0);
  assert.equal(removeDeletedPlayers(game, [game.players[1].id], 200), false);
});

test("deleting all players together leaves no winner", () => {
  const game = setup();
  removeDeletedPlayers(game, game.players.map(p => p.id), 200);
  assert.equal(game.phase, "finished");
  assert.equal(game.winner, null);
});

test("color cards sort without changing the hand and all colors share escalating payouts", () => {
  const game = setup();
  const player = game.players[0];
  player.cards = [43, 2, 1, 0, 42];
  const view = gameView(game, player.id);
  assert.deepEqual(view.hand.map(card => card.symbol), ["Red", "Green", "Blue", "Wild", "Wild"]);
  assert.deepEqual(player.cards, [43, 2, 1, 0, 42]);
  assert.equal(validSet([0, 1, 2]), true);
  assert.equal(validSet([0, 1, 42]), true);
  assert.equal(validSet([2, 5, 43]), true);
  assert.equal(validSet([1, 4, 2]), false);
  for (const color of [0, 1, 2]) {
    const cards = [color, color + 3, color + 6];
    player.cards = cards;
    game.phase = "deploy";
    game.trades = 4;
    game.troops = 0;
    const bonus = cards.find(id => game.board[id].owner === game.turn) ?? -1;
    play(game, player.id, { type: "trade", cards, bonus }, 0);
    assert.equal(game.troops, 12);
    assert.equal(gameView(game, player.id).trade, 15);
  }
});
