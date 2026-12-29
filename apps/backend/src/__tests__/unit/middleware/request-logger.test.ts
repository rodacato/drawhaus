import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { requestLogger } from "../../../infrastructure/http/middleware/request-logger";

describe("requestLogger", () => {
  it("never writes the token of a link, also when no route answers", async () => {
    const logged: unknown[][] = [];
    const app = express();
    app.use((req, _res, next) => {
      req.log = { info: (...args: unknown[]) => logged.push(args) } as never;
      next();
    });
    app.use(requestLogger);

    await request(app).get("/api/auth/reset-password/s3cret");

    assert.equal(logged.length, 1);
    assert.doesNotMatch(JSON.stringify(logged), /s3cret/);
    assert.match(JSON.stringify(logged), /reset-password\/\[hidden\]/);
  });
});
