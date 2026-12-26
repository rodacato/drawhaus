import { setTimeout as wait } from "node:timers/promises";
import { withSceneContent } from "../../application/helpers/scene-content";
import { BusyError } from "../../domain/errors";
import type { BoardPainter } from "../../domain/ports/board-painter";
import type { DiagramRepository } from "../../domain/ports/diagram-repository";
import type { SceneRepository } from "../../domain/ports/scene-repository";
import type { ThumbnailQueue } from "../../domain/ports/thumbnail-queue";
import { logger } from "../logger";

/** The same size as the thumbnails that the browser makes. */
const SIZE = 300;
const TIMEOUT_MS = 3_000;
const RETRY_MS = 1_000;
const MAX_PER_USER = 200;

type StoredElement = { type?: unknown; isDeleted?: unknown };

/**
 * Draws one thumbnail at a time, so images that somebody waits for find a free place, and takes
 * turns between users, so slow boards of one do not hold up the rest. It keeps only ids and reads
 * the board when its turn comes: many writes in a row end in one image, of the last.
 */
export class BackgroundThumbnails implements ThumbnailQueue {
  private readonly waiting = new Map<string, Set<string>>();
  private working: Promise<void> | null = null;

  constructor(
    private readonly painter: BoardPainter,
    private readonly diagrams: DiagramRepository,
    private readonly scenes: SceneRepository,
  ) {}

  refresh(diagramId: string, userId: string): void {
    this.add(diagramId, userId);
    this.working ??= this.work().finally(() => {
      this.working = null;
    });
  }

  /** Resolves when nothing waits. */
  async idle(): Promise<void> {
    await this.working;
  }

  private add(diagramId: string, userId: string): void {
    const mine = this.waiting.get(userId) ?? new Set();
    if (mine.size < MAX_PER_USER) this.waiting.set(userId, mine.add(diagramId));
  }

  private async work(): Promise<void> {
    for (let turn = this.next(); turn; turn = this.next()) {
      const { diagramId, userId } = turn;
      try {
        await this.draw(diagramId);
      } catch (error) {
        if (error instanceof BusyError) {
          this.add(diagramId, userId);
          await wait(RETRY_MS, undefined, { ref: false });
        } else {
          logger.warn({ err: error, diagramId }, "Thumbnail not drawn");
        }
      }
    }
  }

  /** The first diagram of the first user, who then goes to the end of the line. */
  private next(): { diagramId: string; userId: string } | null {
    for (const [userId, mine] of this.waiting) {
      this.waiting.delete(userId);
      const [diagramId] = mine;
      mine.delete(diagramId);
      if (mine.size > 0) this.waiting.set(userId, mine);
      return { diagramId, userId };
    }
    return null;
  }

  private async draw(diagramId: string): Promise<void> {
    const diagram = await this.diagrams.findById(diagramId);
    if (!diagram) return;
    const { elements } = await withSceneContent(diagram, this.scenes);
    const visible = (elements as StoredElement[]).filter((el) => !el.isDeleted);
    // The painter gets no files, so the thumbnail of a browser shows a pasted image better.
    if (diagram.thumbnail && visible.some((el) => el.type === "image")) return;

    let thumbnail: string | null = null;
    if (visible.length > 0) {
      const png = await this.painter.paint(visible, SIZE, { timeoutMs: TIMEOUT_MS });
      thumbnail = `data:image/png;base64,${png.toString("base64")}`;
    }
    await this.diagrams.replaceThumbnail(diagramId, diagram.thumbnail, thumbnail);
  }
}
