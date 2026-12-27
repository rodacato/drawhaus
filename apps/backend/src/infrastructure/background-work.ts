const pending = new Set<Promise<unknown>>();

/** Keeps work that outlives its request, so a shutdown can wait for it. The work handles its own errors. */
export function runInBackground(work: Promise<unknown>): void {
  pending.add(work);
  void work.finally(() => pending.delete(work));
}

export async function finishBackgroundWork(): Promise<void> {
  await Promise.all(pending);
}
