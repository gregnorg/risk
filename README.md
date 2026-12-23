# WarTable

WarTable is a browser game for 2–6 players on an original, 42-territory world map. Sign up, choose opponents by username, and start playing immediately. Public games are available to visitors without an account.

## Run with Docker Compose

1. Copy `.env.compose.example` to `.env` if you do not already have a local configuration. Set `POSTGRES_PASSWORD` and `BETTER_AUTH_SECRET` to independent values generated with `openssl rand -hex 32`.
2. Run `docker compose up --build --detach --wait`.
3. Open [http://localhost:3000](http://localhost:3000). Create two accounts and select **Start a game**.

Compose provisions PostgreSQL and runs a one-shot initialization service before exposing the app. The new database uses the `atlas_data` volume. Accounts and games start fresh, and the previous volume is preserved. `docker compose down` stops the stack and preserves the new database.

Set `PUBLIC_SITE_URL` to the site's public HTTPS origin behind a reverse proxy. The inbound port defaults to loopback. Timers continue to run when no one has the site open.

To deploy an update, run `docker compose up --build --detach --wait` from the production checkout. Compose builds the image, recreates services as needed, and waits for the health checks. The database volume persists across updates.

## Email

Set `RESEND_API_KEY` in the untracked `.env` file. The example sender is `WarTable <noreply@updates.shoveactually.com>`. Verify the sending domain in Resend or set `RESEND_FROM_EMAIL` to an address on your verified domain. Recreate the app container after changing these settings.

- A win sends a separate message to each participant, including players eliminated earlier.
- Elimination by capture or three missed turns emails the eliminated player. A final elimination and win share one message for that player.
- A player who has yet to start gets one reminder when 24 hours remain in the 48-hour start window.
- Password resets send immediately on request. Reset links expire after one hour.

Game results are queued with the saved move. The maintenance job checks for messages and due reminders every 15 seconds. Failed result deliveries retry with increasing delays. Successful deliveries are removed from the queue.

## Cloudflare Tunnel

1. In Cloudflare, create a remotely managed tunnel and add a published application route for `risk.shoveactually.com` with service URL `http://app:3000`. The connector reaches the app by its Compose service name on the shared Docker network.
2. In the production checkout's `.env`, set `PUBLIC_SITE_URL=https://risk.shoveactually.com`, `COMPOSE_PROFILES=tunnel`, and `CLOUDFLARE_TUNNEL_TOKEN` to the token from Cloudflare. Keep the token in the local `.env` file.
3. Run the standard Compose deployment command above. Check that Cloudflare shows the connector as healthy, then open `https://risk.shoveactually.com` and test sign-in.

The tunnel uses outbound connections. The host port can stay on its default loopback binding. If an existing host-native connector uses the same tunnel, use a dedicated tunnel for the Compose connector or take the host-native connector out of service when switching the route to `http://app:3000`.

## Rules

- Players receive equal numbers of randomly assigned territories. Leftovers are neutral. Every territory starts with three armies.
- A player has 48 hours to start their turn, then a full hour to finish. One reminder is due after 24 hours if the turn has not started.
- Between turns, any remaining player can choose **Replay** to watch the actions since their last turn at half a second per action. Each replay runs from start to finish, then returns to the live board. Replay leaves the start deadline unchanged. Older actions marked **Partial history** have incomplete records.
- Tap the sidebar scoreboard to open full player stats. The four columns show countries, armies, cards, and expected reinforcements in turn order. The gold trade value shows the next set bonus.
- Missing the start deadline deploys armies randomly and ends the turn. The third consecutive miss removes the player, neutralizes their armies, and discards their hand. Starting a turn resets the miss count.
- Players deploy armies, then attack adjacent territories. Auto attack rolls three dice until it takes the territory or the attacker can no longer roll three. A capture requires moving at least the number of winning attack dice into the territory, with at least one army left behind.
- The map rates the latest attack from the attacker’s perspective. Auto attack gets one rating across all rolls. Each dice matchup contributes its expected defender losses and variance. The score is actual defender losses minus expected losses, divided by the square root of the summed variances. Scores less than 0.6 from zero are fair. At 0.6 or more, positive scores are lucky and negative scores are unlucky. At 1.65 or more in either direction, the rating becomes very lucky or very unlucky.
- **Show dice** opens a scrollable breakdown of each round. Game history keeps the losses and luck rating for each attack. Its **Show dice** links remain available until the next turn begins.
- One optional fortification moves armies along a friendly path and ends the turn. Capturing territory earns one card at the end of a non-winning turn, including on an active-turn timeout. An active-turn timeout forfeits unused reinforcements and completes any pending occupation with the minimum move.
- Trade three cards of one color or one each of red, green, and blue. Wild cards can substitute for any color. Bold cards match territories you own. Choose one matching territory in the set for two extra armies if eligible.
- Card set values escalate globally regardless of color (4, 6, 8, 10, 12, 15, then five more each time). Players must trade until they hold fewer than five cards. They may then trade additional valid sets or choose **Done trading** and deploy all earned armies before attacking. Eliminating an opponent transfers their hand. Move armies into the captured territory before trading. The last remaining player wins immediately, even if neutral territories remain or the last opponent was removed for missed turns or account deletion. The minimum armies move in automatically and no trade is required.

## Checks

Use Node.js 24. Run `npm ci`, `npm test`, `npm run lint`, and `npm run build`. The Compose build compiles the app with a temporary Better Auth secret and reads actual credentials from the runtime environment.

Run the email integration test separately with `EMAIL_TEST_DATABASE_URL` pointing to an empty disposable PostgreSQL database and `node --test --test-isolation=none tests/game-email.test.ts`. It mocks outbound email.
