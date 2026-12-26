export interface LibraryRepository {
  /** Empty when the person has not saved any. */
  find(userId: string): Promise<unknown[]>;
  replace(userId: string, items: unknown[]): Promise<void>;
}
