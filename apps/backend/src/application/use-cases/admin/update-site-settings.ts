import type { SiteSettingsRepository } from "../../../domain/ports/site-settings-repository";
import type { MaintenanceMode } from "../../helpers/maintenance-mode";
import type { SiteSettings } from "../../../domain/entities/site-settings";

export class UpdateSiteSettingsUseCase {
  constructor(
    private readonly settings: SiteSettingsRepository,
    private readonly maintenance: MaintenanceMode,
  ) {}

  async execute(data: Partial<SiteSettings>) {
    const updated = await this.settings.update(data);
    this.maintenance.isOn = updated.maintenanceMode;
    return updated;
  }
}
