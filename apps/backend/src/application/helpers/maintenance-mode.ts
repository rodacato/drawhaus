import type { SiteSettingsRepository } from "../../domain/ports/site-settings-repository";

/** Maintenance mode in memory, for what cannot wait for the database, such as each event of a socket. */
export class MaintenanceMode {
  isOn = false;

  constructor(private readonly settings: SiteSettingsRepository) {}

  async refresh(): Promise<void> {
    this.isOn = (await this.settings.get()).maintenanceMode;
  }
}
