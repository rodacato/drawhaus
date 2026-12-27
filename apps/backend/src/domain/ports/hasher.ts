export interface Hasher {
  hash(password: string): Promise<string>;
  /** Without a hash the answer is always false, after the same work as with one. */
  verify(password: string, hash: string | null): Promise<boolean>;
}
