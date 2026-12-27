import { Router } from "express";
import { z } from "zod";
import { uuid } from "../../uuid";
import type { DeleteForeverUseCase } from "../../../application/use-cases/trash/delete-forever";
import type { ListTrashUseCase } from "../../../application/use-cases/trash/list-trash";
import type { RestoreDiagramUseCase } from "../../../application/use-cases/trash/restore-diagram";
import { purgeDate } from "../../../domain/entities/diagram";
import { asyncRoute } from "../middleware/async-handler";
import { validateParams } from "../middleware/validate";

const uuidParams = z.object({ id: uuid() });

export function createTrashRoutes(
  useCases: {
    list: ListTrashUseCase;
    restore: RestoreDiagramUseCase;
    deleteForever: DeleteForeverUseCase;
  },
  requireAuth: ReturnType<typeof import("../middleware/require-auth").createRequireAuth>,
) {
  const router = Router();
  router.use(requireAuth);

  router.get(
    "/",
    asyncRoute(async (req, res) => {
      const diagrams = await useCases.list.execute(req.authUser.id);
      return res.json({
        diagrams: diagrams.map(({ id, title, thumbnail, workspaceId, deletedAt }) => ({
          id,
          title,
          thumbnail,
          workspaceId,
          deletedAt: deletedAt.toISOString(),
          purgeAt: purgeDate(deletedAt).toISOString(),
        })),
      });
    }),
  );

  router.post(
    "/:id/restore",
    validateParams(uuidParams),
    asyncRoute(async (req, res) => {
      await useCases.restore.execute(String(req.params.id), req.authUser.id);
      return res.json({ success: true });
    }),
  );

  router.delete(
    "/:id",
    validateParams(uuidParams),
    asyncRoute(async (req, res) => {
      await useCases.deleteForever.execute(String(req.params.id), req.authUser.id);
      return res.json({ success: true });
    }),
  );

  return router;
}
