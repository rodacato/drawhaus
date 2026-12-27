import { randomUUID } from "node:crypto";
import { hash, hashSync, compare } from "bcryptjs";
import type { Hasher } from "../../domain/ports/hasher";

const COST = 12;
// Made at startup, so no request pays for it.
const UNUSED_HASH = hashSync(randomUUID(), COST);

export class BcryptHasher implements Hasher {
  async hash(password: string): Promise<string> {
    return hash(password, COST);
  }

  async verify(password: string, hashed: string | null): Promise<boolean> {
    const matches = await compare(password, hashed ?? UNUSED_HASH);
    return hashed !== null && matches;
  }
}
