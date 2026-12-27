/**
 * @drawhaus/mermaid-to-excalidraw
 *
 * Wraps @excalidraw/mermaid-to-excalidraw and adds a converter for the types it only
 * returns as an image. Today that is mindmap.
 *
 *   (definition, config?) → { elements, files?, diagramType }
 */

export { withImportIds } from "./stable-ids.js";
export { detectDiagramType } from "./detect.js";
export { registerConverter, hasConverter, listConverters } from "./converter/registry.js";
export type {
  ExcalidrawElementSkeleton,
  MermaidToExcalidrawResult,
  MermaidConfig,
  DiagramConverter,
  BinaryFiles,
} from "./types.js";

import type { MermaidConfig, MermaidToExcalidrawResult } from "./types.js";
import { detectDiagramType } from "./detect.js";
import { getConverter, registerConverter } from "./converter/registry.js";
import { upstreamParse } from "./upstream.js";
import { convertMindmap } from "./converter/mindmap.js";

registerConverter("mindmap", convertMindmap);

/**
 * Convert a Mermaid definition into Excalidraw element skeletons.
 *
 * A type with its own converter uses it, and falls back to upstream if it throws.
 * Every other type goes straight to upstream.
 */
export async function parseMermaidToExcalidraw(
  definition: string,
  config?: MermaidConfig,
): Promise<MermaidToExcalidrawResult> {
  const customConverter = getConverter(detectDiagramType(definition));

  if (customConverter) {
    try {
      return await customConverter(definition, config);
    } catch {
      return upstreamParse(definition, config);
    }
  }

  return upstreamParse(definition, config);
}
