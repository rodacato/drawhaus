import { z } from "zod";
import { uuid } from "../../uuid";
import { NODE_KINDS } from "@drawhaus/mermaid-to-excalidraw/node";
import type { DiagramSource } from "../../../domain/ports/diagram-drawer";

const MAX_CODE_LENGTH = 50_000;
const MAX_NODES = 300;
const MAX_EDGES = 500;
const MAX_NOTES = 20;

// The board uses these ids for its elements, and comments point at them.
// The ones that Mermaid diagrams get are accepted too, so an agent can send back what it reads.
export const nodeId = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[^\p{C}\p{Zl}\p{Zp}]+$/u, "Use one line of text")
  .refine(
    (id) => !id.startsWith("group:") && !id.includes("->") && !/:(label|detail|code)$/.test(id),
    {
      message:
        'Ids with "->", or that start with "group:" or end with ":label", ":detail" or ":code", are reserved',
    },
  );
export const label = z.string().trim().min(1).max(300);
const MAX_DETAIL = 200;
const MAX_CODE = 3_000;
const MAX_CODE_LINES = 60;
const MAX_CODE_WIDTH = 100;

/** What a box can hold under its label. Drawing and editing share it. */
export const partFields = {
  detail: z
    .string()
    .trim()
    .min(1)
    .max(MAX_DETAIL)
    .optional()
    .describe(
      "Smaller, muted text under the label: a function, a file or a limit. Label says what it is, " +
        'detail where it is. Example: label "Builds the message", detail "buildFcmPayload()".',
    ),
  code: z
    .string()
    .max(MAX_CODE)
    .transform((code) => code.replace(/\r/g, "").replace(/\t/g, "  "))
    .refine((code) => code.trim().length > 0, "Send some code")
    .refine(
      (code) => code.split("\n").length <= MAX_CODE_LINES,
      `Send ${MAX_CODE_LINES} lines at most. Leave out what does not matter`,
    )
    .refine(
      (code) => code.split("\n").every((line) => line.length <= MAX_CODE_WIDTH),
      `Break the lines at ${MAX_CODE_WIDTH} characters`,
    )
    .optional()
    .describe(
      "Code or JSON under the label, with its spaces and line breaks. Instead of detail. " +
        'Example: label "Final JSON", code "{\\n  \\"type\\": \\"enter\\"\\n}".',
    ),
};
/** A note over MCP or `/v1/draw`. `about` is what each of them accepts as the id of a shape. */
export const notesOf = (about: z.ZodType<string>) =>
  z
    .array(
      z.strictObject({
        id: nodeId.describe("An id that no shape has."),
        about: about.describe("Id of the shape that it is about."),
        text: label,
      }),
    )
    .max(MAX_NOTES)
    .optional()
    .describe(
      "Sticky notes, each tied to a shape, for a warning, an exception or an open question. " +
        "One or two are enough for most boards. " +
        'Example: about "push", text "Its answers are not saved".',
    );

/** Postgres refuses a null byte in a text. */
export const searchText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine((text) => !text.includes("\0"), "It cannot have null bytes");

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
          ...partFields,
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
    notes: notesOf(nodeId),
  })
  .superRefine((body, ctx) => {
    const wrong = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });

    if (!body.diagramId && !body.title) wrong("title", "A new diagram needs a title");
    if (body.diagramId && body.folder) {
      wrong("folder", "folder only goes with a new diagram: a redraw does not move it");
    }
    if (!body.mermaid === !body.nodes) wrong("mermaid", "Send either mermaid or nodes");
    if (body.mermaid && (body.edges || body.direction || body.notes)) {
      wrong("mermaid", "edges, direction and notes only go with nodes");
    }
  });

export type DrawInput = z.infer<typeof drawSchema>;

export function sourceOf({
  mermaid,
  nodes = [],
  edges = [],
  notes,
  direction,
}: DrawInput): DiagramSource {
  return mermaid ? { mermaid } : { graph: { direction, nodes, edges, notes } };
}
