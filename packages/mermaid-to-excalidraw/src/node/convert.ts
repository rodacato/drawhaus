import { Worker } from "node:worker_threads";

export type WorkerRequest = { code: string; maxTextSize?: number };

export type WorkerReply =
  | { elements: unknown[] }
  | { problem: "not-editable" | "empty" | "invalid" | "too-large"; detail?: string };

/** The diagram cannot be drawn as it was sent. The message is written for whoever sent it. */
export class DiagramCodeError extends Error {}

/** Too many diagrams wait to be drawn. */
export class ConverterBusyError extends Error {}

const TIMEOUT_MS = 5_000;
const MAX_WAITING = 10;
const EDITABLE =
  "flowchart, sequenceDiagram, classDiagram, stateDiagram, erDiagram, mindmap, gantt, timeline and quadrantChart";

let worker: Worker | null = null;
let queue: Promise<unknown> = Promise.resolve();
let waiting = 0;

/**
 * Converts Mermaid code into Excalidraw elements outside a browser.
 *
 * One thread does it, a diagram at a time, so code that never ends can be stopped without
 * stopping the server.
 */
export async function mermaidToElements(
  code: string,
  { timeoutMs = TIMEOUT_MS, maxTextSize }: { timeoutMs?: number; maxTextSize?: number } = {},
): Promise<unknown[]> {
  if (waiting >= MAX_WAITING) throw new ConverterBusyError("Too many diagrams are being drawn.");
  waiting++;
  const result = queue.then(() => convert({ code, maxTextSize }, timeoutMs));
  queue = result.catch(() => {}).finally(() => waiting--);
  return result;
}

const tooLarge = () =>
  new DiagramCodeError("The diagram is too large to draw. Split it into smaller ones.");

async function convert(request: WorkerRequest, timeoutMs: number): Promise<unknown[]> {
  const reply = await ask(request, timeoutMs);
  if ("elements" in reply) return reply.elements;
  switch (reply.problem) {
    case "not-editable":
      throw new DiagramCodeError(
        `This type of diagram cannot be drawn as editable elements. Use one of: ${EDITABLE}.`,
      );
    case "empty":
      throw new DiagramCodeError("The Mermaid code has nothing to draw.");
    case "too-large":
      throw tooLarge();
    case "invalid":
      throw new DiagramCodeError(`The Mermaid code is not valid. ${reply.detail ?? ""}`.trim());
  }
}

function ask(request: WorkerRequest, timeoutMs: number): Promise<WorkerReply> {
  return new Promise((resolve, reject) => {
    const thread = (worker ??= start());
    const release = () => {
      clearTimeout(timer);
      thread.off("message", onMessage).off("error", onError).off("exit", onExit).unref();
    };
    const discard = (error: Error) => {
      release();
      worker = null;
      void thread.terminate();
      reject(error);
    };
    const onMessage = (reply: WorkerReply) => {
      release();
      resolve(reply);
    };
    const onError = (error: NodeJS.ErrnoException) =>
      discard(error.code === "ERR_WORKER_OUT_OF_MEMORY" ? tooLarge() : error);
    const onExit = (code: number) => discard(new Error(`The converter stopped (${code})`));

    const timer = setTimeout(() => discard(tooLarge()), timeoutMs);
    thread.on("message", onMessage).on("error", onError).on("exit", onExit).ref();
    thread.postMessage(request);
  });
}

function start(): Worker {
  const thread = new Worker(new URL("./worker.js", import.meta.url), {
    env: {},
    resourceLimits: { maxOldGenerationSizeMb: 256 },
  });
  const forget = () => {
    if (worker === thread) worker = null;
  };
  // It can also fail between two diagrams, and an error that nobody listens to stops the server.
  return thread.on("error", forget).on("exit", forget);
}
