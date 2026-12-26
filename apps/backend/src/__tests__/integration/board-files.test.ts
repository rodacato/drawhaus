import test, { beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import express, { type NextFunction, type Request, type Response } from "express";
import request from "supertest";
import { GetBoardFileUseCase } from "../../application/use-cases/board-files/get-board-file";
import { SaveBoardFileUseCase } from "../../application/use-cases/board-files/save-board-file";
import { MAX_BOARD_FILES_BYTES } from "../../domain/entities/board-file";
import { errorHandler } from "../../infrastructure/http/middleware/error-handler";
import type { AuthedRequest } from "../../infrastructure/http/middleware/async-handler";
import { createBoardFileRoutes } from "../../infrastructure/http/routes/board-file.routes";
import { InMemoryBoardFileRepository } from "../fakes/in-memory-board-file-repository";
import { InMemoryDiagramRepository } from "../fakes/in-memory-diagram-repository";
import { InMemoryShareRepository } from "../fakes/in-memory-share-repository";

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

let files: InMemoryBoardFileRepository;
let shares: InMemoryShareRepository;
let diagrams: InMemoryDiagramRepository;
let diagramId: string;
let app: express.Express;

async function signedInBy(req: Request, res: Response, next: NextFunction): Promise<void> {
  const id = req.header("x-user");
  if (!id) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  (req as AuthedRequest).authUser = { id } as AuthedRequest["authUser"];
  next();
}

beforeEach(async () => {
  files = new InMemoryBoardFileRepository();
  shares = new InMemoryShareRepository();
  diagrams = new InMemoryDiagramRepository();
  diagramId = (await diagrams.create({ ownerId: "ana", title: "D" })).id;
  app = express();
  app.use((req, _res, next) => {
    req.log = { warn() {}, error() {} } as unknown as typeof req.log;
    next();
  });
  app.use(
    "/files",
    createBoardFileRoutes(
      {
        get: new GetBoardFileUseCase(files, diagrams, shares),
        save: new SaveBoardFileUseCase(files, diagrams, shares),
      },
      signedInBy,
    ),
  );
  app.use(errorHandler);
});

const put = (url: string, user = "", type = "image/png", body = PNG) =>
  request(app).put(`/files/${url}`).set("x-user", user).set("Content-Type", type).send(body);
const get = (url: string, user = "") => request(app).get(`/files/${url}`).set("x-user", user);

async function linkOf(role: "editor" | "viewer", expiresAt: Date | null = null) {
  return (await shares.create({ diagramId, createdBy: "ana", role, expiresAt })).token;
}

describe("board files", () => {
  test("an image comes back as it was, and cannot run as a page", async () => {
    assert.equal((await put(`diagram/${diagramId}/f1`, "ana")).status, 204);

    const image = await get(`diagram/${diagramId}/f1`, "ana");
    assert.equal(image.status, 200);
    assert.equal(image.type, "image/png");
    assert.deepEqual(image.body, PNG);
    assert.equal(image.get("Content-Disposition"), "attachment");
    assert.match(image.get("Content-Security-Policy")!, /sandbox/);
    assert.match(image.get("Cache-Control")!, /private/);
  });

  test("only who can edit the board adds images, and only who can open it reads them", async () => {
    const url = `diagram/${diagramId}/f1`;
    diagrams.members.push({ diagramId, userId: "leo", role: "viewer" });
    await put(url, "ana");

    assert.equal((await get(url, "leo")).status, 200);
    assert.equal((await put(`diagram/${diagramId}/f2`, "leo")).status, 403);
    assert.equal((await get(url, "eva")).status, 404);
    assert.equal((await put(url, "eva")).status, 404);
    assert.equal((await get(url)).status, 401);
  });

  test("a share link opens the images of its own board, with its own role", async () => {
    await put(`diagram/${diagramId}/f1`, "ana");
    const other = await diagrams.create({ ownerId: "ana", title: "Other" });
    await put(`diagram/${other.id}/secret`, "ana");
    const [viewer, editor] = [await linkOf("viewer"), await linkOf("editor")];
    const expired = await linkOf("editor", new Date(Date.now() - 1000));

    assert.equal((await get(`shared/${viewer}/f1`)).status, 200);
    assert.equal((await get(`shared/${viewer}/secret`)).status, 404);
    assert.equal((await put(`shared/${viewer}/f2`)).status, 403);
    assert.equal((await put(`shared/${editor}/f2`)).status, 204);
    files.unused.add("f1");
    assert.equal((await get(`shared/${viewer}/f1`)).status, 404);
    assert.equal((await get(`diagram/${diagramId}/f1`, "ana")).status, 200);
    assert.equal((await get(`shared/${expired}/f1`)).status, 410);
    assert.equal((await put(`shared/${expired}/f3`)).status, 410);
  });

  test("refuses what is not an image, and an image that is too large", async () => {
    const url = `diagram/${diagramId}/f1`;

    assert.equal((await put(url, "ana", "text/html")).status, 400);
    assert.equal((await put(url, "ana", "image/png", Buffer.alloc(0))).status, 400);
    assert.equal((await put(`diagram/${diagramId}/a.b`, "ana")).status, 400);
    const large = Buffer.alloc(6 * 1024 * 1024);
    assert.equal((await put(url, "ana", "image/png", large)).status, 413);
    assert.equal((await get(url, "ana")).status, 404);
  });

  test("a full board refuses more, but accepts again what it has", async () => {
    const data = Buffer.alloc(MAX_BOARD_FILES_BYTES);
    await files.add(diagramId, { id: "big", mimeType: "image/png", data });

    const refused = await put(`diagram/${diagramId}/f1`, "ana");
    assert.equal(refused.status, 400);
    assert.match(refused.body.error, /no room/);
    assert.equal((await put(`diagram/${diagramId}/big`, "ana")).status, 204);

    files.unused.add("big");
    assert.equal((await put(`diagram/${diagramId}/f1`, "ana")).status, 204);
  });
});
