import type { DriveBackupRepository } from "../../../domain/ports/drive-backup-repository";
import type { OAuthTokenRepository } from "../../../domain/ports/oauth-token-repository";

export class DisconnectDriveUseCase {
  constructor(
    private readonly driveBackupRepo: DriveBackupRepository,
    private readonly oauthTokens: OAuthTokenRepository,
  ) {}

  async execute(userId: string): Promise<void> {
    await this.driveBackupRepo.deleteSettings(userId);
    // Only Drive uses the stored Google token; signing in with Google goes by the account id.
    await this.oauthTokens.deleteByUserAndProvider(userId, "google");
  }
}
