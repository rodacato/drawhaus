import crypto from "crypto";
import type { DriveBackupRepository } from "../../domain/ports/drive-backup-repository";
import type { DriveBackupSettings, DriveFileMapping } from "../../domain/entities/drive-backup";
import { assertUuidColumn } from "./pg-uuid";

export class InMemoryDriveBackupRepository implements DriveBackupRepository {
  settings = new Map<string, DriveBackupSettings>();
  mappings: DriveFileMapping[] = [];

  async getSettings(userId: string): Promise<DriveBackupSettings | null> {
    assertUuidColumn(userId);
    return this.settings.get(userId) ?? null;
  }

  async upsertSettings(
    userId: string,
    data: { enabled: boolean; rootFolderId?: string | null },
  ): Promise<DriveBackupSettings> {
    assertUuidColumn(userId);
    const existing = this.settings.get(userId);
    const next: DriveBackupSettings = {
      userId,
      enabled: data.enabled,
      rootFolderId:
        data.rootFolderId !== undefined ? data.rootFolderId : (existing?.rootFolderId ?? null),
      createdAt: existing?.createdAt ?? new Date(),
      updatedAt: new Date(),
    };
    this.settings.set(userId, next);
    return next;
  }

  async setRootFolder(userId: string, rootFolderId: string | null): Promise<boolean> {
    const existing = await this.getSettings(userId);
    if (!existing) return false;
    this.settings.set(userId, { ...existing, rootFolderId, updatedAt: new Date() });
    return true;
  }

  async deleteSettings(userId: string): Promise<void> {
    assertUuidColumn(userId);
    this.settings.delete(userId);
    this.mappings = this.mappings.filter((m) => m.userId !== userId);
  }

  async getFileMapping(
    userId: string,
    diagramId: string,
    sceneId: string | null,
  ): Promise<DriveFileMapping | null> {
    assertUuidColumn(userId);
    return (
      this.mappings.find(
        (m) => m.userId === userId && m.diagramId === diagramId && m.sceneId === sceneId,
      ) ?? null
    );
  }

  async upsertFileMapping(data: {
    userId: string;
    diagramId: string;
    sceneId: string | null;
    driveFileId: string;
    driveFolderId: string;
  }): Promise<DriveFileMapping> {
    assertUuidColumn(data.userId);
    const existing = this.mappings.find(
      (m) =>
        m.userId === data.userId && m.diagramId === data.diagramId && m.sceneId === data.sceneId,
    );
    if (existing) {
      existing.driveFileId = data.driveFileId;
      existing.driveFolderId = data.driveFolderId;
      existing.lastSyncedAt = new Date();
      return existing;
    }
    const mapping: DriveFileMapping = {
      id: crypto.randomUUID(),
      ...data,
      lastSyncedAt: new Date(),
    };
    this.mappings.push(mapping);
    return mapping;
  }

  async deleteFileMappings(userId: string, diagramId: string): Promise<void> {
    assertUuidColumn(userId);
    this.mappings = this.mappings.filter(
      (m) => !(m.userId === userId && m.diagramId === diagramId),
    );
  }
}
