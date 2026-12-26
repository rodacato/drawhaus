import { Router } from "express";
import { z } from "zod";
import type { GetLibraryUseCase } from "../../../application/use-cases/library/get-library";
import type { SaveLibraryUseCase } from "../../../application/use-cases/library/save-library";
import { asyncRoute } from "../middleware/async-handler";
import { validate } from "../middleware/validate";

// The editor restores each item when it loads them, so only their shape matters here. The limit of
// the request body is the limit of a library.
const saveSchema = z.object({
  items: z
    .array(
      z.looseObject({
        id: z.string().min(1).max(200),
        elements: z.array(z.looseObject({ type: z.string() })),
      }),
    )
    .max(2_000),
});

export function createLibraryRoutes(
  useCases: { get: GetLibraryUseCase; save: SaveLibraryUseCase },
  requireAuth: ReturnType<typeof import("../middleware/require-auth").createRequireAuth>,
) {
  const router = Router();
  router.use(requireAuth);

  router.get(
    "/",
    asyncRoute(async (req, res) => {
      return res.json({ items: await useCases.get.execute(req.authUser.id) });
    }),
  );

  router.put(
    "/",
    validate(saveSchema),
    asyncRoute(async (req, res) => {
      await useCases.save.execute(req.authUser.id, req.body.items);
      return res.json({ success: true });
    }),
  );

  return router;
}
