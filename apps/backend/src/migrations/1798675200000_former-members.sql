-- What a person left in a shared workspace follows the same rule as when somebody leaves it now.
-- The owner of a workspace counts as a member. What is in a personal workspace keeps its owner.

-- The same order of locks as the code: users first.
SELECT u.id FROM users u
WHERE EXISTS (SELECT 1 FROM workspaces w WHERE w.owner_id = u.id AND NOT w.is_personal)
ORDER BY (u.role = 'admin' AND NOT u.disabled) DESC, u.id
FOR KEY SHARE;

-- The folders and boards of former members go to the owner of the workspace, those in the trash too.
UPDATE folders f SET owner_id = w.owner_id
FROM workspaces w
WHERE w.id = f.workspace_id AND NOT w.is_personal AND f.owner_id <> w.owner_id
  AND NOT EXISTS (SELECT 1 FROM workspace_members m
                  WHERE m.workspace_id = w.id AND m.user_id = f.owner_id);

UPDATE diagrams d SET owner_id = w.owner_id
FROM workspaces w
WHERE w.id = d.workspace_id AND NOT w.is_personal AND d.owner_id <> w.owner_id
  AND NOT EXISTS (SELECT 1 FROM workspace_members m
                  WHERE m.workspace_id = w.id AND m.user_id = d.owner_id);

UPDATE templates t SET creator_id = w.owner_id
FROM workspaces w
WHERE w.id = t.workspace_id AND NOT w.is_personal AND NOT t.is_built_in
  AND t.creator_id <> w.owner_id
  AND NOT EXISTS (SELECT 1 FROM workspace_members m
                  WHERE m.workspace_id = w.id AND m.user_id = t.creator_id);

-- No link gives more than who made it has. In a personal workspace too: a board can have moved there.
DELETE FROM share_links s
USING diagrams d, workspaces w
WHERE d.id = s.diagram_id AND w.id = d.workspace_id
  AND s.created_by <> w.owner_id AND s.created_by <> d.owner_id
  AND NOT EXISTS (SELECT 1 FROM workspace_members m
                  WHERE m.workspace_id = w.id AND m.user_id = s.created_by)
  AND NOT EXISTS (SELECT 1 FROM diagram_members dm
                  WHERE dm.diagram_id = d.id AND dm.user_id = s.created_by);

UPDATE share_links s SET role = 'viewer'
FROM diagrams d, workspaces w, workspace_members m
WHERE d.id = s.diagram_id AND w.id = d.workspace_id
  AND m.workspace_id = w.id AND m.user_id = s.created_by AND m.role = 'viewer'
  AND s.role = 'editor' AND s.created_by <> w.owner_id AND s.created_by <> d.owner_id
  AND NOT EXISTS (SELECT 1 FROM diagram_members dm
                  WHERE dm.diagram_id = d.id AND dm.user_id = s.created_by AND dm.role = 'editor');

-- Accepting an invitation ends the others that the same email had then in the workspace.
DELETE FROM workspace_invitations i
USING workspace_invitations used
WHERE i.used_at IS NULL AND used.used_at >= i.created_at
  AND used.workspace_id = i.workspace_id AND lower(used.email) = lower(i.email);

-- A pending invitation ends when who made it is not an admin any more.
DELETE FROM workspace_invitations i
USING workspaces w
WHERE w.id = i.workspace_id AND i.used_at IS NULL AND i.invited_by <> w.owner_id
  AND NOT EXISTS (SELECT 1 FROM workspace_members m
                  WHERE m.workspace_id = w.id AND m.user_id = i.invited_by AND m.role = 'admin');
