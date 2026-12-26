import {
  ConverterBusyError,
  DiagramCodeError,
  editElements,
  graphToElements,
  mermaidToElements,
  type BoardChanges,
  type EditedBoard,
} from "@drawhaus/mermaid-to-excalidraw/node";
import { BusyError, InvalidInputError } from "../../domain/errors";
import type { DiagramDrawer, DiagramSource } from "../../domain/ports/diagram-drawer";
import { PerUserLimit } from "./per-user-limit";

const MAX_PER_USER = 3;

/** One thread draws for everyone, so nobody may fill its queue alone. */
export class MermaidDiagramDrawer implements DiagramDrawer {
  private readonly limit = new PerUserLimit(
    MAX_PER_USER,
    `Only ${MAX_PER_USER} diagrams can be drawn at a time. Try again soon.`,
  );

  async draw(source: DiagramSource, userId: string): Promise<unknown[]> {
    try {
      return await this.limit.run(userId, () =>
        "mermaid" in source ? mermaidToElements(source.mermaid) : graphToElements(source.graph),
      );
    } catch (error) {
      if (error instanceof DiagramCodeError) throw new InvalidInputError(error.message);
      if (error instanceof ConverterBusyError)
        throw new BusyError(`${error.message} Try again soon.`);
      throw error;
    }
  }

  edit(elements: unknown[], changes: BoardChanges): EditedBoard {
    try {
      return editElements(elements, changes);
    } catch (error) {
      if (error instanceof DiagramCodeError) throw new InvalidInputError(error.message);
      throw error;
    }
  }
}
