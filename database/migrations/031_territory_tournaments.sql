ALTER TABLE tournaments ADD COLUMN IF NOT EXISTS game_type game_type NOT NULL DEFAULT 'pushfight';
