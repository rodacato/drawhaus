import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { pool } from "../../infrastructure/db";
import { PgSiteSettingsRepository } from "../../infrastructure/persistence/pg-site-settings-repository";
import { PgUserRepository } from "../../infrastructure/persistence/pg-user-repository";
import { useTestDatabase } from "./test-database";

useTestDatabase();

function runScript(name: string) {
  return promisify(execFile)("npx", ["tsx", path.resolve(__dirname, "../../scripts", name)]);
}

for (const script of ["db-seed.ts", "db-reset.ts"]) {
  describe(script, () => {
    it("leaves the setup completed and the registration open", async () => {
      await pool.query("UPDATE site_settings SET registration_open = false");

      await runScript(script);

      const settings = await new PgSiteSettingsRepository().get();
      assert.equal(await new PgUserRepository().count(), 2);
      assert.equal(settings.setupCompleted, true);
      assert.equal(settings.registrationOpen, true);
    });
  });
}
