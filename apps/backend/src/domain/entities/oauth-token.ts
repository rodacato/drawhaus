export type OAuthToken = {
  id: string;
  userId: string;
  provider: string;
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: Date | null;
  scopes: string;
  createdAt: Date;
  updatedAt: Date;
};

export const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";

export function grantsDrive(scopes: string): boolean {
  return scopes.includes("drive.file");
}
