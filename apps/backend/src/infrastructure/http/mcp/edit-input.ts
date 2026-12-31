import { z } from "zod";
import { uuid } from "../../uuid";
import { NODE_KINDS } from "@drawhaus/mermaid-to-excalidraw/node";
import { folderName, label, nodeId, notesOf, partFields } from "../public-api/draw-input";

const boardId = z.string().min(1).max(200);
const kind = z.enum(NODE_KINDS).optional().describe("Sets the color or the shape.");

export const editSchema = z
  .strictObject({
    diagramId: uuid().describe("The last part of the URL of the board."),
    folder: folderName
      .nullable()
      .optional()
      .describe(
        "Moves the board to an existing folder of the workspace, by its name. Null takes it out of its folder.",
      ),
    nodes: z
      .array(
        z.strictObject({
          id: nodeId.describe("A new id."),
          label,
          ...partFields,
          kind,
          group: boardId.optional().describe("Id of the box on the board that will hold it."),
        }),
      )
      .max(50)
      .optional()
      .describe("Shapes to add. Each goes beside the one that it connects to."),
    edges: z
      .array(
        z.strictObject({
          from: boardId.describe("Id of a shape, new or already on the board."),
          to: boardId.describe("Id of a shape, new or already on the board."),
          label: label.optional(),
        }),
      )
      .max(100)
      .optional()
      .describe("Arrows to add."),
    notes: notesOf(boardId),
    change: z
      .array(
        z
          .strictObject({
            id: boardId.describe("Id of a shape or of a connection."),
            label: label.optional().describe("Its new text. The detail or the code stays."),
            ...partFields,
            kind,
          })
          .refine(
            ({ label, detail, code, kind }) => label || detail || code || kind,
            "Send a label, a detail, a code or a kind",
          ),
      )
      .max(100)
      .optional(),
    remove: z
      .array(boardId)
      .max(100)
      .optional()
      .describe("Ids of shapes or connections. The arrows attached to a shape go with it."),
  })
  .refine(
    ({ folder, nodes, edges, notes, change, remove }) =>
      folder !== undefined || [nodes, edges, notes, change, remove].some((l) => l?.length),
    {
      message: "Send something to add, change or remove",
    },
  );
