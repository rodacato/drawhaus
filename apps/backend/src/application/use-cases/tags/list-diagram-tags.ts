import type { Tag } from "../../../domain/entities/tag";
import type { TagRepository } from "../../../domain/ports/tag-repository";

/** Only for diagrams that the person can already see: it does not check it. */
export class ListDiagramTagsUseCase {
  constructor(private readonly tags: TagRepository) {}

  execute(diagramIds: string[]): Promise<Map<string, Tag[]>> {
    return this.tags.listForDiagrams(diagramIds);
  }
}
