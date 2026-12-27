import { grantsDrive } from "../../../domain/entities/oauth-token";
import type { OAuthTokenRepository } from "../../../domain/ports/oauth-token-repository";
import type { DriveBackupRepository } from "../../../domain/ports/drive-backup-repository";

export class GetDriveStatusUseCase {
  constructor(
    private readonly oauthTokens: OAuthTokenRepository,
    private readonly driveBackupRepo: DriveBackupRepository,
  ) {}

  async execute(userId: string): Promise<{
    connected: boolean;
    autoBackupEnabled: boolean;
    scopes: string;
  }> {
    const token = await this.oauthTokens.findByUserAndProvider(userId, "google");
    const hasDriveScope = !!token && grantsDrive(token.scopes);

    const settings = await this.driveBackupRepo.getSettings(userId);

    return {
      connected: hasDriveScope,
      autoBackupEnabled: hasDriveScope && (settings?.enabled ?? false),
      scopes: token?.scopes ?? "",
    };
  }
}
