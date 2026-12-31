import type { DiagramRepository } from "../../../domain/ports/diagram-repository";

export class SearchDiagramsUseCase {
  constructor(private readonly diagrams: DiagramRepository) {}

  async execute(
    userId: string,
    query: string,
    workspaceId?: string,
    folderId?: string | null,
    tag?: string,
  ) {
    if (!query.trim()) return [];
    return this.diagrams.search(userId, query.trim(), workspaceId, folderId, tag);
  }
}
