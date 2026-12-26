import { BusyError } from "../../domain/errors";

/** Keeps one user from filling a queue that everyone shares. */
export class PerUserLimit {
  private readonly running = new Map<string, number>();

  constructor(
    private readonly max: number,
    private readonly message: string,
  ) {}

  async run<T>(userId: string, work: () => Promise<T>): Promise<T> {
    const mine = this.running.get(userId) ?? 0;
    if (mine >= this.max) throw new BusyError(this.message);
    this.running.set(userId, mine + 1);
    try {
      return await work();
    } finally {
      const left = this.running.get(userId)! - 1;
      if (left > 0) this.running.set(userId, left);
      else this.running.delete(userId);
    }
  }
}
