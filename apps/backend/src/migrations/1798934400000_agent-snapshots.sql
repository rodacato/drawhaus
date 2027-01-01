-- What an agent replaced was saved as if a person had done it. Those that a person made have a
-- content hash.
UPDATE diagram_snapshots SET trigger = 'agent'
WHERE trigger = 'manual' AND name IS NULL AND content_hash IS NULL;
