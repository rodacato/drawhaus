-- What an agent replaced was saved as if a person had done it. Those that a person made have a
-- content hash. The backup of a restore has none, so one whose name was cleared is taken for an
-- agent's: nothing tells them apart.
UPDATE diagram_snapshots SET trigger = 'agent'
WHERE trigger = 'manual' AND name IS NULL AND content_hash IS NULL;
