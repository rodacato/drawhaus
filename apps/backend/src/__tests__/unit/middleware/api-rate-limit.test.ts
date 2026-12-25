import { describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import type { ValidateApiKeyUseCase } from "../../../application/use-cases/api-keys/validate-api-key";
import {
  apiIpRateLimiter,
  apiKeyRateLimiter,
} from "../../../infrastructure/http/public-api/middleware/api-rate-limit";
import { createRequireApiKey } from "../../../infrastructure/http/public-api/middleware/require-api-key";

const KEY_LIMIT = 60;
const IP_LIMIT = 300;

const validateApiKey = {
  execute: async (rawKey: string) => {
    if (!rawKey.startsWith("dhk_valid")) throw new Error("Invalid API key");
    return { user: { id: "u1" }, workspaceId: "w1", apiKeyId: rawKey };
  },
} as unknown as ValidateApiKeyUseCase;

const app = express();
app.set("trust proxy", 1);
app.use(apiIpRateLimiter, createRequireApiKey(validateApiKey), apiKeyRateLimiter);
app.get("/", (_req, res) => {
  res.json({ ok: true });
});

async function call(ip: string, rawKey: string): Promise<number> {
  const res = await request(app)
    .get("/")
    .set("X-Forwarded-For", ip)
    .set("Authorization", `Bearer ${rawKey}`);
  return res.status;
}

describe("public API rate limits", () => {
  it("stops a client that sends a different invalid key each time", async () => {
    for (let i = 0; i < IP_LIMIT; i++) assert.equal(await call("192.0.2.1", `dhk_guess${i}`), 401);

    assert.equal(await call("192.0.2.1", "dhk_another"), 429);
  });

  it("counts the addresses of one IPv6 network as one client", async () => {
    for (let i = 0; i < IP_LIMIT; i++) {
      assert.equal(await call(`2001:db8:1:1::${i.toString(16)}`, "dhk_guess"), 401);
    }

    assert.equal(await call("2001:db8:1:1::ffff", "dhk_guess"), 429);
  });

  it("limits a valid key from any address, and no other key", async () => {
    for (let i = 0; i < KEY_LIMIT; i++) {
      assert.equal(await call(`198.51.100.${i}`, "dhk_valid_a"), 200);
    }

    assert.equal(await call("198.51.100.200", "dhk_valid_a"), 429);
    assert.equal(await call("198.51.100.200", "dhk_valid_b"), 200);
  });

  it("serves a burst from several valid keys that share an IP", async () => {
    const burst = ["dhk_valid_c", "dhk_valid_d", "dhk_valid_e"].flatMap((key) =>
      Array.from({ length: 25 }, () => call("203.0.113.1", key)),
    );

    assert.deepEqual(new Set(await Promise.all(burst)), new Set([200]));
  });
});
