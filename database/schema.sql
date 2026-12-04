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
  user_id text NOT NULL REFERENCES "user"(id),
  PRIMARY KEY (game_id, user_id)
);
CREATE INDEX IF NOT EXISTS conquest_player_user ON conquest_player (user_id);
