import type { Diagram } from "../../domain/entities/diagram";
import { ForbiddenError } from "../../domain/errors";
import type { WorkspaceRepository } from "../../domain/ports/workspace-repository";

/** The owner, or an admin of its workspace. The same people can take it out of the trash. */
export async function requireDeleteAccess(
  workspaces: WorkspaceRepository,
  diagram: Diagram,
  userId: string,
): Promise<void> {
  if (diagram.ownerId === userId) return;
  const role =
    diagram.workspaceId && (await workspaces.findMemberRole(diagram.workspaceId, userId));
  if (role !== "admin") throw new ForbiddenError();
}
