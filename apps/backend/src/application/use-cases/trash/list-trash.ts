import type { TrashedDiagram } from "../../../domain/entities/diagram";
import type { DiagramRepository } from "../../../domain/ports/diagram-repository";

export class ListTrashUseCase {
  constructor(private readonly diagrams: DiagramRepository) {}

  execute(userId: string): Promise<TrashedDiagram[]> {
    return this.diagrams.listTrashed(userId);
  }
}
