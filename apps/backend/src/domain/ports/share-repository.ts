import type { ShareLink } from "../entities/share-link";

export interface ShareRepository {
  /** Nothing while its diagram is in the trash. */
  findByToken(token: string): Promise<ShareLink | null>;
  findByDiagram(diagramId: string): Promise<ShareLink[]>;
  /** Refuses who cannot edit the diagram at that moment, like the use case. */
  create(data: {
    diagramId: string;
    createdBy: string;
    role: "editor" | "viewer";
    expiresAt: Date | null;
  }): Promise<ShareLink>;
  delete(token: string): Promise<void>;
  findCreatedBy(token: string): Promise<string | null>;
}
