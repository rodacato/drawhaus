-- The shapes that a person keeps in the library of the editor, to use on any board
CREATE TABLE IF NOT EXISTS user_libraries (
  user_id    UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  items      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
