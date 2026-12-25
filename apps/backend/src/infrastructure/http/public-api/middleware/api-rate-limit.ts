import rateLimit, { type Options } from "express-rate-limit";
import type { RequestHandler } from "express";
import { RedisStore } from "rate-limit-redis";
import type { Redis } from "ioredis";
import type { ApiKeyAuthedRequest } from "./require-api-key";

const isTest = process.env.NODE_ENV === "test";

const passthrough: RequestHandler = (_req, _res, next) => next();

function createLimiter(
  options: Partial<Options>,
  prefix: string,
  redisClient?: Redis,
): RequestHandler {
  if (isTest) return passthrough;
  return rateLimit({
    windowMs: 60_000,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    ...options,
    ...(redisClient
      ? {
          store: new RedisStore({
            sendCommand: (...args: string[]) =>
              redisClient.call(args[0], ...args.slice(1)) as Promise<number | string>,
            prefix: `rl:${prefix}:`,
          }),
        }
      : {}),
  });
}

// Runs before the key is checked, so it bounds the key lookups a client can cause. Higher than the
// per-key limit, because several keys may share one IP.
const createIpLimiter = (redisClient?: Redis) =>
  createLimiter(
    {
      max: 300,
      message: { error: "Too many requests, please try again later" },
    },
    "api-ip",
    redisClient,
  );

// Keyed by the validated key's id: a client can send any Authorization header it likes.
const createApiKeyLimiter = (redisClient?: Redis) =>
  createLimiter(
    {
      max: 60,
      keyGenerator: (req) => (req as ApiKeyAuthedRequest).apiKeyId,
      message: { error: "Rate limit exceeded. Maximum 60 requests per minute per API key" },
    },
    "api",
    redisClient,
  );

let _ipHandler = createIpLimiter();
let _apiKeyHandler = createApiKeyLimiter();

// Stable wrapper references for app.use()
/** Per IP. Mount before requireApiKey. */
export const apiIpRateLimiter: RequestHandler = (req, res, next) => _ipHandler(req, res, next);
/** Per API key. Mount after requireApiKey. */
export const apiKeyRateLimiter: RequestHandler = (req, res, next) => _apiKeyHandler(req, res, next);

/** Call after Redis connects to upgrade to shared Redis store */
export function upgradeApiRateLimiter(redisClient: Redis): void {
  if (isTest) return;
  _ipHandler = createIpLimiter(redisClient);
  _apiKeyHandler = createApiKeyLimiter(redisClient);
}
