import { BoardImageError, drawPng, PainterBusyError } from "@drawhaus/board-image";
import { BusyError, InvalidInputError } from "../../domain/errors";
import type { BoardPainter } from "../../domain/ports/board-painter";
import { PerUserLimit } from "./per-user-limit";

const MAX_PER_USER = 2;

export class ExcalidrawBoardPainter implements BoardPainter {
  private readonly limit = new PerUserLimit(
    MAX_PER_USER,
    `Only ${MAX_PER_USER} images can be drawn at a time. Try again soon.`,
  );

  async paint(
    elements: unknown[],
    maxSize: number,
    { userId, timeoutMs }: { userId?: string; timeoutMs?: number } = {},
  ): Promise<Buffer> {
    const paint = () => drawPng(elements, { maxSize, timeoutMs });
    try {
      return await (userId ? this.limit.run(userId, paint) : paint());
    } catch (error) {
      if (error instanceof BoardImageError) throw new InvalidInputError(error.message);
      if (error instanceof PainterBusyError)
        throw new BusyError(`${error.message} Try again soon.`);
      throw error;
    }
  }
}
