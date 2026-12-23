import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { admin, username } from "better-auth/plugins";
import { hostname, networkInterfaces } from "node:os";
import { Resend } from "resend";
import { reconcileDeletedPlayers } from "./conquest-store.ts";
import { pool } from "./db.ts";

const port = process.env.PORT ?? "3000";
const localHosts = new Set([
  `localhost:${port}`,
  `127.0.0.1:${port}`,
  `[::1]:${port}`,
  `${hostname()}:${port}`,
  `${hostname()}.local:${port}`,
]);

for (const addresses of Object.values(networkInterfaces())) {
  for (const address of addresses ?? []) {
    const host = address.family === "IPv6" ? `[${address.address}]` : address.address;
    localHosts.add(`${host}:${port}`);
  }
}

async function sendAccountEmail(to: string, subject: string, text: string, html?: string) {
  const { RESEND_API_KEY: key, RESEND_FROM_EMAIL: from } = process.env;
  if (!key || !from) throw new Error("Account email is not configured.");
  const response = await new Resend(key).emails.send({ from, to, subject, text, html });
  if (response.error) throw new Error(response.error.message);
}

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL || process.env.PUBLIC_SITE_URL || {
    allowedHosts: [...localHosts],
    protocol: process.env.NODE_ENV === "production" ? "https" : "http",
  },
  database: pool,
  user: {
    changeEmail: { enabled: true },
    deleteUser: {
      enabled: true,
      afterDelete: async () => {
        // Maintenance retries if the account is gone but game cleanup was interrupted.
        await reconcileDeletedPlayers().catch(error => console.error("Game cleanup pending", error));
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async ctx => {
      // Require password verification even for a freshly signed-in session.
      if (ctx.path === "/delete-user" && !ctx.body?.password) {
        throw new APIError("BAD_REQUEST", { message: "Enter your current password." });
      }
    }),
  },
  emailVerification: {
    sendOnSignUp: false,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAccountEmail(user.email, "Verify your WarTable email address",
        `Confirm this email address for WarTable by opening the link below.\n\n${url}\n\nIf you didn't request this, ignore this email.`);
    },
  },
  databaseHooks: {
    user: {
      update: {
        after: async user => {
          // Keep a display name per seat, including finished games and both
          // practice colors. It remains available after account deletion.
          const displayName = `u.username || CASE WHEN g.state->>'practice' = 'true'
            THEN CASE WHEN n = 1 THEN ' (Gold)' ELSE ' (Teal)' END ELSE '' END`;
          await pool.query(`
            UPDATE conquest_game g
            SET state = jsonb_set(g.state, '{players}', (
              SELECT jsonb_agg(CASE WHEN player->>'id' = u.id THEN
                jsonb_set(player, '{name}', to_jsonb(${displayName}))
                ELSE player END ORDER BY n)
              FROM jsonb_array_elements(g.state->'players') WITH ORDINALITY AS roster(player,n)
            )), revision = g.revision + 1
            FROM "user" u
            WHERE u.id = $1 AND u.username IS NOT NULL AND EXISTS (
              SELECT FROM jsonb_array_elements(g.state->'players') WITH ORDINALITY AS roster(player,n)
              WHERE player->>'id' = u.id AND player->>'name' IS DISTINCT FROM (${displayName})
            )`, [user.id]);
        },
      },
      create: {
        before: async () => {
          const result = await pool.query<{ count: number }>(
            `SELECT count(*)::int AS count FROM "user"`,
          );
          if (result.rows[0].count >= 50) {
            throw new APIError("BAD_REQUEST", {
              message: "WarTable has reached its 50-player limit.",
            });
          }
        },
      },
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendAccountEmail(user.email, "Reset your WarTable password",
        `Reset your WarTable password using this link:\n\n${url}\n\nThis link expires in one hour. If you did not request it, you can ignore this email.`,
        `<p>Reset your WarTable password using the link below.</p><p><a href="${url}">Reset password</a></p><p>This link expires in one hour. If you did not request it, you can ignore this email.</p>`);
    },
  },
  rateLimit: {
    enabled: process.env.NODE_ENV === "production",
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-up/email": { window: 60, max: 5 },
      "/delete-user": { window: 300, max: 5 },
      "/change-email": { window: 300, max: 3 },
      "/send-verification-email": { window: 300, max: 3 },
      "/request-password-reset": { window: 300, max: 3 },
      "/reset-password": { window: 300, max: 5 },
    },
  },
  advanced: {
    ipAddress: {
      ipAddressHeaders: ["cf-connecting-ip"],
    },
  },
  plugins: [
    username({
      minUsernameLength: 3,
      maxUsernameLength: 24,
      usernameNormalization: false,
    }),
    admin(),
  ],
});
