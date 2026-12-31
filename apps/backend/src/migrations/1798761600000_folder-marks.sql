-- The mark of a folder. NULL means that the app chooses it: the letters from the name, the color from the id.
ALTER TABLE folders
  ADD COLUMN IF NOT EXISTS color TEXT,
  ADD COLUMN IF NOT EXISTS letters TEXT,
  ADD COLUMN IF NOT EXISTS icon TEXT;
