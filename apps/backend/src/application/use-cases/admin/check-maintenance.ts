import type { SessionRepository } from "../../../domain/ports/session-repository";
import type { SiteSettingsRepository } from "../../../domain/ports/site-settings-repository";

export type MaintenanceVerdict = "open" | "closed" | "session-ended";

export class CheckMaintenanceUseCase {
  constructor(
    private readonly settings: SiteSettingsRepository,
    private readonly sessions: SessionRepository,
  ) {}

  /** An admin goes on, to be able to turn it off. */
  async execute(sessionToken: string | null): Promise<MaintenanceVerdict> {
    const { maintenanceMode } = await this.settings.get();
    if (!maintenanceMode) return "open";
    if (!sessionToken) return "closed";
    const user = await this.sessions.findUserByToken(sessionToken);
    if (!user) return "session-ended";
    return user.role === "admin" && !user.disabled ? "open" : "closed";
  }
}
