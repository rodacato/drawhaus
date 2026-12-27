/** How long a person who leaves waits for a save. The save itself goes on. */
const PATIENCE_MS = 5_000;

/** The result of `work`, or `late` when it takes too long. */
export function within<T>(work: Promise<T>, late: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const tooLate = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(late), PATIENCE_MS);
  });
  return Promise.race([work, tooLate]).finally(() => clearTimeout(timer));
}
