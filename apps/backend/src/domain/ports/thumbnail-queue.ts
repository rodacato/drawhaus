export interface ThumbnailQueue {
  /** Draws the thumbnail again soon, in the turn of `userId`. It never fails. */
  refresh(diagramId: string, userId: string): void;
}
