import type { Template } from "../entities/template";

export interface TemplateRepository {
  findById(id: string): Promise<Template | null>;
  findByCreator(userId: string): Promise<Template[]>;
  findByWorkspace(workspaceId: string): Promise<Template[]>;
  findAll(): Promise<Template[]>;
  /** Throws ForbiddenError when the creator is not a member of the workspace any more. */
  create(data: {
    creatorId: string;
    workspaceId?: string | null;
    title: string;
    description: string;
    category: string;
    elements: unknown[];
    appState: Record<string, unknown>;
    thumbnail?: string | null;
  }): Promise<Template>;
  update(
    id: string,
    data: Partial<Pick<Template, "title" | "description" | "category" | "thumbnail">>,
  ): Promise<Template | null>;
  incrementUsageCount(id: string): Promise<void>;
  delete(id: string): Promise<void>;

  // Ownership transfer
  /** All or none: throws ConflictError when one of them cannot go to the new creator now. */
  transferBulkOwnership(
    templateIds: string[],
    creatorId: string,
    newCreatorId: string,
  ): Promise<void>;
}
