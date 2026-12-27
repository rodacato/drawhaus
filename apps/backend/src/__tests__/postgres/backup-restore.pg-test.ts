import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { gunzipSync, gzipSync } from "node:zlib";
import { Client } from "pg";
import { config } from "../../infrastructure/config";
import { MIGRATIONS_DIR, runMigrations } from "../../infrastructure/db";
import { assertTestDatabase } from "./test-database";

// The service reads BACKUP_PATH when it loads, so it has to be set before the require.
const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), "drawhaus-restore-"));
process.env.BACKUP_PATH = backupDir;
type BackupService = typeof import("../../infrastructure/services/backup-service");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const service = require("../../infrastructure/services/backup-service") as BackupService;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { runner } = require("node-pg-migrate") as {
  runner: (options: Record<string, unknown>) => Promise<unknown>;
};

const LAST_MIGRATION_OF_0_14_0 = "1789171200000_webhooks";
const APP_ROLE = "drawhaus_restore_app";
const APP_DATABASE = "drawhaus_restore_app_test";

const adminUrl = config.databaseUrl;
const appUrl = (() => {
  const url = new URL(adminUrl);
  url.username = APP_ROLE;
  url.password = "app";
  url.pathname = `/${APP_DATABASE}`;
  return url.toString();
})();

async function sql(databaseUrl: string, text: string) {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return await client.query(text);
  } finally {
    await client.end();
  }
}

const emptySchema = (databaseUrl: string) =>
  sql(databaseUrl, "DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public");

const addDiagram = (databaseUrl: string) =>
  sql(
    databaseUrl,
    "INSERT INTO users (email, name) VALUES ('ana@test.local', 'Ana'); " +
      "INSERT INTO diagrams (owner_id, title) SELECT id, 'in the backup' FROM users",
  );

async function titles(databaseUrl: string): Promise<string[]> {
  const { rows } = await sql(databaseUrl, "SELECT title FROM diagrams ORDER BY title");
  return rows.map((row) => row.title);
}

async function appliedMigrations(databaseUrl: string): Promise<string[]> {
  const { rows } = await sql(databaseUrl, "SELECT name FROM schema_migrations ORDER BY id");
  return rows.map((row) => row.name);
}

const allMigrations = fs
  .readdirSync(MIGRATIONS_DIR)
  .map((file) => path.parse(file).name)
  .sort((a, b) => a.localeCompare(b));

/** Backs up, then changes the title, so a test can tell the restored data from the live one. */
async function backUpThenChange(databaseUrl: string): Promise<string> {
  const { filename } = await service.createBackup(databaseUrl);
  await sql(databaseUrl, "UPDATE diagrams SET title = 'changed later'");
  return filename;
}

function writeBackup(name: string, contents: Buffer | string): string {
  fs.writeFileSync(path.join(backupDir, name), contents);
  return name;
}

const readBackup = (name: string) =>
  gunzipSync(fs.readFileSync(path.join(backupDir, name))).toString();

describe("restoreBackup", () => {
  before(async () => {
    assertTestDatabase(adminUrl);
    await sql(adminUrl, `DROP DATABASE IF EXISTS ${APP_DATABASE}`);
    await sql(adminUrl, `DROP ROLE IF EXISTS ${APP_ROLE}`);
    await sql(adminUrl, `CREATE ROLE ${APP_ROLE} LOGIN NOSUPERUSER PASSWORD 'app'`);
    await sql(adminUrl, `CREATE DATABASE ${APP_DATABASE} OWNER ${APP_ROLE}`);
  });

  beforeEach(() => {
    for (const file of fs.readdirSync(backupDir)) fs.unlinkSync(path.join(backupDir, file));
  });

  after(async () => {
    fs.rmSync(backupDir, { recursive: true, force: true });
    await sql(adminUrl, `DROP DATABASE IF EXISTS ${APP_DATABASE}`);
    await sql(adminUrl, `DROP ROLE IF EXISTS ${APP_ROLE}`);
    // The other files expect the current schema.
    await emptySchema(adminUrl);
    await runMigrations(adminUrl);
  });

  for (const [user, databaseUrl] of [
    ["a superuser", adminUrl],
    ["the owner of the database, not a superuser", appUrl],
  ]) {
    describe(`as ${user}`, () => {
      beforeEach(() => emptySchema(databaseUrl));

      it("brings back the data of a backup of the same version, twice in a row", async () => {
        await runMigrations(databaseUrl);
        await addDiagram(databaseUrl);
        const filename = await backUpThenChange(databaseUrl);

        await service.restoreBackup(filename, { databaseUrl });
        assert.deepEqual(await titles(databaseUrl), ["in the backup"]);

        await service.restoreBackup(await backUpThenChange(databaseUrl), { databaseUrl });
        assert.deepEqual(await titles(databaseUrl), ["in the backup"]);
        assert.deepEqual(await appliedMigrations(databaseUrl), allMigrations);
      });

      it("brings back a backup of 0.14.0 and takes it to the current schema", async () => {
        await runner({
          databaseUrl,
          dir: MIGRATIONS_DIR,
          migrationsTable: "schema_migrations",
          direction: "up",
          count: allMigrations.indexOf(LAST_MIGRATION_OF_0_14_0) + 1,
          log: () => {},
        });
        assert.equal((await appliedMigrations(databaseUrl)).at(-1), LAST_MIGRATION_OF_0_14_0);
        await addDiagram(databaseUrl);
        const { filename } = await service.createBackup(databaseUrl);
        await runMigrations(databaseUrl);
        await sql(databaseUrl, "UPDATE diagrams SET title = 'changed later'");

        await service.restoreBackup(filename, { databaseUrl });

        assert.deepEqual(await titles(databaseUrl), ["in the backup"]);
        assert.deepEqual(await appliedMigrations(databaseUrl), allMigrations);
        const { rows } = await sql(
          databaseUrl,
          "SELECT extname FROM pg_extension WHERE extname = 'pgcrypto'",
        );
        assert.equal(rows.length, 1);
      });
    });
  }

  it("keeps the older backups when the command is told to, and only then", async () => {
    await emptySchema(adminUrl);
    await runMigrations(adminUrl);
    const old = writeBackup("drawhaus_2020-01-01T00-00-00.sql.gz", "old");
    fs.utimesSync(path.join(backupDir, old), new Date("2020-01-01"), new Date("2020-01-01"));
    const run = (...args: string[]) =>
      promisify(execFile)(
        process.execPath,
        ["--import", "tsx", path.resolve(__dirname, "../../scripts/db-backup.ts"), ...args],
        { env: { ...process.env, BACKUP_PATH: backupDir } },
      );

    await run("--keep-old");
    assert.ok(fs.existsSync(path.join(backupDir, old)));

    await run();
    assert.ok(!fs.existsSync(path.join(backupDir, old)));
  });

  describe("when it cannot restore", () => {
    let filename: string;

    beforeEach(async () => {
      await emptySchema(adminUrl);
      await runMigrations(adminUrl);
      await addDiagram(adminUrl);
      filename = await backUpThenChange(adminUrl);
    });

    async function assertRefused(name: string, reason: RegExp, options = {}) {
      await assert.rejects(service.restoreBackup(name, options), (err: Error) => {
        assert.match(err.message, reason);
        assert.match(err.message, /database was not changed/);
        return true;
      });
      assert.deepEqual(await titles(adminUrl), ["changed later"]);
      assert.deepEqual(await appliedMigrations(adminUrl), allMigrations);
    }

    it("refuses a truncated file", async () => {
      const whole = fs.readFileSync(path.join(backupDir, filename));
      const cut = writeBackup("cut.sql.gz", whole.subarray(0, whole.length - 200));
      await assertRefused(cut, /damaged or incomplete/);
    });

    it("refuses a dump that ends before its closing comment", async () => {
      const dump = readBackup(filename);
      const cut = writeBackup("cut.sql.gz", gzipSync(dump.slice(0, dump.length / 2)));
      await assertRefused(cut, /not a complete backup/);
    });

    it("refuses the dump of another application", async () => {
      const dump = readBackup(filename).replace(
        "COPY public.schema_migrations",
        "COPY public.other",
      );
      await assertRefused(writeBackup("other.sql.gz", gzipSync(dump)), /not a Drawhaus backup/);
    });

    it("refuses a file that does not exist", async () => {
      await assertRefused("missing.sql.gz", /missing\.sql\.gz.*not found/);
    });

    it("refuses a backup of a newer version", async () => {
      await sql(
        adminUrl,
        "INSERT INTO schema_migrations (name, run_on) VALUES ('1999999999999_future', now())",
      );
      const { filename: newer } = await service.createBackup(adminUrl);
      await sql(adminUrl, "DELETE FROM schema_migrations WHERE name = '1999999999999_future'");
      await assertRefused(newer, /newer version of Drawhaus.*1999999999999_future/);
    });

    it("leaves the data as it was when the backup fails halfway", async () => {
      const broken = readBackup(filename).replace(
        "-- PostgreSQL database dump complete",
        "SELECT no_such_function();\n--\n-- PostgreSQL database dump complete",
      );
      await assertRefused(writeBackup("broken.sql.gz", gzipSync(broken)), /no_such_function/);
    });

    it("leaves the data as it was when psql itself stops on a command it does not know", async () => {
      const broken = readBackup(filename).replace(
        "-- PostgreSQL database dump complete",
        "\n\\nosuchcommand\n--\n-- PostgreSQL database dump complete",
      );
      await assertRefused(writeBackup("broken.sql.gz", gzipSync(broken)), /backslash|command/);
    });

    it("gives up when something else holds the tables", async () => {
      const other = new Client({ connectionString: adminUrl });
      await other.connect();
      try {
        await other.query("BEGIN; SELECT * FROM diagrams");
        await assertRefused(filename, /Stop the backend/, { lockTimeoutMs: 300 });
      } finally {
        await other.end();
      }
    });

    it("says that the data was restored when only the migrations fail", async () => {
      // A gap in the applied migrations makes the runner refuse to go on.
      await sql(adminUrl, `DELETE FROM schema_migrations WHERE name = '${allMigrations[0]}'`);
      await sql(adminUrl, "UPDATE diagrams SET title = 'in the second backup'");
      const { filename: odd } = await service.createBackup(adminUrl);
      await sql(adminUrl, "UPDATE diagrams SET title = 'changed later'");

      await assert.rejects(
        service.restoreBackup(odd),
        /data was restored, but the migrations .* were not applied/,
      );
      assert.deepEqual(await titles(adminUrl), ["in the second backup"]);
    });

    it("makes the command exit with an error, and with 0 when it works", async () => {
      const run = (name: string) =>
        promisify(execFile)(
          process.execPath,
          ["--import", "tsx", path.resolve(__dirname, "../../scripts/db-restore.ts"), name],
          { env: { ...process.env, BACKUP_PATH: backupDir } },
        );
      const broken = readBackup(filename).replace(
        "-- PostgreSQL database dump complete",
        "SELECT no_such_function();\n--\n-- PostgreSQL database dump complete",
      );
      writeBackup("broken.sql.gz", gzipSync(broken));

      await assert.rejects(run("broken.sql.gz"), (err: { code: number; stderr: string }) => {
        assert.equal(err.code, 1);
        assert.match(err.stderr, /database was not changed/);
        return true;
      });
      assert.deepEqual(await titles(adminUrl), ["changed later"]);

      await run(filename);
      assert.deepEqual(await titles(adminUrl), ["in the backup"]);
    });
  });
});
