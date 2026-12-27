import type { AccessChange } from "../entities/workspace";
import type { User, UserRole } from "../entities/user";

/** What other people can have open when a user is deleted. */
export type DeletedWithUser = AccessChange & {
  /** The boards of the user, without those in the trash. */
  diagramIds: string[];
};

export interface UserRepository {
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  findByGoogleId(googleId: string): Promise<User | null>;
  findByGitHubId(githubId: string): Promise<User | null>;
  create(data: {
    email: string;
    name: string;
    passwordHash: string | null;
    googleId?: string;
    githubId?: string;
    githubUsername?: string;
    avatarUrl?: string;
  }): Promise<User>;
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
