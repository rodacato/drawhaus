import { Router } from "express";
import { z } from "zod";
import { uuid } from "../../uuid";
import type { CreateDiagramUseCase } from "../../../application/use-cases/diagrams/create-diagram";
import type { GetDiagramUseCase } from "../../../application/use-cases/diagrams/get-diagram";
import type { ListDiagramsUseCase } from "../../../application/use-cases/diagrams/list-diagrams";
import type { SearchDiagramsUseCase } from "../../../application/use-cases/diagrams/search-diagrams";
import type { UpdateDiagramUseCase } from "../../../application/use-cases/diagrams/update-diagram";
import type { SaveSceneUseCase } from "../../../application/use-cases/realtime/save-scene";
import type { DeleteDiagramUseCase } from "../../../application/use-cases/diagrams/delete-diagram";
import type { UpdateThumbnailUseCase } from "../../../application/use-cases/diagrams/update-thumbnail";
import type { ToggleStarUseCase } from "../../../application/use-cases/diagrams/toggle-star";
import type { DuplicateDiagramUseCase } from "../../../application/use-cases/diagrams/duplicate-diagram";
import type { TransferDiagramOwnershipUseCase } from "../../../application/use-cases/diagrams/transfer-ownership";
import type { MoveDiagramUseCase } from "../../../application/use-cases/folders/move-diagram";
import { asyncRoute } from "../middleware/async-handler";
import { validate, validateParams, validateQuery } from "../middleware/validate";

// The cost of a search grows with the length of both the query and the text on the boards.
const searchQuery = z.object({ q: searchText(200).min(1) });
const uuidParams = z.object({ id: uuid() });
import { ForbiddenError } from "../../../domain/errors";
import { searchText } from "../public-api/draw-input";
import type { SeenDiagram } from "../../../domain/entities/diagram";
import type { Tag } from "../../../domain/entities/tag";
import type { SnapshotRepository } from "../../../domain/ports/snapshot-repository";
import type { TagRepository } from "../../../domain/ports/tag-repository";

const createSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  workspaceId: uuid().nullable().optional(),
  folderId: uuid().nullable().optional(),
  elements: z.array(z.unknown()).optional(),
  appState: z.record(z.string(), z.unknown()).optional(),
});

const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    elements: z.array(z.unknown()).optional(),
    appState: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

// The payload of the socket's save-scene, without the room.
const saveSceneSchema = z.object({
  sceneId: uuid().nullish(),
  elements: z.array(z.unknown()),
  appState: z.record(z.string(), z.unknown()),
  revision: z.number().int().nonnegative().nullish(),
});

const moveSchema = z.object({
  folderId: uuid().nullable(),
  workspaceId: uuid().optional(),
});

function formatDiagram(d: SeenDiagram, tags?: Tag[]) {
  return {
    id: d.id,
    ownerId: d.ownerId,
    workspaceId: d.workspaceId,
    folderId: d.folderId,
    title: d.title,
    elements: d.elements,
    appState: d.appState,
    thumbnail: d.thumbnail,
    starred: d.starred,
    createdVia: d.createdVia,
    createdAt: d.createdAt.toISOString(),
    updatedAt: d.updatedAt.toISOString(),
    tags: tags ? tags.map((t) => ({ id: t.id, name: t.name, color: t.color })) : [],
  };
}

export function createDiagramRoutes(
  useCases: {
    create: CreateDiagramUseCase;
    get: GetDiagramUseCase;
    list: ListDiagramsUseCase;
    search: SearchDiagramsUseCase;
    update: UpdateDiagramUseCase;
    saveScene: SaveSceneUseCase;
    updateThumbnail: UpdateThumbnailUseCase;
    delete: DeleteDiagramUseCase;
    toggleStar: ToggleStarUseCase;
    duplicate: DuplicateDiagramUseCase;
    move: MoveDiagramUseCase;
    transferOwnership: TransferDiagramOwnershipUseCase;
  },
  requireAuth: ReturnType<typeof import("../middleware/require-auth").createRequireAuth>,
  tagRepo?: TagRepository,
  snapshotRepo?: SnapshotRepository,
) {
  const router = Router();
  router.use(requireAuth);

  // Search must be registered before /:id to avoid "search" being parsed as UUID
  router.get(
    "/search",
    validateQuery(searchQuery),
    asyncRoute(async (req, res) => {
      const { q } = req.query as z.infer<typeof searchQuery>;
      const diagrams = await useCases.search.execute(req.authUser.id, q);
      if (tagRepo && diagrams.length > 0) {
        const tagsMap = await tagRepo.listForDiagrams(diagrams.map((d) => d.id));
        return res.json({ diagrams: diagrams.map((d) => formatDiagram(d, tagsMap.get(d.id))) });
      }
      return res.json({ diagrams: diagrams.map((d) => formatDiagram(d)) });
    }),
  );

  router.get(
    "/",
    asyncRoute(async (req, res) => {
      const folderParam = req.query.folderId;
      const folderId = parseFolderParam(folderParam);
      const workspaceId =
        typeof req.query.workspaceId === "string" ? req.query.workspaceId : undefined;
      const diagrams = await useCases.list.execute(req.authUser.id, folderId, workspaceId);
      const ids = diagrams.map((d) => d.id);
      const [tagsMap, snapshotCounts] = await Promise.all([
        tagRepo && ids.length > 0
          ? tagRepo.listForDiagrams(ids)
          : Promise.resolve(new Map<string, Tag[]>()),
        snapshotRepo && ids.length > 0
          ? snapshotRepo.countNamedBatch(ids)
          : Promise.resolve(new Map<string, number>()),
      ]);
      return res.json({
        diagrams: diagrams.map((d) => ({
          ...formatDiagram(d, tagsMap.get(d.id)),
          namedSnapshotCount: snapshotCounts.get(d.id) ?? 0,
        })),
      });
    }),
  );

  router.get(
    "/:id",
    validateParams(uuidParams),
    asyncRoute(async (req, res) => {
      const diagram = await useCases.get.execute(String(req.params.id), req.authUser.id);
      if (tagRepo) {
        const tags = await tagRepo.listForDiagram(diagram.id);
        return res.json({ diagram: formatDiagram(diagram, tags) });
      }
      return res.json({ diagram: formatDiagram(diagram) });
    }),
  );

  router.post(
    "/",
    validate(createSchema),
    asyncRoute(async (req, res) => {
      const diagram = await useCases.create.execute({
        ownerId: req.authUser.id,
        title: req.body.title,
        workspaceId: req.body.workspaceId,
        folderId: req.body.folderId,
        elements: req.body.elements,
        appState: req.body.appState,
      });
      return res.status(201).json({ diagram: formatDiagram({ ...diagram, starred: false }) });
    }),
  );

  const thumbnailSchema = z.object({ thumbnail: z.string().min(1) });

  router.put(
    "/:id/thumbnail",
    validateParams(uuidParams),
    validate(thumbnailSchema),
    asyncRoute(async (req, res) => {
      await useCases.updateThumbnail.execute(
        String(req.params.id),
        req.authUser.id,
        req.body.thumbnail,
      );
      return res.json({ success: true });
    }),
  );

  router.post(
    "/:id/move",
    validateParams(uuidParams),
    validate(moveSchema),
    asyncRoute(async (req, res) => {
      await useCases.move.execute(
        String(req.params.id),
        req.authUser.id,
        req.body.folderId,
        req.body.workspaceId,
      );
      return res.json({ success: true });
    }),
  );

  router.patch(
    "/:id/star",
    validateParams(uuidParams),
    asyncRoute(async (req, res) => {
      const starred = req.body?.starred;
      if (typeof starred !== "boolean")
        return res.status(400).json({ error: "starred is required" });
      await useCases.toggleStar.execute(String(req.params.id), req.authUser.id, starred);
      return res.json({ success: true });
    }),
  );

  router.post(
    "/:id/duplicate",
    validateParams(uuidParams),
    asyncRoute(async (req, res) => {
      const diagram = await useCases.duplicate.execute(String(req.params.id), req.authUser.id);
      return res.status(201).json({ diagram: formatDiagram({ ...diagram, starred: false }) });
    }),
  );

  router.patch(
    "/:id",
    validateParams(uuidParams),
    validate(patchSchema),
    asyncRoute(async (req, res) => {
      const diagram = await useCases.update.execute(
        String(req.params.id),
        req.authUser.id,
        req.body,
      );
      return res.json({ diagram: formatDiagram(diagram) });
    }),
  );

  // A save from an open board whose socket is not in the room (ADR-037).
  router.post(
    "/:id/scene",
    validateParams(uuidParams),
    validate(saveSceneSchema),
    asyncRoute(async (req, res) => {
      const { revision, ...copy } = req.body as z.infer<typeof saveSceneSchema>;
      try {
        const { status } = await useCases.saveScene.executeOutsideRoom(
          String(req.params.id),
          req.authUser.id,
          { ...copy, revision: revision ?? undefined },
        );
        if (status === "saved") return res.json({ ok: true });
        return res.status(status === "stale" ? 409 : 404).json({ ok: false, reason: status });
      } catch (error: unknown) {
        if (!(error instanceof ForbiddenError)) throw error;
        return res.status(403).json({ ok: false, reason: "forbidden" });
      }
    }),
  );

  router.delete(
    "/:id",
    validateParams(uuidParams),
    asyncRoute(async (req, res) => {
      await useCases.delete.execute(String(req.params.id), req.authUser.id);
      return res.json({ success: true });
    }),
  );

  // Transfer ownership (bulk)
  const transferSchema = z.object({
    diagramIds: z.array(uuid()).min(1),
    newOwnerId: uuid(),
  });

  router.post(
    "/transfer-ownership",
    validate(transferSchema),
    asyncRoute(async (req, res) => {
      await useCases.transferOwnership.execute(
        req.body.diagramIds,
        req.authUser.id,
        req.body.newOwnerId,
      );
      return res.json({ success: true });
    }),
  );

  return router;
}

function parseFolderParam(folderParam: unknown): string | null | undefined {
  if (folderParam === "null") return null;
  if (typeof folderParam === "string") return folderParam;
  return undefined;
}
