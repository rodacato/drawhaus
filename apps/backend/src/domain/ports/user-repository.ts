import type { AccessChange } from "../entities/workspace";
import type { User, UserRole } from "../entities/user";

/** What other people can have open when a user is deleted. */
export type DeletedWithUser = AccessChange & {
  /** The boards of the user, without those in the trash. */
  diagramIds: string[];
  /** Nobody is left, so the keys and webhooks of the instance went too. */
  emptied: boolean;
};

export type NewUser = {
  email: string;
  name: string;
  passwordHash: string | null;
  googleId?: string;
  githubId?: string;
  githubUsername?: string;
  avatarUrl?: string;
};

export interface UserRepository {
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  findByGoogleId(googleId: string): Promise<User | null>;
  findByGitHubId(githubId: string): Promise<User | null>;
  create(data: NewUser): Promise<User>;
  /** Creates an active admin when there are no users. Null, and nothing created, when there are. */
  createFirst(data: NewUser): Promise<User | null>;
  /** The opposite: null when there are no users, so nobody is alone in an instance without an admin. */
  createNext(data: NewUser): Promise<User | null>;
  update(
    id: string,
    data: Partial<
      Pick<
        User,
        "email" | "name" | "passwordHash" | "googleId" | "githubId" | "githubUsername" | "avatarUrl"
      >
    >,
  ): Promise<User | null>;
  count(): Promise<number>;
  listAll(): Promise<Omit<User, "passwordHash">[]>;
  /** Throws LastAdminError rather than demote or disable the only active admin. */
  adminUpdate(id: string, data: { role?: UserRole; disabled?: boolean }): Promise<User | null>;
  /**
   * With all that is theirs. With `moveContent`, what other people have in the workspaces of this
   * user goes to the personal workspace of each of them. Throws LastAdminError for the only
   * active admin while other users exist.
   */
  delete(id: string, options?: { moveContent: boolean }): Promise<DeletedWithUser>;
}
