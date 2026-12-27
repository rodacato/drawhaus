-- A person has one personal workspace, and every diagram and folder is in some workspace.

-- No duplicate can appear before the index exists. The previous version keeps reading, and saving boards.
LOCK TABLE workspaces IN SHARE ROW EXCLUSIVE MODE;

-- One that other people can open stops being personal, so no private diagram ends up in it.
UPDATE workspaces w SET is_personal = false
WHERE w.is_personal AND (
  EXISTS (SELECT 1 FROM workspace_members m WHERE m.workspace_id = w.id AND m.user_id <> w.owner_id)
  OR EXISTS (SELECT 1 FROM workspace_invitations i
             WHERE i.workspace_id = w.id AND i.used_at IS NULL AND i.expires_at > now())
);

-- Of the others, the oldest one stays.
CREATE TEMP TABLE personal_duplicates ON COMMIT DROP AS
SELECT id, kept_id
FROM (
  SELECT id, first_value(id) OVER (PARTITION BY owner_id ORDER BY created_at, id) AS kept_id
  FROM workspaces
  WHERE is_personal
) ranked
WHERE id <> kept_id;

-- Waits for the diagrams that are being created in them, and stops new ones.
SELECT id FROM workspaces WHERE id IN (SELECT id FROM personal_duplicates) FOR UPDATE;

UPDATE diagrams t SET workspace_id = d.kept_id FROM personal_duplicates d WHERE t.workspace_id = d.id;
UPDATE folders t SET workspace_id = d.kept_id FROM personal_duplicates d WHERE t.workspace_id = d.id;
UPDATE templates t SET workspace_id = d.kept_id FROM personal_duplicates d WHERE t.workspace_id = d.id;
UPDATE api_keys t SET workspace_id = d.kept_id FROM personal_duplicates d WHERE t.workspace_id = d.id;
DELETE FROM workspaces WHERE id IN (SELECT id FROM personal_duplicates);

CREATE UNIQUE INDEX IF NOT EXISTS workspaces_personal_owner_idx ON workspaces (owner_id) WHERE is_personal;

INSERT INTO workspaces (name, description, owner_id, is_personal)
SELECT 'Personal', 'Your private diagrams', owner_id, true
FROM (
  SELECT owner_id FROM diagrams WHERE workspace_id IS NULL
  UNION
  SELECT owner_id FROM folders WHERE workspace_id IS NULL
) loose
ON CONFLICT (owner_id) WHERE is_personal DO NOTHING;

INSERT INTO workspace_members (workspace_id, user_id, role)
SELECT id, owner_id, 'admin' FROM workspaces WHERE is_personal
ON CONFLICT DO NOTHING;

UPDATE folders t SET workspace_id = w.id
FROM workspaces w
WHERE t.workspace_id IS NULL AND w.owner_id = t.owner_id AND w.is_personal;

-- Those in the trash too.
UPDATE diagrams t SET workspace_id = w.id
FROM workspaces w
WHERE t.workspace_id IS NULL AND w.owner_id = t.owner_id AND w.is_personal;

-- A workspace does not show a diagram that is in a folder of another one.
UPDATE diagrams t SET folder_id = NULL
FROM folders f
WHERE f.id = t.folder_id AND f.workspace_id IS DISTINCT FROM t.workspace_id;
