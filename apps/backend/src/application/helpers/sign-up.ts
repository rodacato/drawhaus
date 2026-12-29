import type { User } from "../../domain/entities/user";
import type { SiteSettingsRepository } from "../../domain/ports/site-settings-repository";
import type { NewUser, UserRepository } from "../../domain/ports/user-repository";
import { requireOpenRegistration } from "./require-open-registration";

/**
 * Every account that nobody invited starts here. The first one is the admin and completes the
 * setup, or the setup lock keeps the instance closed. The others need an open registration.
 */
export async function signUp(
  users: UserRepository,
  siteSettings: SiteSettingsRepository,
  data: NewUser,
): Promise<User> {
  // Again only if the last person left in between, which makes this one the first.
  for (;;) {
    const first = await users.createFirst(data);
    if (first) {
      await siteSettings.update({ setupCompleted: true });
      return first;
    }
    requireOpenRegistration(await siteSettings.get());
    const next = await users.createNext(data);
    if (next) return next;
  }
}
