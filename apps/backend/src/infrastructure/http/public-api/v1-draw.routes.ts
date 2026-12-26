import { Router } from "express";
import { z } from "zod";
import { NODE_KINDS } from "@drawhaus/mermaid-to-excalidraw/node";
import type { DrawDiagramUseCase } from "../../../application/use-cases/diagrams/draw-diagram";
import type { DiagramSource } from "../../../domain/ports/diagram-drawer";
import { asyncRoute } from "../middleware/async-handler";
import { validate } from "../middleware/validate";
import type { ApiKeyAuthedRequest } from "./middleware/require-api-key";
import { createdViaOf, formatDiagram } from "./v1-diagram.routes";

const MAX_CODE_LENGTH = 50_000;
const MAX_NODES = 300;
const MAX_EDGES = 500;

// The board uses these ids for its elements, and comments point at them.
const nodeId = z
  .string()
  .max(64)
  .regex(/^[\w./-]+$/, "Use letters, digits, _ . / and -");
const label = z.string().trim().min(1).max(300);

// One flat object, so that an error names the field that is wrong.
const drawSchema = z
  .strictObject({
    diagramId: z.uuid().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    mermaid: z.string().trim().min(1).max(MAX_CODE_LENGTH).optional(),
    direction: z.enum(["TB", "LR"]).optional(),
    nodes: z
      .array(
        z.strictObject({
          id: nodeId,
          label,
          kind: z.enum(NODE_KINDS).optional(),
          group: label.optional(),
        }),
      )
      .min(1)
      .max(MAX_NODES)
      .optional(),
    edges: z
      .array(z.strictObject({ from: nodeId, to: nodeId, label: label.optional() }))
      .max(MAX_EDGES)
      .optional(),
  })
  .superRefine((body, ctx) => {
    const wrong = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });

    if (!body.diagramId && !body.title) wrong("title", "A new diagram needs a title");
    if (!body.mermaid === !body.nodes) wrong("mermaid", "Send either mermaid or nodes");
    if (body.mermaid && (body.edges || body.direction)) {
      wrong("mermaid", "edges and direction only go with nodes");
    }
  });

type DrawBody = z.infer<typeof drawSchema>;

function sourceOf({ mermaid, nodes = [], edges = [], direction }: DrawBody): DiagramSource {
  return mermaid ? { mermaid } : { graph: { direction, nodes, edges } };
}

export function createV1DrawRoutes(
  useCases: { draw: DrawDiagramUseCase },
  frontendUrl: string,
): Router {
  const router = Router();

  // POST /v1/draw — Draw from Mermaid, or from nodes and edges
  router.post(
    "/",
    validate(drawSchema),
    asyncRoute(async (req, res) => {
      const { authUser, apiKeyWorkspaceId } = req as ApiKeyAuthedRequest;
      const body = req.body as DrawBody;

      const diagram = await useCases.draw.execute({
        userId: authUser.id,
        workspaceId: apiKeyWorkspaceId,
        diagramId: body.diagramId,
        title: body.title,
        source: sourceOf(body),
        createdVia: createdViaOf(req),
      });

      const status = body.diagramId ? 200 : 201;
      return res.status(status).json({ data: formatDiagram(diagram, frontendUrl) });
    }),
  );

  return router;
}
