import { fork, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { PaintReply, PaintRequest } from "./protocol.js";

/** The board cannot be drawn. The message is written for whoever asked for the image. */
export class BoardImageError extends Error {}

/** Too many images wait to be drawn. */
export class PainterBusyError extends Error {}

export interface PngOptions {
  /** The longest side, in pixels. A smaller board is not made larger. */
  maxSize: number;
  timeoutMs?: number;
}

const START_TIMEOUT_MS = 30_000;
const TIMEOUT_MS = 5_000;
const IDLE_MS = 60_000;
const MAX_WAITING = 20;
const MAX_ELEMENTS = 5_000;
const MAX_POINTS = 50_000;
const MAX_TEXT = 200_000;
const MAX_LENGTH = 5_000_000;
const MAX_HEAP_MB = 256;

let child: Promise<ChildProcess> | null = null;
let idle: NodeJS.Timeout | undefined;
let queue: Promise<unknown> = Promise.resolve();
let waiting = 0;

/**
 * Draws a board as a PNG, the way the editor exports it.
 *
 * Whoever can edit a board decides what is drawn, and some boards use up all the memory. So another
 * process does it, one image at a time, and it can be stopped without stopping the server. It ends
 * after a minute without work, because it holds about 170 MB.
 */
export async function drawPng(
  elements: readonly unknown[],
  { maxSize, timeoutMs = TIMEOUT_MS }: PngOptions,
): Promise<Buffer> {
  const visible = elements.filter((el) => el && !(el as { isDeleted?: boolean }).isDeleted);
  if (visible.length === 0) throw new BoardImageError("The board is empty.");
  if (visible.length > MAX_ELEMENTS || !isDrawable(visible)) throw tooLarge();
  if (waiting >= MAX_WAITING) throw new PainterBusyError("Too many images are being drawn.");

  // As text, a board that waits takes much less memory here.
  const board = JSON.stringify(visible);
  if (board.length > MAX_LENGTH) throw tooLarge();

  waiting++;
  const result = queue.then(() => paint({ board, maxSize }, timeoutMs));
  queue = result.catch(() => {}).finally(() => waiting--);
  return result;
}

const tooLarge = () => new BoardImageError("The board is too large to draw as an image.");

function isDrawable(elements: readonly unknown[]): boolean {
  let points = 0;
  let text = 0;
  for (const el of elements as { points?: unknown; text?: unknown }[]) {
    if (Array.isArray(el.points)) points += el.points.length;
    if (typeof el.text === "string") text += el.text.length;
  }
  return points <= MAX_POINTS && text <= MAX_TEXT;
}

async function paint(request: PaintRequest, timeoutMs: number): Promise<Buffer> {
  clearTimeout(idle);
  const painter = await (child ??= start());
  return new Promise((resolve, reject) => {
    const release = () => {
      clearTimeout(timer);
      painter.off("message", onMessage).off("exit", onExit).off("error", discard);
    };
    const discard = (error: Error) => {
      release();
      stop(painter);
      reject(error);
    };
    const onMessage = (reply: PaintReply) => {
      release();
      idle = setTimeout(() => stop(painter), IDLE_MS).unref();
      if ("png" in reply) resolve(Buffer.from(reply.png));
      else reject(new Error(reply.error));
    };
    // Once it is ready, it only ends by itself when a board used up its memory.
    const onExit = () => discard(tooLarge());

    const timer = setTimeout(() => discard(tooLarge()), timeoutMs);
    painter.on("message", onMessage).on("exit", onExit).on("error", discard);
    painter.send(request, (error) => error && discard(error));
  });
}

/** Loading the editor takes a while on a slow server, and it is not the fault of the board. */
function start(): Promise<ChildProcess> {
  const painter = fork(fileURLToPath(new URL("./child.js", import.meta.url)), {
    // The secrets of the server stay out of it.
    env: {},
    execArgv: [`--max-old-space-size=${MAX_HEAP_MB}`],
    serialization: "advanced",
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  });
  return new Promise((resolve, reject) => {
    const fail = (reason: string) => {
      clearTimeout(timer);
      stop(painter);
      reject(new Error(`The painter did not start: ${reason}`));
    };
    const timer = setTimeout(() => fail("it took too long"), START_TIMEOUT_MS);
    const onExit = (code: number | null) => fail(`it ended with code ${code}`);
    painter.on("error", (error) => fail(error.message)).on("exit", onExit);
    painter.once("message", () => {
      clearTimeout(timer);
      painter.off("exit", onExit).on("exit", () => (child = null));
      // An idle painter must not keep the server from ending.
      painter.unref();
      painter.channel?.unref();
      resolve(painter);
    });
  });
}

/** There is only one painter at a time, so the next image starts another. */
function stop(painter: ChildProcess): void {
  child = null;
  painter.removeAllListeners("exit").kill("SIGKILL");
}
