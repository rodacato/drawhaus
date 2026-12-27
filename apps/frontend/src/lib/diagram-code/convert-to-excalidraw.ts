import { parsePlantUMLToExcalidraw } from "@drawhaus/plantuml-to-excalidraw";
import { elementsFromSkeletons } from "@/lib/excalidraw";

// The Mermaid parser is imported on demand, to keep it out of the chunk of the import panel.

/**
 * Convert Mermaid code into Excalidraw elements ready for the canvas.
 */
export async function mermaidToElements(code: string) {
  const { parseMermaidToExcalidraw, withImportIds } =
    await import("@drawhaus/mermaid-to-excalidraw");
  // The ids say what each element is, so an agent can edit a participant or a class as one thing.
  const skeletons = withImportIds(await parseMermaidToExcalidraw(code));
  return elementsFromSkeletons(skeletons, { keepIds: true });
}

/**
 * Convert PlantUML code into Excalidraw elements ready for the canvas.
 */
export async function plantumlToElements(code: string) {
  const { elements: skeletons, diagramType } = parsePlantUMLToExcalidraw(code);
  return { elements: await elementsFromSkeletons(skeletons), diagramType };
}
