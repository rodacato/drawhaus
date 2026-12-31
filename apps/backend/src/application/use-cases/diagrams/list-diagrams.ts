import type { DiagramRepository } from "../../../domain/ports/diagram-repository";

export class ListDiagramsUseCase {
  constructor(private readonly diagrams: DiagramRepository) {}

  async execute(userId: string, folderId?: string | null, workspaceId?: string, tag?: string) {
    return this.diagrams.findByUser(userId, folderId, workspaceId, tag);
  }
}
