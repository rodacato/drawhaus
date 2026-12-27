import type { MaintenanceMode } from "../../application/helpers/maintenance-mode";
import { logger } from "../logger";

const REFRESH_MS = 5_000;

let timer: ReturnType<typeof setInterval> | null = null;

/** Learns of a change made in another container. When the database does not answer, nothing changes. */
export async function startMaintenanceWatch(maintenance: MaintenanceMode): Promise<void> {
  stopMaintenanceWatch();
  const refresh = () =>
    maintenance.refresh().catch((err: unknown) => {
      logger.warn({ err }, "maintenance mode not refreshed");
    });
  await refresh();
  timer = setInterval(() => void refresh(), REFRESH_MS);
}

export function stopMaintenanceWatch(): void {
  if (timer) clearInterval(timer);
  timer = null;
}
