export interface IntegrationSecretsRepository {
  get(key: string): Promise<string | null>;
  /** Throws ForbiddenError when `adminId` is no longer an active admin. */
  set(key: string, value: string, adminId: string): Promise<void>;
  delete(key: string): Promise<void>;
  listKeys(): Promise<{ key: string; updatedAt: Date }[]>;
}
