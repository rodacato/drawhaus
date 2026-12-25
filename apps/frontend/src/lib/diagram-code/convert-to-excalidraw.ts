import { parsePlantUMLToExcalidraw } from "@drawhaus/plantuml-to-excalidraw";
import { elementsFromSkeletons } from "@/lib/excalidraw";

// The Mermaid parser is imported on demand, to keep it out of the chunk of the import panel.

/**
 * Convert Mermaid code into Excalidraw elements ready for the canvas.
 */
export async function mermaidToElements(code: string) {
  const { parseMermaidToExcalidraw } = await import("@drawhaus/mermaid-to-excalidraw");
  const { elements: skeletons } = await parseMermaidToExcalidraw(code);
  return elementsFromSkeletons(skeletons);
}

/**
 * Convert PlantUML code into Excalidraw elements ready for the canvas.
 */
export async function plantumlToElements(code: string) {
  const { elements: skeletons, diagramType } = parsePlantUMLToExcalidraw(code);
  return { elements: await elementsFromSkeletons(skeletons), diagramType };
}
