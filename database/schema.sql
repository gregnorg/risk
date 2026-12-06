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
