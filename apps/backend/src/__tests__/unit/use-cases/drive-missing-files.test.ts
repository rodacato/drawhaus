import { afterEach, beforeEach, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { ListDriveFilesUseCase } from "../../../application/use-cases/drive/list-drive-files";
import { SyncToDriveUseCase } from "../../../application/use-cases/drive/sync-to-drive";
import { GoogleDriveServiceImpl } from "../../../infrastructure/services/google-drive-service";
import { FakeTokenRefresher } from "../../fakes/fake-token-refresher";
import { FakeGoogleDriveApi } from "../../fakes/google-drive-api";
import { InMemoryDiagramRepository } from "../../fakes/in-memory-diagram-repository";
import { InMemoryDriveBackupRepository } from "../../fakes/in-memory-drive-backup-repository";
import { InMemoryFolderRepository } from "../../fakes/in-memory-folder-repository";

const USER = "11111111-1111-4111-8111-111111111111";
const ROOT_NAME = "Drawhaus Backups";

let google: FakeGoogleDriveApi;
let settings: InMemoryDriveBackupRepository;
let boardId: string;
let sync: () => Promise<{ synced: boolean; error?: string }>;
let list: ListDriveFilesUseCase;

beforeEach(async () => {
  google = new FakeGoogleDriveApi();
  google.install();
  settings = new InMemoryDriveBackupRepository();
  await settings.upsertSettings(USER, { enabled: true, rootFolderId: "gone-root" });
  const refresher = new FakeTokenRefresher();
  refresher.setToken(USER, "token");
  const diagrams = new InMemoryDiagramRepository();
  boardId = (await diagrams.create({ ownerId: USER, title: "Board" })).id;
  const service = new GoogleDriveServiceImpl();
  const useCase = new SyncToDriveUseCase(
    service,
    settings,
    refresher,
    diagrams,
    new InMemoryFolderRepository(),
  );
  sync = () => useCase.execute(USER, boardId, null, [], {});
  list = new ListDriveFilesUseCase(service, settings, refresher);
});

afterEach(() => mock.restoreAll());

const boardFiles = () => [...google.files.values()].filter((f) => f.name === "Board.excalidraw");

describe("a backup when Drive no longer has what was stored", () => {
  it("finds the backup folder by its name when the stored one is gone", async () => {
    google.addFolder("same-name", ROOT_NAME);

    assert.deepEqual(await sync(), { synced: true });

    assert.equal((await settings.getSettings(USER))?.rootFolderId, "same-name");
    const [file] = boardFiles();
    assert.deepEqual(google.files.get(file.parents[0])?.parents, ["same-name"]);
  });

  it("creates the backup folder when there is none", async () => {
    assert.deepEqual(await sync(), { synced: true });

    const root = (await settings.getSettings(USER))?.rootFolderId;
    assert.equal(google.files.get(root ?? "")?.name, ROOT_NAME);
    assert.equal(boardFiles().length, 1);
  });

  it("uploads a mapped file that is gone as a new one, and updates that one afterwards", async () => {
    await settings.upsertFileMapping({
      userId: USER,
      diagramId: boardId,
      sceneId: null,
      driveFileId: "gone-file",
      driveFolderId: "gone-folder",
    });

    await sync();
    const mapping = await settings.getFileMapping(USER, boardId, null);
    await sync();

    assert.equal(boardFiles().length, 1);
    assert.equal(mapping?.driveFileId, boardFiles()[0].id);
  });

  it("looks the folder up again only once", async () => {
    google.addFolder("vanishing", ROOT_NAME);
    const lookups = mock.method(
      GoogleDriveServiceImpl.prototype,
      "findFolder",
      GoogleDriveServiceImpl.prototype.findFolder,
    );
    const setRootFolder = settings.setRootFolder.bind(settings);
    settings.setRootFolder = async (userId, id) => {
      google.files.delete("vanishing");
      return setRootFolder(userId, id);
    };

    const result = await sync();

    assert.equal(result.synced, false);
    assert.match(result.error ?? "", /404/);
    assert.equal(lookups.mock.callCount(), 3);
  });
});

describe("listing Drive when the stored backup folder is gone", () => {
  it("lists the backup folder found by its name", async () => {
    google.addFolder("same-name", ROOT_NAME);
    google.addFile("f1", "A.excalidraw", "same-name");

    const { files, currentFolderId } = await list.execute(USER);

    assert.equal(currentFolderId, "same-name");
    assert.deepEqual(
      files.map((f) => f.id),
      ["f1"],
    );
  });

  for (const { stored, rootFolderId } of [
    { stored: "a folder that is gone", rootFolderId: "gone-root" },
    { stored: "no folder", rootFolderId: null },
  ]) {
    it(`lists the top folder with ${stored} stored and no backup folder`, async () => {
      await settings.upsertSettings(USER, { enabled: true, rootFolderId });
      google.addFile("f1", "A.excalidraw");

      const { files, currentFolderId } = await list.execute(USER);

      assert.equal(currentFolderId, "root");
      assert.deepEqual(
        files.map((f) => f.id),
        ["f1"],
      );
    });
  }

  it("still fails for a folder that the person opened and is gone", async () => {
    await assert.rejects(list.execute(USER, "opened-folder"), /404/);
  });
});
