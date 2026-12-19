import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";

/**
 * Non-personal workspaces the user owns that have at least one other member.
 * Deleting the account would orphan these, so the UI asks for a transfer first.
 */
export class ListOwnedSharedWorkspacesUseCase {
  constructor(private readonly workspaces: WorkspaceRepository) {}

  async execute(userId: string) {
    return this.workspaces.findOwnedSharedWorkspaces(userId);
  }
}
