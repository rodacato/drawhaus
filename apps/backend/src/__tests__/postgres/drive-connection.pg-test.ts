import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { PgDriveBackupRepository } from "../../infrastructure/persistence/pg-drive-backup-repository";
import { PgOAuthTokenRepository } from "../../infrastructure/persistence/pg-oauth-token-repository";
import { createUser } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const tokens = new PgOAuthTokenRepository();
const drive = new PgDriveBackupRepository();
const RENEWED = { accessToken: "new", refreshToken: "r1", tokenExpiresAt: new Date(4e12) };

let userId: string;
const stored = () => tokens.findByUserAndProvider(userId, "google");
const used = (refreshToken: string) => ({ userId, provider: "google", refreshToken });

beforeEach(async () => {
  userId = await createUser();
  await tokens.upsert({
    ...used("r1"),
    accessToken: "old",
    scopes: "drive.file",
  });
});

describe("PgOAuthTokenRepository.updateRefreshed", () => {
  it("renews the token that was refreshed and keeps its scopes", async () => {
    assert.equal(await tokens.updateRefreshed(used("r1"), RENEWED), true);

    const token = await stored();
    assert.equal(token?.accessToken, "new");
    assert.equal(token?.tokenExpiresAt?.getTime(), 4e12);
    assert.equal(token?.scopes, "drive.file");
  });

  it("changes nothing when another token is stored, and creates none when it is gone", async () => {
    assert.equal(await tokens.updateRefreshed(used("other"), RENEWED), false);
    assert.equal((await stored())?.accessToken, "old");

    await tokens.deleteByUserAndProvider(userId, "google");
    assert.equal(await tokens.updateRefreshed(used("r1"), RENEWED), false);
    assert.equal(await stored(), null);
  });
});

describe("PgOAuthTokenRepository.deleteRefused", () => {
  it("deletes only the token that was refused", async () => {
    await tokens.deleteRefused(used("other"));
    assert.ok(await stored());

    await tokens.deleteRefused(used("r1"));
    assert.equal(await stored(), null);
  });
});

describe("PgDriveBackupRepository.setRootFolder", () => {
  it("changes the folder of existing settings and leaves auto-backup as it is", async () => {
    await drive.upsertSettings(userId, { enabled: false });

    assert.equal(await drive.setRootFolder(userId, "folder"), true);

    const settings = await drive.getSettings(userId);
    assert.equal(settings?.rootFolderId, "folder");
    assert.equal(settings?.enabled, false);

    await drive.setRootFolder(userId, null);
    assert.equal((await drive.getSettings(userId))?.rootFolderId, null);
  });

  it("does not create settings", async () => {
    assert.equal(await drive.setRootFolder(userId, "folder"), false);
    assert.equal(await drive.getSettings(userId), null);
  });
});
