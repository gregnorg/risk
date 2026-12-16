import { createECDH, createHmac, ECDH } from "node:crypto";
import webPush, { type PushSubscription } from "web-push";
import { pool } from "./db.ts";
import { withTransaction } from "./transaction.ts";
import { subscriptionTurnsQuery } from "./turn-count.ts";

export function turnPushKeys() {
  const secret = process.env.BETTER_AUTH_SECRET;
  const url = URL.parse(process.env.PUBLIC_SITE_URL ?? "");
  if (!secret || url?.protocol !== "https:") return null;

  const key = createECDH("prime256v1");
  // Domain-separate this stable deployment key from authentication keys.
  const privateKey = createHmac("sha256", secret).update("wartable-web-push-v1").digest();
  key.setPrivateKey(privateKey);
  return {
    subject: url.origin,
    publicKey: key.getPublicKey().toString("base64url"),
    privateKey: privateKey.toString("base64url"),
  };
}

export function readPushSubscription(value: unknown): PushSubscription | null {
  if (!value || typeof value !== "object" || !("endpoint" in value) || !("keys" in value) ||
      typeof value.endpoint !== "string" || value.endpoint.length > 2048) return null;

  const endpoint = URL.parse(value.endpoint);
  if (!endpoint || endpoint.protocol !== "https:" || endpoint.port || endpoint.username ||
      endpoint.password || !endpoint.hostname.endsWith(".push.apple.com")) return null;

  const { keys } = value;
  if (!keys || typeof keys !== "object" || !("p256dh" in keys) || !("auth" in keys) ||
      typeof keys.p256dh !== "string" || !/^[\w-]{87}$/.test(keys.p256dh) ||
      typeof keys.auth !== "string" || !/^[\w-]{22}$/.test(keys.auth)) return null;

  try {
    ECDH.convertKey(Buffer.from(keys.p256dh, "base64url"), "prime256v1");
  } catch {
    return null;
  }
  return { endpoint: endpoint.href, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

export async function hasTurnSubscription(sessionId: string) {
  const { rowCount } = await pool.query(
    "SELECT 1 FROM turn_push_subscription WHERE session_id = $1", [sessionId],
  );
  return rowCount === 1;
}

export async function saveTurnSubscription(sessionId: string, subscription: PushSubscription) {
  return withTransaction(async (client) => {
    // Serialize simultaneous registration attempts for this signed-in browser.
    const session = await client.query(
      'SELECT 1 FROM "session" WHERE id = $1 AND "expiresAt" > now() FOR UPDATE',
      [sessionId],
    );
    if (!session.rowCount) return false;

    await client.query(
      "DELETE FROM turn_push_subscription WHERE session_id = $1 AND endpoint <> $2",
      [sessionId, subscription.endpoint],
    );
    await client.query(
      `INSERT INTO turn_push_subscription (session_id, endpoint, p256dh, auth, last_count, last_games)
       SELECT s.id, $2, $3, $4, turns.count, turns.games
       FROM "session" s CROSS JOIN LATERAL (${subscriptionTurnsQuery}) turns WHERE s.id = $1
       ON CONFLICT (endpoint) DO UPDATE SET session_id = EXCLUDED.session_id,
         p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, last_count = EXCLUDED.last_count,
         last_games = EXCLUDED.last_games, retry_at = now()`,
      [sessionId, subscription.endpoint, subscription.keys.p256dh, subscription.keys.auth],
    );
    return true;
  });
}

type PendingSubscription = { endpoint: string; p256dh: string; auth: string; count: number; games: number[] };

const pendingPushes = `
  SELECT sub.endpoint, sub.p256dh, sub.auth, turns.count, turns.games
  FROM turn_push_subscription sub
  JOIN "session" s ON s.id = sub.session_id
  CROSS JOIN LATERAL (${subscriptionTurnsQuery}) turns
  WHERE s."expiresAt" > now() AND sub.retry_at <= now() AND
    (turns.count <> sub.last_count OR turns.games <> sub.last_games)`;

function turnPayload(origin: string, count: number) {
  const body = count === 0 ? "You’re caught up." :
    count === 1 ? "It’s your turn in 1 game." : `It’s your turn in ${count} games.`;
  // WebKit moved app_badge from the notification object to the top level.
  // Send both placements because older versions only read the nested one.
  const app_badge = String(count);
  return JSON.stringify({
    web_push: 8030,
    app_badge,
    notification: {
      title: "WarTable", body, tag: "wartable-turns", navigate: `${origin}/games`,
      icon: `${origin}/wartable-192.png`, app_badge,
    },
    // Older iOS versions hand this payload to turn-worker.js.
    count,
  });
}

export async function sendTurnNotifications() {
  const keys = turnPushKeys();
  if (!keys) return;
  const { rows } = await pool.query<{ endpoint: string }>(
    `${pendingPushes} ORDER BY sub.retry_at, sub.endpoint LIMIT 12`,
  );

  for (const { endpoint } of rows) {
    await withTransaction(async (client) => {
      const { rows: [next] } = await client.query<PendingSubscription>(
        `${pendingPushes} AND sub.endpoint = $1 FOR UPDATE OF sub SKIP LOCKED`,
        [endpoint],
      );
      if (!next) return;

      try {
        await webPush.sendNotification(
          { endpoint, keys: { p256dh: next.p256dh, auth: next.auth } },
          turnPayload(keys.subject, next.count),
          { vapidDetails: keys, TTL: 24 * 60 * 60, urgency: "high", topic: "wartable-turns", timeout: 5000 },
        );
      } catch (error) {
        const status = error instanceof webPush.WebPushError ? error.statusCode : undefined;
        if (status === 404 || status === 410) {
          await client.query("DELETE FROM turn_push_subscription WHERE endpoint = $1", [endpoint]);
        } else {
          await client.query(
            "UPDATE turn_push_subscription SET retry_at = now() + interval '1 minute' WHERE endpoint = $1",
            [endpoint],
          );
          console.error("WarTable push delivery failed", status ?? "network or subscription error");
        }
        return;
      }

      await client.query(
        "UPDATE turn_push_subscription SET last_count = $2, last_games = $3, retry_at = now() WHERE endpoint = $1",
        [endpoint, next.count, next.games],
      );
      console.info("WarTable push accepted by provider", { count: next.count });
    });
  }
}
