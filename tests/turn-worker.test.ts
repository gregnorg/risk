import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

test("a background refresh can only replace the pushed badge with an authenticated count", async () => {
  const script = await readFile(new URL("../public/turn-worker.js", import.meta.url), "utf8");
  for (const [response, expected] of [
    [new Response(null, { status: 401 }), 2],
    [Response.json({ count: 0 }), 0],
    [Response.json({ count: 1 }), 1],
  ] as const) {
    let badge: number | undefined;
    let body = "";
    const handlers: Record<string, (event: unknown) => void> = {};
    runInNewContext(script, {
      AbortSignal,
      fetch: async () => response,
      navigator: {
        clearAppBadge() { badge = 0; },
        setAppBadge(count: number) { badge = count; },
      },
      self: {
        addEventListener(type: string, handler: (event: unknown) => void) { handlers[type] = handler; },
        registration: {
          showNotification(_title: string, options: { body: string }) { body = options.body; },
        },
      },
    });
    let completion: Promise<void> | undefined;
    handlers.push({
      data: { json: () => ({ count: 2 }) },
      waitUntil(work: Promise<void>) { completion = work; },
    });
    await completion;
    assert.equal(badge, expected);
    assert.equal(body, ["You’re caught up.", "It’s your turn in 1 game.", "It’s your turn in 2 games."][expected]);
  }
});
