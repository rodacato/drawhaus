-- A deleted diagram waits in the trash with all that hangs from it, until it is restored or purged
ALTER TABLE diagrams ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS diagrams_deleted_at_idx ON diagrams (deleted_at) WHERE deleted_at IS NOT NULL;
