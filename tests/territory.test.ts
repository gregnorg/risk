import assert from "node:assert/strict";
import test from "node:test";
import { applyTerritoryMove, initialTerritories, territoryFrames, territoryWinner, type TerritoryMove } from "../lib/territory.ts";

test("reinforcement is replayable and hands the next action to the other side", () => {
  const reinforce: TerritoryMove = { type: "territory", order: { kind: "reinforce", to: 2 } };
  const attack: TerritoryMove = { type: "territory", order: { kind: "attack", from: 4, to: 2, units: 2 }, rolls: [6, 1] };
  const frames = territoryFrames([
    { move_number: 1, mark: "X", payload: reinforce },
    { move_number: 2, mark: "O", payload: attack },
  ]);
  assert.deepEqual(frames.map(({ board }) => board[2].units), [3, 5, 3]);
  assert.throws(() => territoryFrames([{ move_number: 1, mark: "O", payload: reinforce }]));
});

test("a raid needs a route and a garrison, ties favor defense, and capturing a fort ends the game", () => {
  const board = initialTerritories();
  const attack = { type: "territory", order: { kind: "attack", from: 2, to: 4, units: 2 }, rolls: [4, 3] } satisfies TerritoryMove;
  assert.equal(applyTerritoryMove(board, "X", attack)[2].units, 2);
  assert.throws(() => applyTerritoryMove(board, "X", { ...attack, order: { ...attack.order, to: 6 } }));
  assert.throws(() => applyTerritoryMove(board, "X", { ...attack, order: { ...attack.order, units: 3 } }));
  board[4] = { owner: "X", units: 4 };
  const won = applyTerritoryMove(board, "X", {
    type: "territory", order: { kind: "attack", from: 4, to: 6, units: 3 }, rolls: [6, 1],
  });
  assert.equal(territoryWinner(won), "X");
  assert.equal(won[4].units, 1);
  assert.equal(won[6].units, 3);
  assert.throws(() => applyTerritoryMove(won, "O", attack));
});
