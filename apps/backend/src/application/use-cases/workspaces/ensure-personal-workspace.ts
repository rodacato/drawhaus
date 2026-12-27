import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import { ensurePersonalWorkspace } from "../../helpers/personal-workspace";

export class EnsurePersonalWorkspaceUseCase {
  constructor(private readonly workspaces: WorkspaceRepository) {}

  execute(userId: string) {
    return ensurePersonalWorkspace(this.workspaces, userId);
  }
}
