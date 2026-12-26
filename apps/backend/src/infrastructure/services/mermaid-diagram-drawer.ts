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

const MAX_PER_USER = 3;

/** One thread draws for everyone, so nobody may fill its queue alone. */
export class MermaidDiagramDrawer implements DiagramDrawer {
  private readonly drawing = new Map<string, number>();

  async draw(source: DiagramSource, userId: string): Promise<unknown[]> {
    const mine = this.drawing.get(userId) ?? 0;
    if (mine >= MAX_PER_USER) {
      throw new BusyError(`Only ${MAX_PER_USER} diagrams can be drawn at a time. Try again soon.`);
    }
    this.drawing.set(userId, mine + 1);
    try {
      return "mermaid" in source
        ? await mermaidToElements(source.mermaid)
        : await graphToElements(source.graph);
    } catch (error) {
      if (error instanceof DiagramCodeError) throw new InvalidInputError(error.message);
      if (error instanceof ConverterBusyError)
        throw new BusyError(`${error.message} Try again soon.`);
      throw error;
    } finally {
      const left = this.drawing.get(userId)! - 1;
      if (left > 0) this.drawing.set(userId, left);
      else this.drawing.delete(userId);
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
