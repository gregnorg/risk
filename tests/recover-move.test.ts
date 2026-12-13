import assert from "node:assert/strict";
import test from "node:test";
import { sendMove } from "../lib/recover-move.ts";

test("a lost response after a saved attack refreshes without rolling again", async () => {
  let attempts = 0;
  const result = await sendMove(4, async () => {
    attempts++;
    throw new Error("disconnected");
  }, async () => ({ revision: 5, armies: 3 }));
  assert.equal(attempts, 1);
  assert.equal(result.armies, 3);
});

test("an unchanged board allows one retry at the original revision", async () => {
  const attempts: number[] = [];
  const result = await sendMove(4, async (revision) => {
    attempts.push(revision);
    if (attempts.length === 1) throw new Error("disconnected");
    return { revision: 5 };
  }, async () => ({ revision: 4 }));
  assert.deepEqual(attempts, [4, 4]);
  assert.equal(result.revision, 5);
});

test("a failed refresh leaves the move unconfirmed without retrying", async () => {
  let attempts = 0;
  await assert.rejects(sendMove(4, async () => {
    attempts++;
    throw new Error("disconnected");
  }, async () => { throw new Error("offline"); }), /offline/);
  assert.equal(attempts, 1);
});
