import { TRASH_DAYS } from "../../../domain/entities/diagram";
import type { DiagramRepository } from "../../../domain/ports/diagram-repository";

export class PurgeTrashUseCase {
  constructor(private readonly diagrams: DiagramRepository) {}

  /** How many diagrams were deleted for good. */
  execute(now = new Date()): Promise<number> {
    return this.diagrams.deleteTrashedBefore(new Date(now.getTime() - TRASH_DAYS * 86_400_000));
  }
}
