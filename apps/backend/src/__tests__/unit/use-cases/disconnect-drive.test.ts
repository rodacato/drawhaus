import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { DisconnectDriveUseCase } from "../../../application/use-cases/drive/disconnect-drive";
import { SyncToDriveUseCase } from "../../../application/use-cases/drive/sync-to-drive";
import { ConfigProvider } from "../../../infrastructure/services/config-provider";
import { GoogleTokenRefresher } from "../../../infrastructure/services/google-token-refresh";
import { DriveTokenError } from "../../../domain/errors";
import { FakeGoogleDriveService } from "../../fakes/fake-google-drive-service";
import { InMemoryDiagramRepository } from "../../fakes/in-memory-diagram-repository";
import { InMemoryDriveBackupRepository } from "../../fakes/in-memory-drive-backup-repository";
import { InMemoryFolderRepository } from "../../fakes/in-memory-folder-repository";
import { InMemoryOAuthTokenRepository } from "../../fakes/in-memory-oauth-token-repository";

const USER = "11111111-1111-4111-8111-111111111111";

let tokens: InMemoryOAuthTokenRepository;
let drive: InMemoryDriveBackupRepository;
let service: FakeGoogleDriveService;
let refresher: GoogleTokenRefresher;
let disconnect: DisconnectDriveUseCase;

async function connect(tokenExpiresAt: Date, refreshToken = "refresh") {
  await tokens.upsert({
    userId: USER,
    provider: "google",
    accessToken: "access",
    refreshToken,
    tokenExpiresAt,
    scopes: "drive.file",
  });
}

function whileGoogleRefreshes(action: () => Promise<void>) {
  mock.method(globalThis, "fetch", async () => {
    await action();
    return Response.json({ access_token: "new", expires_in: 3600 });
  });
}

async function syncBoard() {
  const diagrams = new InMemoryDiagramRepository();
  const board = await diagrams.create({ ownerId: USER, title: "Board" });
  const sync = new SyncToDriveUseCase(
    service,
    drive,
    refresher,
    diagrams,
    new InMemoryFolderRepository(),
  );
  return sync.execute(USER, board.id, null, [], {});
}

beforeEach(async () => {
  tokens = new InMemoryOAuthTokenRepository();
  drive = new InMemoryDriveBackupRepository();
  service = new FakeGoogleDriveService();
  refresher = new GoogleTokenRefresher(tokens, new ConfigProvider(null));
  disconnect = new DisconnectDriveUseCase(drive, tokens);
  await drive.upsertSettings(USER, { enabled: true });
});

afterEach(() => mock.restoreAll());

describe("disconnecting Drive while it is in use", () => {
  it("wins over a token refresh in flight, and nothing is uploaded", async () => {
    await connect(new Date(0));
    whileGoogleRefreshes(() => disconnect.execute(USER));

    const result = await syncBoard();

    assert.equal(result.synced, false);
    assert.equal(service.uploads.length, 0);
    assert.equal(await tokens.findByUserAndProvider(USER, "google"), null);
    assert.equal(await drive.getSettings(USER), null);
  });

  it("wins over the first backup, which is creating its folder", async () => {
    await connect(new Date(Date.now() + 3_600_000));
    service.ensureFolder = async (_token, name) => {
      await disconnect.execute(USER);
      return { id: `folder-${name}`, name };
    };

    const result = await syncBoard();

    assert.equal(result.synced, false);
    assert.equal(service.uploads.length, 0);
    assert.equal(await drive.getSettings(USER), null);
  });

  it("leaves auto-backup off when it is turned off during the first backup", async () => {
    await connect(new Date(Date.now() + 3_600_000));
    service.ensureFolder = async (_token, name) => {
      if (name === "Drawhaus Backups") await drive.upsertSettings(USER, { enabled: false });
      return { id: `folder-${name}`, name };
    };

    await syncBoard();

    assert.equal((await drive.getSettings(USER))?.enabled, false);
  });

  it("does not let an old refresh write over a new connection", async () => {
    await connect(new Date(0));
    whileGoogleRefreshes(async () => {
      await disconnect.execute(USER);
      await connect(new Date(Date.now() + 3_600_000), "other-account");
    });

    await assert.rejects(refresher.getValidAccessToken(USER), DriveTokenError);

    const stored = await tokens.findByUserAndProvider(USER, "google");
    assert.equal(stored?.accessToken, "access");
    assert.equal(stored?.refreshToken, "other-account");
  });
});
