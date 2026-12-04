# WarTable

WarTable is a browser game for 2–6 players on an original, 42-territory world map. Sign up, choose opponents by username, and start playing immediately. Public games are available to visitors without an account.

## Run with Docker Compose

1. Copy `.env.compose.example` to `.env` if you do not already have a local configuration. Set `POSTGRES_PASSWORD` and `BETTER_AUTH_SECRET` to independent values generated with `openssl rand -hex 32`.
2. Run `docker compose up --build --detach --wait`.
3. Open [http://localhost:3000](http://localhost:3000). Create two accounts and select **Start a game**.

Compose provisions PostgreSQL and runs a one-shot initialization service before exposing the app. The new database uses the `atlas_data` volume. Accounts and games start fresh, and the previous volume is preserved. `docker compose down` stops the stack and preserves the new database.

Set `PUBLIC_SITE_URL` to the site's public HTTPS origin behind a reverse proxy. The inbound port defaults to loopback. Configure `RESEND_API_KEY` and `RESEND_FROM_EMAIL` with a verified sender to deliver turn reminders and password resets. Timers continue to run when no one has the site open.

For an existing systemd-managed installation, install the Compose unit in `deploy/wartable.service` with `@@WEBSITE_DIR@@` set to the checkout path and `@@WEBSITE_USER@@` set to the Docker-enabled deployment user, then reload systemd. Build the Compose image before restarting the service. Existing reverse proxy and tunnel configurations can continue to point at the configured local port. Any previously installed timers for the legacy game workers should be retired during the cutover.

## Rules

- Players receive equal numbers of randomly assigned territories. Leftovers are neutral. Every territory starts with three armies.
- A player has 48 hours to start their turn, then a full hour to finish. One reminder is due after 24 hours if the turn has not started.
- Missing the start deadline deploys armies randomly and ends the turn. The third consecutive miss removes the player, neutralizes their armies, and discards their hand. Starting a turn resets the miss count.
- Players deploy armies, then attack adjacent territories. Auto attack rolls three dice until it takes the territory or the attacker can no longer roll three. A capture requires moving at least the number of winning attack dice into the territory, with at least one army left behind.
- One optional fortification moves armies along a friendly path and ends the turn. Capturing any territory earns one card, including on an active-turn timeout. An active-turn timeout forfeits unused reinforcements and completes any pending occupation with the minimum move.
- Card set values escalate globally. Players with five or more cards must trade before continuing. Eliminating an opponent transfers their hand. Conquering every territory wins.

## Checks

Use Node.js 24. Run `npm ci`, `npm test`, `npm run lint`, and `npm run build`. The Compose build compiles the app with a temporary Better Auth secret and reads actual credentials from the runtime environment.
