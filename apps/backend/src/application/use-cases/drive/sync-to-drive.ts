import {
  DRIVE_BACKUP_FOLDER,
  DriveFileMissingError,
  type GoogleDriveService,
} from "../../../domain/ports/google-drive-service";
import type { DriveBackupRepository } from "../../../domain/ports/drive-backup-repository";
import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { FolderRepository } from "../../../domain/ports/folder-repository";
import type { TokenRefresherPort } from "../../../domain/ports/token-refresher";
import { logger } from "../../../infrastructure/logger";

export class SyncToDriveUseCase {
  constructor(
    private readonly driveService: GoogleDriveService,
    private readonly driveBackupRepo: DriveBackupRepository,
    private readonly tokenRefresher: TokenRefresherPort,
    private readonly diagrams: DiagramRepository,
    private readonly folders: FolderRepository,
  ) {}

  async execute(
    ownerId: string,
    diagramId: string,
    sceneId: string | null,
    elements: unknown[],
    appState: Record<string, unknown>,
  ): Promise<{ synced: boolean; error?: string }> {
    try {
      const settings = await this.driveBackupRepo.getSettings(ownerId);
      if (!settings?.enabled) return { synced: false };

      const accessToken = await this.tokenRefresher.getValidAccessToken(ownerId);

      // Get diagram info
      const diagram = await this.diagrams.findById(diagramId);
      if (!diagram) return { synced: false, error: "Diagram not found" };

      // Determine subfolder name
      let subfolderName = "Unfiled";
      if (diagram.folderId) {
        const folder = await this.folders.findById(diagram.folderId);
        if (folder) subfolderName = folder.name;
      }

      const subfolder =
        (await this.ensureInStoredRoot(accessToken, subfolderName, settings.rootFolderId)) ??
        (await this.ensureInNewRoot(accessToken, subfolderName, ownerId));
      if (!subfolder) return { synced: false };

      // Build .excalidraw JSON
      const excalidrawData = JSON.stringify(
        {
          type: "excalidraw",
          version: 2,
          source: "drawhaus",
          elements,
          appState: { ...appState, collaborators: undefined },
        },
        null,
        2,
      );

      const fileName = `${diagram.title || "Untitled"}.excalidraw`;

      // Check for existing mapping
      const mapping = await this.driveBackupRepo.getFileMapping(ownerId, diagramId, sceneId);

      const driveFile = await this.driveService.uploadFile(accessToken, {
        name: fileName,
        mimeType: "application/json",
        content: excalidrawData,
        folderId: subfolder.id,
        existingFileId: mapping?.driveFileId,
      });

      await this.driveBackupRepo.upsertFileMapping({
        userId: ownerId,
        diagramId,
        sceneId,
        driveFileId: driveFile.id,
        driveFolderId: subfolder.id,
      });

      return { synced: true };
    } catch (err) {
      logger.warn({ err, ownerId, diagramId }, "Drive sync failed");
      return { synced: false, error: err instanceof Error ? err.message : "Unknown error" };
    }
  }

  /** Null when there is no stored root, or Drive no longer has it. */
  private async ensureInStoredRoot(accessToken: string, name: string, rootFolderId: string | null) {
    if (!rootFolderId) return null;
    try {
      return await this.driveService.ensureFolder(accessToken, name, rootFolderId);
    } catch (err) {
      if (err instanceof DriveFileMissingError) return null;
      throw err;
    }
  }

  /** Null when Drive was disconnected in the meantime. */
  private async ensureInNewRoot(accessToken: string, name: string, ownerId: string) {
    const root = await this.driveService.ensureFolder(accessToken, DRIVE_BACKUP_FOLDER, null);
    const stillConnected = await this.driveBackupRepo.setRootFolder(ownerId, root.id);
    if (!stillConnected) return null;
    return this.driveService.ensureFolder(accessToken, name, root.id);
  }
}
