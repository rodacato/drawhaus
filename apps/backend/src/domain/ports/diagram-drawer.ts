import type { Graph } from "@drawhaus/mermaid-to-excalidraw/node";

export type DiagramSource = { mermaid: string } | { graph: Graph };

export interface DiagramDrawer {
  /**
   * Decides where everything goes. Throws InvalidInputError when the source cannot be drawn, and
   * BusyError when the user, or everyone together, has too many diagrams waiting.
   */
  draw(source: DiagramSource, userId: string): Promise<unknown[]>;
}
