import {
  DRIVE_BACKUP_FOLDER,
  DriveFileMissingError,
  type GoogleDriveService,
  type DriveFileListItem,
} from "../../../domain/ports/google-drive-service";
import type { DriveBackupRepository } from "../../../domain/ports/drive-backup-repository";
import type { TokenRefresherPort } from "../../../domain/ports/token-refresher";

type DriveFileBrowseItem = DriveFileListItem & { isFolder: boolean };

export class ListDriveFilesUseCase {
  constructor(
    private readonly driveService: GoogleDriveService,
    private readonly driveBackupRepo: DriveBackupRepository,
    private readonly tokenRefresher: TokenRefresherPort,
  ) {}

  async execute(
    userId: string,
    folderId?: string,
  ): Promise<{ files: DriveFileBrowseItem[]; currentFolderId: string }> {
    const accessToken = await this.tokenRefresher.getValidAccessToken(userId);

    const { files, currentFolderId } = folderId
      ? await this.listFolder(accessToken, folderId)
      : await this.listBackupFolder(accessToken, userId);

    const result: DriveFileBrowseItem[] = files.map((f) => ({
      ...f,
      isFolder: f.mimeType === "application/vnd.google-apps.folder",
    }));

    // Sort: folders first, then files by modifiedTime desc
    result.sort((a, b) => {
      if (a.isFolder && !b.isFolder) return -1;
      if (!a.isFolder && b.isFolder) return 1;
      return 0;
    });

    return { files: result, currentFolderId };
  }

  private async listFolder(accessToken: string, folderId: string) {
    const files = await this.driveService.listFiles(accessToken, folderId);
    return { files, currentFolderId: folderId };
  }

  /** The stored backup folder, else the one with its name, else the top folder of Drive. */
  private async listBackupFolder(accessToken: string, userId: string) {
    const settings = await this.driveBackupRepo.getSettings(userId);
    if (settings?.rootFolderId) {
      try {
        return await this.listFolder(accessToken, settings.rootFolderId);
      } catch (err) {
        if (!(err instanceof DriveFileMissingError)) throw err;
      }
    }

    const found = await this.driveService.findFolder(accessToken, DRIVE_BACKUP_FOLDER, null);
    return this.listFolder(accessToken, found?.id ?? "root");
  }
}
