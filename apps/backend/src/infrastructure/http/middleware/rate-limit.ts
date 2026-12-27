import rateLimit from "express-rate-limit";
import { Router, type Request, type RequestHandler } from "express";
import { RedisStore } from "rate-limit-redis";
import type { Redis } from "ioredis";
import type { AuthedRequest } from "./async-handler";

const isTest = process.env.NODE_ENV === "test";

const passthrough: RequestHandler = (_req, _res, next) => next();

const TOO_MANY = "Too many requests, please try again later";
const WINDOW_MS = 60_000;

/** One client is an address, unless `clientOf` says otherwise. */
function createLimiter(
  max: number,
  prefix: string,
  redisClient?: Redis,
  { message = TOO_MANY, clientOf }: { message?: string; clientOf?: (req: Request) => string } = {},
): RequestHandler {
  if (isTest) return passthrough;
  return rateLimit({
    windowMs: WINDOW_MS,
    max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error: message },
    ...(clientOf ? { keyGenerator: clientOf } : {}),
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

const accountOf = (req: Request) => (req as AuthedRequest).authUser.id;

const createLimiters = (redis?: Redis) => ({
  auth: createLimiter(5, "auth", redis, { message: "Too many attempts, please try again later" }),
  general: createLimiter(60, "general", redis),
  // kamal-proxy polls /health every 10s; 120/min leaves room for monitors behind one IP.
  health: createLimiter(120, "health", redis),
  // Opening one board asks for each of its images.
  files: createLimiter(600, "files", redis),
  // An address can be a whole office, so this only bounds what comes without a session.
  board: createLimiter(1200, "board", redis),
  // Somebody who draws without a pause saves a scene and a thumbnail about 50 times a minute.
  boardSaves: createLimiter(240, "board-saves", redis, { clientOf: accountOf }),
  comments: createLimiter(120, "comments", redis, { clientOf: accountOf }),
});

// Swapped when Redis connects, behind the stable references that app.use() takes.
let limiters = createLimiters();
const limiter =
  (name: keyof typeof limiters): RequestHandler =>
  (req, res, next) =>
    limiters[name](req, res, next);

export const authLimiter = limiter("auth");
export const healthLimiter = limiter("health");
export const filesLimiter = limiter("files");
export const generalLimiter: RequestHandler = (req, res, next) =>
  res.locals.ownLimit ? next() : limiters.general(req, res, next);

/**
 * The limits of what an open board sends, per person. Mounted before the general one, which counts
 * by address and would let one person use up the requests of an office.
 */
export function createBoardLimits(requireAuth: RequestHandler): Router {
  const router = Router();
  const own = (name: keyof typeof limiters): RequestHandler[] => [
    limiter("board"),
    requireAuth,
    limiter(name),
    (_req, res, next) => {
      res.locals.ownLimit = true;
      next();
    },
  ];
  router.use(["/:id/scene", "/:id/thumbnail"], own("boardSaves"));
  router.use("/:id/comments", own("comments"));
  return router;
}

/** Call after Redis connects to upgrade limiters to shared Redis store */
export function upgradeRateLimiters(redisClient: Redis): void {
  if (isTest) return;
  limiters = createLimiters(redisClient);
}
