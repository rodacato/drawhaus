export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  webViewLink: string;
};

export type DriveFolder = {
  id: string;
  name: string;
};

export type DriveFileListItem = {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size?: string;
};

/** Drive has no such file or folder, or this connection cannot see it: Google does not say which. */
export class DriveFileMissingError extends Error {}

export const DRIVE_BACKUP_FOLDER = "Drawhaus Backups";

export interface GoogleDriveService {
  createFolder(accessToken: string, name: string, parentId: string | null): Promise<DriveFolder>;
  findFolder(
    accessToken: string,
    name: string,
    parentId: string | null,
  ): Promise<DriveFolder | null>;
  ensureFolder(accessToken: string, name: string, parentId: string | null): Promise<DriveFolder>;
  uploadFile(
    accessToken: string,
    data: {
      name: string;
      mimeType: string;
      content: Buffer | string;
      folderId: string;
      existingFileId?: string;
    },
  ): Promise<DriveFile>;
  listFiles(accessToken: string, folderId: string): Promise<DriveFileListItem[]>;
  downloadFile(accessToken: string, fileId: string): Promise<string>;
}
