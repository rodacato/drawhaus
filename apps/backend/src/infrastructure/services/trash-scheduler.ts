import cron, { type ScheduledTask } from "node-cron";
import type { PurgeTrashUseCase } from "../../application/use-cases/trash/purge-trash";
import { logger } from "../logger";

const SCHEDULE = "17 * * * *";

let task: ScheduledTask | null = null;

export function startTrashScheduler(purge: PurgeTrashUseCase): void {
  stopTrashScheduler();
  task = cron.schedule(SCHEDULE, async () => {
    try {
      const count = await purge.execute();
      if (count > 0) logger.info({ count }, "Old diagrams of the trash deleted");
    } catch (err) {
      logger.error({ err }, "The trash could not be purged");
    }
  });
}

export function stopTrashScheduler(): void {
  // destroy(), not stop(): v4 keeps stopped tasks in its registry, so every restart would leak one.
  void task?.destroy();
  task = null;
}
