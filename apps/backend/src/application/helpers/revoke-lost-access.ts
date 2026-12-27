import type { LostAccess } from "../../domain/entities/workspace";
import type { RealtimeNotifier } from "../../domain/ports/realtime-notifier";

/** Closes the diagrams that people have open and can no longer read. */
export function revokeLostAccess(notifier: RealtimeNotifier, lost: LostAccess[]): void {
  for (const { userId, diagramIds } of lost) {
    notifier.accessRevoked({ kind: "diagram-access", userId, diagramIds });
  }
}
