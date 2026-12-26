import type { BoardChanges, EditedBoard, Graph } from "@drawhaus/mermaid-to-excalidraw/node";

export type { BoardChanges };

export type DiagramSource = { mermaid: string } | { graph: Graph };

export interface DiagramDrawer {
  /**
   * Decides where everything goes. Throws InvalidInputError when the source cannot be drawn, and
   * BusyError when the user, or everyone together, has too many diagrams waiting.
   */
  draw(source: DiagramSource, userId: string): Promise<unknown[]>;

  /** Applies only the changes. Throws InvalidInputError when one of them does not fit the board. */
  edit(elements: unknown[], changes: BoardChanges): EditedBoard;
}
