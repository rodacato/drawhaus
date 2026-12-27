import type { SiteSettings } from "../../domain/entities/site-settings";
import { ForbiddenError, MaintenanceError } from "../../domain/errors";

/** For a sign-in that would create an account. */
export function requireOpenRegistration(settings: SiteSettings): void {
  if (settings.maintenanceMode) throw new MaintenanceError();
  if (!settings.registrationOpen) throw new ForbiddenError();
}
