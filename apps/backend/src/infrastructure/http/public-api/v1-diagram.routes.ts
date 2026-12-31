import { Router } from "express";
import { z } from "zod";
import { uuid } from "../../uuid";
import type { CreateDiagramUseCase } from "../../../application/use-cases/diagrams/create-diagram";
import type { GetDiagramUseCase } from "../../../application/use-cases/diagrams/get-diagram";
import type { GetDiagramImageUseCase } from "../../../application/use-cases/diagrams/get-diagram-image";
import type { ListDiagramsUseCase } from "../../../application/use-cases/diagrams/list-diagrams";
import type { CountWaitingCommentsUseCase } from "../../../application/use-cases/comments/count-waiting-comments";
import type { MoveDiagramUseCase } from "../../../application/use-cases/folders/move-diagram";
import type { SearchDiagramsUseCase } from "../../../application/use-cases/diagrams/search-diagrams";
import type { ListDiagramTagsUseCase } from "../../../application/use-cases/tags/list-diagram-tags";
import type { UpdateDiagramUseCase } from "../../../application/use-cases/diagrams/update-diagram";
import type { DeleteDiagramUseCase } from "../../../application/use-cases/diagrams/delete-diagram";
import type { Diagram } from "../../../domain/entities/diagram";
import { asyncRoute } from "../middleware/async-handler";
import { validate, validateParams, validateQuery } from "../middleware/validate";
import { searchText } from "./draw-input";
import type { ApiKeyAuthedRequest } from "./middleware/require-api-key";
import { ForbiddenError } from "../../../domain/errors";
import { expandLabels, validateElements } from "@drawhaus/helpers";

const uuidParams = z.object({ id: uuid() });

const createSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  folderId: uuid().nullable().optional(),
  elements: z.array(z.unknown()).optional(),
  appState: z.record(z.string(), z.unknown()).optional(),
});

const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    folderId: uuid().nullable().optional(),
    elements: z.array(z.unknown()).optional(),
    appState: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

const listQuerySchema = z.object({
  // An empty one does not filter, so a search box can always send what it has.
  q: searchText(200).optional(),
  tag: searchText(50).optional(),
  folderId: z.union([uuid(), z.literal("none")]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export function formatDiagram(d: Diagram, frontendUrl: string, includeScene = false) {
  const base: Record<string, unknown> = {
    id: d.id,
    title: d.title,
    url: `${frontendUrl}/board/${d.id}`,
    createdVia: d.createdVia,
    folderId: d.folderId,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
  };
  if (includeScene) {
    base.elements = d.elements;
    base.appState = d.appState;
  }
  return base;
}

function ensureWorkspaceScope(diagram: Diagram, apiKeyWorkspaceId: string): void {
  if (diagram.workspaceId !== apiKeyWorkspaceId) {
    throw new ForbiddenError();
  }
}

export function createV1DiagramRoutes(
  useCases: {
    create: CreateDiagramUseCase;
    get: GetDiagramUseCase;
    image: GetDiagramImageUseCase;
    list: ListDiagramsUseCase;
    search: SearchDiagramsUseCase;
    tags: ListDiagramTagsUseCase;
    update: UpdateDiagramUseCase;
    move: MoveDiagramUseCase;
    waiting: CountWaitingCommentsUseCase;
    delete: DeleteDiagramUseCase;
  },
  frontendUrl: string,
) {
  const router = Router();

  // POST /v1/diagrams — Create diagram in API key's workspace
  router.post(
    "/",
    validate(createSchema),
    asyncRoute(async (req, res) => {
      const { authUser, apiKeyWorkspaceId } = req as ApiKeyAuthedRequest;
      const elements: unknown[] | undefined = req.body.elements;

      if (elements) {
        const validation = validateElements(elements);
        if (!validation.valid) {
          return res.status(400).json({ error: "Invalid elements", details: validation.errors });
        }
      }

      const diagram = await useCases.create.execute({
        ownerId: authUser.id,
        title: req.body.title,
        workspaceId: apiKeyWorkspaceId,
        folderId: req.body.folderId,
        elements: elements && expandLabels(elements),
        appState: req.body.appState,
        createdVia: "api",
      });

      return res.status(201).json({ data: formatDiagram(diagram, frontendUrl, true) });
    }),
  );

  // GET /v1/diagrams — List or search diagrams in API key's workspace
  router.get(
    "/",
    validateQuery(listQuerySchema),
    asyncRoute(async (req, res) => {
      const { authUser, apiKeyWorkspaceId } = req as ApiKeyAuthedRequest;
      const query = req.query as unknown as z.infer<typeof listQuerySchema>;
      const { q, folderId, limit, offset } = query;
      const tag = query.tag || undefined;

      const folderFilter = folderId === "none" ? null : folderId;
      const diagrams = q
        ? await useCases.search.execute(authUser.id, q, apiKeyWorkspaceId, folderFilter, tag)
        : await useCases.list.execute(authUser.id, folderFilter, apiKeyWorkspaceId, tag);

      const paged = diagrams.slice(offset, offset + limit);
      const ids = paged.map((d) => d.id);
      const [waiting, tags] = await Promise.all([
        useCases.waiting.execute(ids, authUser.id),
        useCases.tags.execute(ids),
      ]);
      return res.json({
        data: paged.map((d) => ({
          ...formatDiagram(d, frontendUrl),
          waiting: waiting.get(d.id) ?? { person: 0, agent: 0 },
          tags: (tags.get(d.id) ?? []).map(({ name, color }) => ({ name, color })),
        })),
        total: diagrams.length,
        limit,
        offset,
      });
    }),
  );

  // GET /v1/diagrams/:id — Get single diagram (must belong to workspace)
  router.get(
    "/:id",
    validateParams(uuidParams),
    asyncRoute(async (req, res) => {
      const { authUser, apiKeyWorkspaceId } = req as ApiKeyAuthedRequest;

      const diagram = await useCases.get.execute(String(req.params.id), authUser.id);
      ensureWorkspaceScope(diagram, apiKeyWorkspaceId);

      return res.json({ data: formatDiagram(diagram, frontendUrl, true) });
    }),
  );

  // GET /v1/diagrams/:id/image — The board as a PNG
  router.get(
    "/:id/image",
    validateParams(uuidParams),
    asyncRoute(async (req, res) => {
      const { authUser, apiKeyWorkspaceId } = req as ApiKeyAuthedRequest;
      const { png } = await useCases.image.execute(
        String(req.params.id),
        authUser.id,
        apiKeyWorkspaceId,
      );
      return res.type("png").set("Cache-Control", "private, no-store").send(png);
    }),
  );

  // PATCH /v1/diagrams/:id — Update diagram
  router.patch(
    "/:id",
    validateParams(uuidParams),
    validate(patchSchema),
    asyncRoute(async (req, res) => {
      const { authUser, apiKeyWorkspaceId } = req as ApiKeyAuthedRequest;

      // Verify workspace scope before updating
      const existing = await useCases.get.execute(String(req.params.id), authUser.id);
      ensureWorkspaceScope(existing, apiKeyWorkspaceId);

      const updateData: {
        title?: string;
        elements?: unknown[];
        appState?: Record<string, unknown>;
        folderId?: string | null;
      } = {};
      if (req.body.title !== undefined) updateData.title = req.body.title;
      if (req.body.elements !== undefined) updateData.elements = req.body.elements;
      if (req.body.appState !== undefined) updateData.appState = req.body.appState;

      if (updateData.elements) {
        const validation = validateElements(updateData.elements);
        if (!validation.valid) {
          return res.status(400).json({ error: "Invalid elements", details: validation.errors });
        }
        updateData.elements = expandLabels(updateData.elements);
      }

      if (req.body.folderId !== undefined) {
        await useCases.move.check(existing.id, authUser.id, req.body.folderId);
        updateData.folderId = req.body.folderId;
      }
      const diagram = await useCases.update.execute(existing.id, authUser.id, updateData, {
        drawThumbnail: true,
      });
      return res.json({ data: formatDiagram(diagram, frontendUrl, true) });
    }),
  );

  // DELETE /v1/diagrams/:id — Delete diagram
  router.delete(
    "/:id",
    validateParams(uuidParams),
    asyncRoute(async (req, res) => {
      const { authUser, apiKeyWorkspaceId } = req as ApiKeyAuthedRequest;

      // Verify workspace scope before deleting
      const existing = await useCases.get.execute(String(req.params.id), authUser.id);
      ensureWorkspaceScope(existing, apiKeyWorkspaceId);

      await useCases.delete.execute(String(req.params.id), authUser.id);
      return res.status(204).send();
    }),
  );

  return router;
}
