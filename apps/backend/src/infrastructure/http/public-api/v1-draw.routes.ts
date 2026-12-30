import { Router } from "express";
import type { DrawDiagramUseCase } from "../../../application/use-cases/diagrams/draw-diagram";
import { asyncRoute } from "../middleware/async-handler";
import { validate } from "../middleware/validate";
import { drawSchema, sourceOf, type DrawInput } from "./draw-input";
import type { ApiKeyAuthedRequest } from "./middleware/require-api-key";
import { formatDiagram } from "./v1-diagram.routes";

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
      const body = req.body as DrawInput;

      const diagram = await useCases.draw.execute({
        userId: authUser.id,
        workspaceId: apiKeyWorkspaceId,
        diagramId: body.diagramId,
        title: body.title,
        folder: body.folder,
        source: sourceOf(body),
        createdVia: "api",
      });

      const status = body.diagramId ? 200 : 201;
      return res.status(status).json({ data: formatDiagram(diagram, frontendUrl) });
    }),
  );

  return router;
}
