import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { createWriteStream, createReadStream, existsSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { createGzip, createGunzip } from "node:zlib";
import { config } from "../config";
import { logger } from "../logger";
import { inspectBackup, type BackupContents } from "./backup-file";

const PG_BIN_VERSIONS = [18, 17, 16, 15, 14];
const PARTIAL_SUFFIX = ".partial";

export interface BackupMeta {
  filename: string;
  size: number;
  createdAt: Date;
}

export interface BackupResult {
  filename: string;
  size: number;
  durationMs: number;
}

const BACKUP_DIR = process.env.BACKUP_PATH ?? "/data/backups";

export function parseConnectionString(url: string) {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: parsed.port || "5432",
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.slice(1)),
  };
}

/** Find pg_dump/psql — prefer versioned path (dev containers) over PATH default */
export function findPgBin(name: string): string {
  const override = process.env.PG_BIN_PATH;
  if (override) {
    const p = path.join(override, name);
    if (existsSync(p)) return p;
  }
  for (const ver of PG_BIN_VERSIONS) {
    const p = `/usr/lib/postgresql/${ver}/bin/${name}`;
    if (existsSync(p)) return p;
  }
  return name; // fall back to PATH
}

export async function ensureBackupDir(): Promise<void> {
  await fs.mkdir(BACKUP_DIR, { recursive: true });
}

function errorCode(err: unknown): string {
  return (err as { code?: string }).code ?? "";
}

/** A PostgreSQL client tool that could not be started. */
export class PgToolError extends Error {
  constructor(tool: string, cause: Error) {
    super(
      errorCode(cause) === "ENOENT"
        ? `${tool} was not found. Install the PostgreSQL client tools of the same major version as the server, or set PG_BIN_PATH to the directory that has them.`
        : `${tool} could not be started: ${cause.message}`,
      { cause },
    );
  }
}

function startPgTool(tool: "pg_dump" | "psql", databaseUrl: string, args: string[]) {
  const conn = parseConnectionString(databaseUrl);
  const child = spawn(
    findPgBin(tool),
    ["-h", conn.host, "-p", conn.port, "-U", conn.user, "-d", conn.database, ...args],
    { env: { ...process.env, PGPASSWORD: conn.password }, stdio: ["pipe", "pipe", "pipe"] },
  );

  let stderr = "";
  child.stderr.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  const exited = new Promise<{ code: number; stderr: string }>((resolve, reject) => {
    child.on("close", (code) => resolve({ code: code ?? 1, stderr: stderr.trim() }));
    child.on("error", (err) => reject(new PgToolError(tool, err)));
  });
  return { child, exited };
}

export async function createBackup(databaseUrl = config.databaseUrl): Promise<BackupResult> {
  const start = Date.now();
  await ensureBackupDir();

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const filename = `drawhaus_${timestamp}.sql.gz`;
  const filepath = path.join(BACKUP_DIR, filename);
  // Only a finished backup gets the name that the list and "latest" look for.
  const partial = `${filepath}.${randomUUID()}${PARTIAL_SUFFIX}`;

  try {
    const { child, exited } = startPgTool("pg_dump", databaseUrl, [
      "--no-owner",
      "--no-privileges",
      "--clean",
      "--if-exists",
      "--format=plain",
    ]);
    child.stdin.end();

    const [dumped, written] = await Promise.allSettled([
      exited,
      pipeline(child.stdout, createGzip({ level: 6 }), createWriteStream(partial)),
    ]);
    if (dumped.status === "rejected") throw dumped.reason;
    if (written.status === "rejected") throw written.reason;
    if (dumped.value.code !== 0) {
      throw new Error(`pg_dump failed (exit ${dumped.value.code}): ${dumped.value.stderr}`);
    }

    const { size } = await fs.stat(partial);
    await fs.rename(partial, filepath);
    return { filename, size, durationMs: Date.now() - start };
  } catch (err) {
    await fs.rm(partial, { force: true }).catch(() => {});
    throw err;
  }
}

const UNCHANGED = "The database was not changed.";

function reasonOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Refuses a file that would not bring the data back, before anything touches the database. */
async function checkBackup(filepath: string): Promise<void> {
  const name = path.basename(filepath);
  let contents: BackupContents;
  try {
    contents = await inspectBackup(filepath);
  } catch (err) {
    let problem = "could not be read";
    if (errorCode(err) === "ENOENT") problem = "was not found";
    if (errorCode(err).startsWith("Z_")) problem = "is damaged or incomplete";
    throw new Error(`${name} ${problem} (${reasonOf(err)}). ${UNCHANGED}`, { cause: err });
  }

  if (!contents.complete) {
    throw new Error(`${name} is not a complete backup: the end is missing. ${UNCHANGED}`);
  }
  if (contents.migrations.length === 0) {
    throw new Error(`${name} is not a Drawhaus backup: it has no migrations. ${UNCHANGED}`);
  }

  const { MIGRATIONS_DIR } = await import("../db");
  const known = new Set((await fs.readdir(MIGRATIONS_DIR)).map((file) => path.parse(file).name));
  const unknown = contents.migrations.filter((migration) => !known.has(migration));
  if (unknown.length > 0) {
    throw new Error(
      `${name} comes from a newer version of Drawhaus, with migrations that this one does not have (${unknown.join(", ")}). Update Drawhaus first. ${UNCHANGED}`,
    );
  }
}

const LOADED = "drawhaus-backup-loaded";

/**
 * Replaces the public schema with the backup in one transaction. The script sends its own COMMIT,
 * because psql before 15 commits a --single-transaction that a failed backslash command cut short.
 */
async function loadBackup(
  filepath: string,
  databaseUrl: string,
  lockTimeoutMs: number,
): Promise<void> {
  const { child, exited } = startPgTool("psql", databaseUrl, [
    "--no-psqlrc",
    "--quiet",
    "--set=ON_ERROR_STOP=1",
  ]);
  let stdout = "";
  child.stdout.on("data", (chunk: Buffer) => {
    stdout += chunk.toString();
  });

  const [loaded, sent] = await Promise.allSettled([
    exited,
    pipeline(
      createReadStream(filepath),
      createGunzip(),
      async function* (dump: AsyncIterable<Buffer>) {
        yield `BEGIN;
SET LOCAL client_min_messages = warning;
SET LOCAL lock_timeout = ${lockTimeoutMs};
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;
GRANT USAGE ON SCHEMA public TO PUBLIC;
`;
        yield* dump;
        yield `\nSELECT '${LOADED}';\nCOMMIT;\n`;
      },
      child.stdin,
    ),
  ]);

  if (loaded.status === "rejected") {
    throw new Error(`${reasonOf(loaded.reason)} ${UNCHANGED}`, { cause: loaded.reason });
  }
  const { code, stderr } = loaded.value;
  // psql exits with 3 for an error in the script; anything else after the last row is a lost connection.
  if (code !== 0 && code !== 3 && stdout.includes(LOADED)) {
    throw new Error(
      `The connection was lost while the restore was being saved, so the database has either all of the backup or none of it. Check it, and restore again if needed. ${stderr}`,
    );
  }
  if (code !== 0) {
    const hint = stderr.includes("lock timeout")
      ? "Something else is using the database. Stop the backend and try again. "
      : "";
    throw new Error(
      `The backup could not be loaded. ${hint}${UNCHANGED}\npsql (exit ${code}): ${stderr}`,
    );
  }
  if (sent.status === "rejected") {
    throw new Error(`The backup could not be read (${reasonOf(sent.reason)}). ${UNCHANGED}`, {
      cause: sent.reason,
    });
  }
}

/** Replaces the database with a backup, and takes an older one to the current schema. */
export async function restoreBackup(
  filename: string,
  { databaseUrl = config.databaseUrl, lockTimeoutMs = 10_000 } = {},
): Promise<void> {
  const filepath = path.join(BACKUP_DIR, filename);
  await checkBackup(filepath);
  await loadBackup(filepath, databaseUrl, lockTimeoutMs);

  try {
    const { runMigrations } = await import("../db");
    // The data is still in the file it came from, and another copy would become the "latest".
    await runMigrations(databaseUrl, { backup: false });
  } catch (err) {
    throw new Error(
      `The data was restored, but the migrations that take it to this version were not applied: ${reasonOf(err)}`,
      { cause: err },
    );
  }
}

export async function listBackups(): Promise<BackupMeta[]> {
  await ensureBackupDir();
  const entries = await fs.readdir(BACKUP_DIR);
  const backups: BackupMeta[] = [];

  for (const entry of entries) {
    if (!entry.endsWith(".sql.gz")) continue;
    const stat = await fs.stat(path.join(BACKUP_DIR, entry));
    backups.push({
      filename: entry,
      size: stat.size,
      createdAt: stat.mtime,
    });
  }

  return backups.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

export async function deleteBackup(filename: string): Promise<void> {
  const filepath = path.join(BACKUP_DIR, filename);
  await fs.unlink(filepath);
}

export async function cleanupOldBackups(retentionDays?: number): Promise<string[]> {
  const days = retentionDays ?? (Number(process.env.BACKUP_RETENTION_DAYS) || 7);
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const backups = await listBackups();
  const deleted: string[] = [];

  for (const backup of backups) {
    if (backup.createdAt.getTime() < cutoff) {
      await deleteBackup(backup.filename);
      deleted.push(backup.filename);
    }
  }

  // A process killed halfway through a backup leaves its partial file behind.
  for (const entry of await fs.readdir(BACKUP_DIR)) {
    if (!entry.endsWith(PARTIAL_SUFFIX)) continue;
    const stat = await fs.stat(path.join(BACKUP_DIR, entry)).catch(() => null);
    if (stat && stat.mtimeMs < cutoff) await deleteBackup(entry);
  }

  return deleted;
}

/** Read backup config from DB (site_settings), falling back to env vars */
export async function getBackupConfig(): Promise<{
  backupDir: string;
  retentionDays: number;
  schedule: string;
  enabled: boolean;
}> {
  try {
    const { pool } = await import("../db");
    const { rows } = await pool.query<{
      backup_enabled: boolean;
      backup_cron: string;
      backup_retention_days: number;
    }>(
      "SELECT backup_enabled, backup_cron, backup_retention_days FROM site_settings WHERE id = true LIMIT 1",
    );
    if (rows[0]) {
      return {
        backupDir: BACKUP_DIR,
        retentionDays: rows[0].backup_retention_days,
        schedule: rows[0].backup_cron,
        enabled: rows[0].backup_enabled,
      };
    }
  } catch (err) {
    logger.warn({ err }, "getBackupConfig: DB read failed, falling back to env vars");
  }
  return {
    backupDir: BACKUP_DIR,
    retentionDays: Number(process.env.BACKUP_RETENTION_DAYS) || 7,
    schedule: process.env.BACKUP_CRON ?? "0 3 * * *",
    enabled: process.env.BACKUP_ENABLED !== "false",
  };
}
