-- A star belongs to the person who gives it, not to the diagram
CREATE TABLE IF NOT EXISTS diagram_stars (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  diagram_id UUID NOT NULL REFERENCES diagrams(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, diagram_id)
);
CREATE INDEX IF NOT EXISTS diagram_stars_diagram_id_idx ON diagram_stars (diagram_id);

-- diagrams.starred stays for the version before this one, which still reads and writes it
INSERT INTO diagram_stars (user_id, diagram_id)
SELECT owner_id, id FROM diagrams WHERE starred
ON CONFLICT DO NOTHING;

-- The backup of a restore had a name, so it counted as one that a person named. It keeps the name,
-- which protects it from the cleanup. Those that a person made have a content hash.
UPDATE diagram_snapshots SET trigger = 'restore'
WHERE name = 'Pre-restore backup' AND trigger = 'manual' AND content_hash IS NULL;
