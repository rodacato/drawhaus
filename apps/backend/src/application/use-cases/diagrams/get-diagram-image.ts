import type { Diagram } from "../../../domain/entities/diagram";
import { NotFoundError } from "../../../domain/errors";
import type { BoardPainter } from "../../../domain/ports/board-painter";
import type { GetDiagramUseCase } from "./get-diagram";

/** Agents get an image at most this large at full size; a larger one is reduced for them. */
const MAX_SIZE = 1568;

export class GetDiagramImageUseCase {
  constructor(
    private readonly get: GetDiagramUseCase,
    private readonly painter: BoardPainter,
  ) {}

  async execute(
    diagramId: string,
    userId: string,
    workspaceId: string,
  ): Promise<{ diagram: Diagram; png: Buffer }> {
    const diagram = await this.get.execute(diagramId, userId);
    if (diagram.workspaceId !== workspaceId) throw new NotFoundError("Diagram");
    return { diagram, png: await this.painter.paint(diagram.elements, MAX_SIZE, { userId }) };
  }
}
