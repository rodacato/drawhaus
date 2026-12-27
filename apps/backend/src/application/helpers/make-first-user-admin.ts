import type { User } from "../../domain/entities/user";
import type { SiteSettingsRepository } from "../../domain/ports/site-settings-repository";
import type { UserRepository } from "../../domain/ports/user-repository";

/** Every way to create the first user ends here, or the setup lock keeps the instance closed. */
export async function makeFirstUserAdmin(
  users: UserRepository,
  siteSettings: SiteSettingsRepository,
  user: User,
): Promise<void> {
  await users.adminUpdate(user.id, { role: "admin" });
  user.role = "admin";
  await siteSettings.update({ setupCompleted: true });
}
