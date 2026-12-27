import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import request from "supertest";
import type { AuthedRequest } from "../../../infrastructure/http/middleware/async-handler";
import {
  createBoardLimits,
  generalLimiter,
} from "../../../infrastructure/http/middleware/rate-limit";

const GENERAL_LIMIT = 60;
const SAVES_LIMIT = 240;
const COMMENTS_LIMIT = 120;
const ADDRESS_LIMIT = 1200;

const requireAuth: RequestHandler = (req, res, next) => {
  const id = req.headers.authorization;
  if (!id) {
    res.status(401).end();
    return;
  }
  (req as AuthedRequest).authUser = { id } as AuthedRequest["authUser"];
  next();
};

function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use("/api/diagrams", createBoardLimits(requireAuth));
  app.use("/api", generalLimiter);
  app.use((_req, res) => {
    res.json({ ok: true });
  });
  return app;
}
const app = createApp();

const call = async (ip: string, user: string | null, path: string) => {
  const req = request(app).post(path).set("X-Forwarded-For", ip);
  return (await (user ? req.set("Authorization", user) : req)).status;
};
async function times(count: number, send: () => Promise<number>) {
  const statuses = new Set<number>();
  for (let i = 0; i < count; i++) statuses.add(await send());
  return statuses;
}

describe("limits of an open board", () => {
  it("lets an office save and comment after the general limit is used up", async () => {
    const ip = "192.0.2.10";
    await times(GENERAL_LIMIT, () => call(ip, "ana", "/api/folders"));
    assert.equal(await call(ip, "ana", "/api/folders"), 429);

    for (const user of ["ana", "bob", "eve"]) {
      for (const path of ["scene", "thumbnail", "comments", "comments/t1/replies"]) {
        const statuses = await times(30, () => call(ip, user, `/api/diagrams/d1/${path}`));
        assert.deepEqual(statuses, new Set([200]));
      }
    }
  });

  it("bounds each person, from any address, and nobody else", async () => {
    const save = (user: string, ip: string) => call(ip, user, "/api/diagrams/d1/scene");
    await times(SAVES_LIMIT, () => save("max", "192.0.2.20"));
    assert.equal(await save("max", "192.0.2.21"), 429);
    assert.equal(await call("192.0.2.20", "max", "/api/diagrams/d2/thumbnail"), 429);
    assert.equal(await save("zoe", "192.0.2.20"), 200);

    const comment = () => call("192.0.2.20", "max", "/api/diagrams/d1/comments");
    assert.deepEqual(await times(COMMENTS_LIMIT, comment), new Set([200]));
    assert.equal(await comment(), 429);
  });

  it("bounds an address that has no session", async () => {
    const save = () => call("192.0.2.30", null, "/api/diagrams/d1/scene");
    assert.deepEqual(await times(ADDRESS_LIMIT, save), new Set([401]));
    assert.equal(await save(), 429);
  });

  it("leaves the rest of a diagram under the general limit", async () => {
    const open = () => call("192.0.2.40", "ana", "/api/diagrams/d1");
    await times(GENERAL_LIMIT, open);
    assert.equal(await open(), 429);
  });
});
