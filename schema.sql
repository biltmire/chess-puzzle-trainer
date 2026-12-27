-- The curated slice of Lichess's CC0 puzzle database.
CREATE TABLE IF NOT EXISTS chess_puzzles (
  id TEXT PRIMARY KEY,
  fen TEXT NOT NULL,
  moves TEXT NOT NULL,
  rating INTEGER NOT NULL,
  themes TEXT[] NOT NULL
);
CREATE INDEX IF NOT EXISTS chess_puzzles_rating ON chess_puzzles (rating);
CREATE INDEX IF NOT EXISTS chess_puzzles_themes ON chess_puzzles USING GIN (themes);

-- Everything a player owns, one row per fact (an attempt, a set, a mistake...).
CREATE SEQUENCE IF NOT EXISTS chess_items_seq;
CREATE TABLE IF NOT EXISTS chess_items (
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  data JSONB NOT NULL,
  seq BIGINT NOT NULL DEFAULT nextval('chess_items_seq'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, kind, id)
);
CREATE INDEX IF NOT EXISTS chess_items_cursor ON chess_items (user_id, seq);
