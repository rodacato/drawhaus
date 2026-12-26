import { Worker } from "node:worker_threads";

const CHECK_EVERY_MS = 50;

/**
 * Ends the process when it holds too much memory. The heap limit of Node does not count what the
 * canvas and the fonts take, and a thread can look while the main one is busy with a board.
 */
export function limitMemory(maxBytes: number): void {
  const watch = `setInterval(() => {
    if (process.memoryUsage.rss() > ${maxBytes}) process.kill(process.pid, "SIGKILL");
  }, ${CHECK_EVERY_MS});`;
  new Worker(watch, { eval: true }).unref();
}
