-- The images placed on a board. A row is never changed: Excalidraw names a file by its content.
CREATE TABLE IF NOT EXISTS diagram_files (
  diagram_id UUID NOT NULL REFERENCES diagrams(id) ON DELETE CASCADE,
  file_id    TEXT NOT NULL,
  mime_type  TEXT NOT NULL,
  data       BYTEA NOT NULL,
  size       INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (diagram_id, file_id)
);
-- Images are compressed already
ALTER TABLE diagram_files ALTER COLUMN data SET STORAGE EXTERNAL;
