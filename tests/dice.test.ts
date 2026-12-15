import assert from "node:assert/strict";
import test from "node:test";
import { gameView, newGame, play } from "../lib/conquest.ts";
import { newDiceStats, recordRoll } from "../lib/dice.ts";
import { territories } from "../lib/world.ts";

function rolls(count: number): number[][] {
  if (count === 0) return [[]];
  return rolls(count - 1).flatMap(rest => [1, 2, 3, 4, 5, 6].map(face => [...rest, face].sort((a, b) => b - a)));
}

test("expected wins match exhaustive results with defenders winning ties", () => {
  for (const a of [1, 2, 3]) for (const d of [1, 2]) {
    const stats = newDiceStats(2);
    const attacks = rolls(a);
    const defenses = rolls(d);
    for (const attack of attacks) for (const defense of defenses) {
      const wins = attack.filter((value, i) => value > defense[i]).length;
      recordRoll(stats, 0, 1, attack, defense, wins);
    }
    const { attack } = stats.players[0];
    const { defense } = stats.players[1];
    assert.ok(Math.abs(attack.wins - attack.expected) < 1e-6);
    assert.ok(Math.abs(defense.wins - defense.expected) < 1e-6);
    assert.equal(attack.wins + defense.wins, Math.min(a, d) * 6 ** (a + d));
  }
});

test("auto attacks count every die and assign losses to the right side in older games", () => {
  const game = newGame(["A", "B"].map(id => ({ id, name: id })), 0);
  delete game.diceStats;
  const to = territories[0].adjacent[0];
  game.board[0] = { owner: 0, armies: 50 };
  game.board[to] = { owner: 1, armies: 12 };
  game.phase = "attack";
  play(game, game.players[0].id, { type: "attack", from: 0, to, dice: 3, auto: true }, 1);
  const stats = gameView(game, undefined).diceStats!;
  assert.equal(stats.partial, true);
  const { attack } = stats.players[0];
  const { defense } = stats.players[1];
  assert.equal(attack.wins, 12 - game.board[to].armies);
  assert.equal(defense.wins, 50 - game.board[0].armies);
  assert.equal(attack.comparisons, attack.wins + defense.wins);
  assert.equal(defense.faces.reduce((sum, n) => sum + n), attack.comparisons);
  const count = attack.faces.reduce((sum, n) => sum + n);
  assert.ok(count >= 18 && count % 3 === 0);
  assert.equal(stats.players[1].attack.comparisons, 0);
});

test("manual attacks count unpaired dice and leave neutral defense out of player stats", () => {
  const game = newGame(["A", "B"].map(id => ({ id, name: id })), 0);
  const to = territories[0].adjacent[0];
  game.board[0] = { owner: 0, armies: 4 };
  game.board[to] = { owner: null, armies: 1 };
  game.phase = "attack";
  play(game, game.players[0].id, { type: "attack", from: 0, to, dice: 3, auto: false }, 1);
  const stats = game.diceStats!;
  assert.equal(stats.partial, false);
  const { attack } = stats.players[0];
  assert.equal(attack.faces.reduce((sum, n) => sum + n), 3);
  assert.equal(attack.comparisons, 1);
  assert.equal(attack.wins, Number(game.board[to].owner === 0));
  assert.ok(stats.players.every(player => player.defense.comparisons === 0));
});
