CREATE TABLE IF NOT EXISTS conquest_game (
  id uuid PRIMARY KEY,
  state jsonb NOT NULL,
  revision integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  deadline timestamptz,
  reminder_at timestamptz
);
CREATE INDEX IF NOT EXISTS conquest_deadline ON conquest_game (deadline) WHERE deadline IS NOT NULL;
CREATE INDEX IF NOT EXISTS conquest_reminder ON conquest_game (reminder_at) WHERE reminder_at IS NOT NULL;

-- Number existing games once in creation order, then let PostgreSQL allocate new numbers.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid = 'conquest_game'::regclass
                 AND attname = 'game_number' AND NOT attisdropped) THEN
    ALTER TABLE conquest_game ADD COLUMN game_number integer;
    WITH numbered AS (
      SELECT id, row_number() OVER (ORDER BY created_at, id) AS num FROM conquest_game
    )
    UPDATE conquest_game g SET game_number = numbered.num FROM numbered WHERE g.id = numbered.id;
    ALTER TABLE conquest_game ALTER COLUMN game_number SET NOT NULL;
    ALTER TABLE conquest_game ALTER COLUMN game_number ADD GENERATED ALWAYS AS IDENTITY;
    PERFORM setval(pg_get_serial_sequence('conquest_game', 'game_number'),
                   COALESCE(max(game_number), 0)::bigint + 1, false) FROM conquest_game;
    ALTER TABLE conquest_game ADD UNIQUE (game_number);
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS conquest_player (
  game_id uuid NOT NULL REFERENCES conquest_game(id),
  user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  PRIMARY KEY (game_id, user_id)
);
CREATE INDEX IF NOT EXISTS conquest_player_user ON conquest_player (user_id);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'conquest_player'::regclass
      AND conname = 'conquest_player_user_id_fkey'
      AND confdeltype <> 'c'
  ) THEN
    ALTER TABLE conquest_player
      DROP CONSTRAINT conquest_player_user_id_fkey,
      ADD CONSTRAINT conquest_player_user_id_fkey
        FOREIGN KEY (user_id) REFERENCES "user"(id) ON DELETE CASCADE;
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS turn_push_subscription (
  endpoint text PRIMARY KEY,
  session_id text NOT NULL UNIQUE REFERENCES "session"(id) ON DELETE CASCADE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  last_count integer NOT NULL,
  retry_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE turn_push_subscription ADD COLUMN IF NOT EXISTS last_games integer[] NOT NULL DEFAULT '{}';

ALTER TABLE conquest_player ADD COLUMN IF NOT EXISTS hidden boolean NOT NULL DEFAULT false;
ALTER TABLE conquest_player ADD COLUMN IF NOT EXISTS chat_read_id integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS conquest_message (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  game_id uuid NOT NULL,
  user_id text NOT NULL,
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1000),
  sent_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (game_id, user_id) REFERENCES conquest_player(game_id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS conquest_message_game ON conquest_message (game_id, id DESC);

-- Insert with the game update so a rolled-back move never sends mail.
CREATE TABLE IF NOT EXISTS conquest_email (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL,
  user_id text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  retry_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  FOREIGN KEY (game_id, user_id) REFERENCES conquest_player(game_id, user_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS conquest_email_retry ON conquest_email (retry_at);

UPDATE conquest_game SET state = state - 'diceStats', revision = revision + 1 WHERE state ? 'diceStats';

ALTER TABLE "user" ADD COLUMN IF NOT EXISTS game_emails boolean NOT NULL DEFAULT true;
