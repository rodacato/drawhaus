import { z } from "zod";
import { uuid } from "../../uuid";
import { NODE_KINDS } from "@drawhaus/mermaid-to-excalidraw/node";
import type { DiagramSource } from "../../../domain/ports/diagram-drawer";

const MAX_CODE_LENGTH = 50_000;
const MAX_NODES = 300;
const MAX_EDGES = 500;

// The board uses these ids for its elements, and comments point at them.
// The ones that Mermaid diagrams get are accepted too, so an agent can send back what it reads.
export const nodeId = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[^\p{C}\p{Zl}\p{Zp}]+$/u, "Use one line of text")
  .refine((id) => !id.startsWith("group:") && !id.includes("->") && !id.endsWith(":label"), {
    message: 'Ids with "->", or that start with "group:" or end with ":label", are reserved',
  });
export const label = z.string().trim().min(1).max(300);
export const folderName = z.string().trim().min(1).max(100);

/** One flat object, so that an error names the field that is wrong. `/v1/draw` and MCP share it. */
export const drawSchema = z
  .strictObject({
    diagramId: uuid().optional().describe("Diagram to redraw. Leave it out to create one."),
    title: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .describe("Required for a new diagram. In a redraw, it renames the diagram."),
    folder: folderName
      .optional()
      .describe(
        "Name of an existing folder of the workspace, for a new diagram. Without it, the diagram is in none.",
      ),
    mermaid: z
      .string()
      .trim()
      .min(1)
      .max(MAX_CODE_LENGTH)
      .optional()
      .describe(
        "Mermaid code: flowchart, sequence, class, state, ER, mindmap, gantt, timeline or quadrant chart.",
      ),
    direction: z
      .enum(["TB", "LR"])
      .optional()
      .describe("Top to bottom (default) or left to right. Only with nodes."),
    nodes: z
      .array(
        z.strictObject({
          id: nodeId.describe("Keep it the same in every redraw, so comments stay on the node."),
          label,
          kind: z.enum(NODE_KINDS).optional().describe("Sets the color or the shape."),
          group: label.optional().describe("Nodes with the same group share one titled box."),
        }),
      )
      .min(1)
      .max(MAX_NODES)
      .optional()
      .describe("Send nodes and edges, or mermaid, not both."),
    edges: z
      .array(
        z.strictObject({
          from: nodeId.describe("Id of a node."),
          to: nodeId.describe("Id of a node."),
          label: label.optional(),
        }),
      )
      .max(MAX_EDGES)
      .optional(),
  })
  .superRefine((body, ctx) => {
    const wrong = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });

    if (!body.diagramId && !body.title) wrong("title", "A new diagram needs a title");
    if (body.diagramId && body.folder) {
      wrong("folder", "folder only goes with a new diagram: a redraw does not move it");
    }
    if (!body.mermaid === !body.nodes) wrong("mermaid", "Send either mermaid or nodes");
    if (body.mermaid && (body.edges || body.direction)) {
      wrong("mermaid", "edges and direction only go with nodes");
    }
  });

export type DrawInput = z.infer<typeof drawSchema>;

export function sourceOf({ mermaid, nodes = [], edges = [], direction }: DrawInput): DiagramSource {
  return mermaid ? { mermaid } : { graph: { direction, nodes, edges } };
}
