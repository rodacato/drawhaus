import { parseMermaidToExcalidraw as excalidrawParse } from "@excalidraw/mermaid-to-excalidraw";
import type {
  ExcalidrawElementSkeleton,
  MermaidConfig,
  MermaidToExcalidrawResult,
} from "./types.js";
import { detectDiagramType } from "./detect.js";
import { withLostMessages } from "./lost-messages.js";

/**
 * Upstream targets the unreleased Excalidraw, whose ER arrowheads 0.18 draws as plain
 * arrows. Each one maps to a different 0.18 arrowhead, so no cardinality is lost.
 */
const ARROWHEADS: Record<string, string> = {
  cardinality_one: "crowfoot_one",
  cardinality_exactly_one: "crowfoot_one",
  cardinality_zero_or_one: "circle_outline",
  cardinality_zero_or_many: "crowfoot_many",
  cardinality_one_or_many: "crowfoot_one_or_many",
};

function supportedArrowhead(arrowhead: string | null | undefined) {
  return arrowhead ? (ARROWHEADS[arrowhead] ?? arrowhead) : arrowhead;
}

export function withSupportedArrowheads(
  element: ExcalidrawElementSkeleton,
): ExcalidrawElementSkeleton {
  if (element.type !== "arrow") return element;
  return {
    ...element,
    startArrowhead: supportedArrowhead(element.startArrowhead),
    endArrowhead: supportedArrowhead(element.endArrowhead),
  };
}

/** Delegates to @excalidraw/mermaid-to-excalidraw and adds diagramType to the result. */
export async function upstreamParse(
  definition: string,
  config?: MermaidConfig,
): Promise<MermaidToExcalidrawResult> {
  const result = await excalidrawParse(definition, config);
  const elements = result.elements as MermaidToExcalidrawResult["elements"];

  return {
    elements: await withLostMessages(definition, elements.map(withSupportedArrowheads)),
    files: result.files as MermaidToExcalidrawResult["files"],
    diagramType: detectDiagramType(definition),
  };
}
