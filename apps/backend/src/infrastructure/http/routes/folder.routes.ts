import { Router } from "express";
import { z } from "zod";
import { uuid } from "../../uuid";
import type { CreateFolderUseCase } from "../../../application/use-cases/folders/create-folder";
import type { ListFoldersUseCase } from "../../../application/use-cases/folders/list-folders";
import type { UpdateFolderUseCase } from "../../../application/use-cases/folders/update-folder";
import type { DeleteFolderUseCase } from "../../../application/use-cases/folders/delete-folder";
import { asyncRoute } from "../middleware/async-handler";
import { validate, validateParams } from "../middleware/validate";

const uuidParams = z.object({ id: uuid() });

const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  workspaceId: uuid().nullable().optional(),
});

const updateSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .nullable(),
    letters: z
      .string()
      .regex(/^[\p{L}\p{N}]{1,3}$/u)
      .nullable(),
    // The app has the drawings, so it knows the names. One that it does not know shows the letters.
    icon: z
      .string()
      .regex(/^[a-z-]{1,30}$/)
      .nullable(),
  })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, "Nothing to change");

export function createFolderRoutes(
  useCases: {
    create: CreateFolderUseCase;
    list: ListFoldersUseCase;
    update: UpdateFolderUseCase;
    delete: DeleteFolderUseCase;
  },
  requireAuth: ReturnType<typeof import("../middleware/require-auth").createRequireAuth>,
) {
  const router = Router();
  router.use(requireAuth);

  router.get(
    "/",
    asyncRoute(async (req, res) => {
      const workspaceId =
        typeof req.query.workspaceId === "string" ? req.query.workspaceId : undefined;
      const folders = await useCases.list.execute(req.authUser.id, workspaceId);
      return res.json({ folders });
    }),
  );

  router.post(
    "/",
    validate(createSchema),
    asyncRoute(async (req, res) => {
      const folder = await useCases.create.execute(
        req.authUser.id,
        req.body.name,
        req.body.workspaceId,
      );
      return res.status(201).json({ folder });
    }),
  );

  router.patch(
    "/:id",
    validateParams(uuidParams),
    validate(updateSchema),
    asyncRoute(async (req, res) => {
      const folder = await useCases.update.execute(
        String(req.params.id),
        req.authUser.id,
        req.body,
      );
      return res.json({ folder });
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

  return router;
}
