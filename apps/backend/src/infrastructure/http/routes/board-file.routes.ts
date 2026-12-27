import express, { Router, type Request, type RequestHandler, type Response } from "express";
import { z } from "zod";
import { uuid } from "../../uuid";
import type { BoardVisitor } from "../../../application/helpers/board-visitor";
import type { GetBoardFileUseCase } from "../../../application/use-cases/board-files/get-board-file";
import type { SaveBoardFileUseCase } from "../../../application/use-cases/board-files/save-board-file";
import { BOARD_FILE_TYPES } from "../../../domain/entities/board-file";
import { InvalidInputError } from "../../../domain/errors";
import { MAX_PAYLOAD_BYTES } from "../../payload-limit";
import { asyncPublicRoute, type AuthedRequest } from "../middleware/async-handler";
import { validateParams } from "../middleware/validate";

const fileId = z.string().regex(/^[\w-]{1,64}$/);
const diagramParams = z.object({ diagramId: uuid(), fileId });
const sharedParams = z.object({ token: z.string().min(1), fileId });

const readImage = express.raw({ type: [...BOARD_FILE_TYPES], limit: MAX_PAYLOAD_BYTES });

/**
 * The images of a board, for its members and for whoever has a share link. It has a rate limit of
 * its own, because opening one board can ask for many.
 */
export function createBoardFileRoutes(
  useCases: { get: GetBoardFileUseCase; save: SaveBoardFileUseCase },
  requireAuth: ReturnType<typeof import("../middleware/require-auth").createRequireAuth>,
) {
  const router = Router();

  const get = async (visitor: BoardVisitor, req: Request, res: Response) => {
    const { data, mimeType } = await useCases.get.execute(visitor, String(req.params.fileId));
    // Anyone who edits a board chooses these bytes, and an SVG opened as a page can run scripts.
    res.set({
      "Content-Type": mimeType,
      "Content-Disposition": "attachment",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, max-age=31536000, immutable",
    });
    return res.send(data);
  };

  const requireEditor =
    (visitorOf: (req: Request) => BoardVisitor): RequestHandler =>
    (req, res, next) =>
      asyncPublicRoute(async () => {
        await useCases.save.requireEditor(visitorOf(req));
        next();
      })(req, res, next);

  const save = async (visitor: BoardVisitor, req: Request, res: Response) => {
    const mimeType = BOARD_FILE_TYPES.find((type) => req.is(type));
    if (!mimeType || !Buffer.isBuffer(req.body) || req.body.byteLength === 0) {
      throw new InvalidInputError("The body must be an image");
    }
    const file = { id: String(req.params.fileId), mimeType, data: req.body };
    await useCases.save.execute(visitor, file);
    return res.status(204).end();
  };

  const serve = (path: string, visitorOf: (req: Request) => BoardVisitor) =>
    router
      .route(path)
      .get(asyncPublicRoute((req, res) => get(visitorOf(req), req, res)))
      .put(
        requireEditor(visitorOf),
        readImage,
        asyncPublicRoute((req, res) => save(visitorOf(req), req, res)),
      );

  router.use("/diagram/:diagramId/:fileId", requireAuth, validateParams(diagramParams));
  serve("/diagram/:diagramId/:fileId", (req) => ({
    kind: "user",
    userId: (req as AuthedRequest).authUser.id,
    diagramId: String(req.params.diagramId),
  }));

  router.use("/shared/:token/:fileId", validateParams(sharedParams));
  serve("/shared/:token/:fileId", (req) => ({
    kind: "guest",
    shareToken: String(req.params.token),
  }));

  return router;
}
