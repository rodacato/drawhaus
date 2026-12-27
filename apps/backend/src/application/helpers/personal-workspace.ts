import type { Workspace } from "../../domain/entities/workspace";
import { NotFoundError } from "../../domain/errors";
import type { WorkspaceRepository } from "../../domain/ports/workspace-repository";

/** Created the first time that somebody needs it. */
export async function ensurePersonalWorkspace(
  workspaces: WorkspaceRepository,
  userId: string,
): Promise<Workspace> {
  const existing = await workspaces.findPersonal(userId);
  if (existing) return existing;

  await workspaces.createPersonal(userId);
  const created = await workspaces.findPersonal(userId);
  if (!created) throw new NotFoundError("Workspace");
  return created;
}
