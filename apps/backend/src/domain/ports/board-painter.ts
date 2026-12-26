export interface BoardPainter {
  /**
   * Draws the elements as a PNG, at most `maxSize` pixels on its longest side. Throws
   * InvalidInputError when the board cannot be drawn, and BusyError when the user, or everyone
   * together, has too many images waiting. Without a user, only the second limit applies.
   */
  paint(
    elements: unknown[],
    maxSize: number,
    options?: { userId?: string; timeoutMs?: number },
  ): Promise<Buffer>;
}
