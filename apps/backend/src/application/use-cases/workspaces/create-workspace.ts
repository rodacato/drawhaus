import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import type { SiteSettingsRepository } from "../../../domain/ports/site-settings-repository";
import { ForbiddenError } from "../../../domain/errors";

export class CreateWorkspaceUseCase {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly settings: SiteSettingsRepository,
  ) {}

  async execute(input: {
    userId: string;
    name: string;
    description?: string;
    color?: string;
    icon?: string;
  }) {
    const { maxWorkspacesPerUser: limit } = await this.settings.get();
    const count = await this.workspaces.countByOwner(input.userId);
    if (count >= limit) {
      throw new ForbiddenError(`You reached the limit of workspaces that you can own (${limit}).`);
    }

    return this.workspaces.create({
      name: input.name,
      description: input.description,
      ownerId: input.userId,
      color: input.color,
      icon: input.icon,
    });
  }
}
