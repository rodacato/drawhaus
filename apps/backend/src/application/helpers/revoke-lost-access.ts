import type { AccessChange } from "../../domain/entities/workspace";
import type { RealtimeNotifier } from "../../domain/ports/realtime-notifier";
import type { DeletedWithUser } from "../../domain/ports/user-repository";

/** Closes the diagrams that people have open and can no longer read, or no longer edit. */
export function revokeLostAccess(notifier: RealtimeNotifier, { lost, links }: AccessChange): void {
  for (const { userId, diagramIds } of lost) {
    notifier.accessRevoked({ kind: "diagram-access", userId, diagramIds });
  }
  for (const shareToken of links.ended) {
    notifier.accessRevoked({ kind: "share-link", shareToken });
  }
  for (const shareToken of links.readOnly) {
    notifier.accessRevoked({ kind: "share-link-role", shareToken });
  }
}

/** Closes what other people have open and went with a user. */
export function revokeDeletedWithUser(notifier: RealtimeNotifier, gone: DeletedWithUser): void {
  // First, because a socket shows the first reason that it gets.
  for (const diagramId of gone.diagramIds) notifier.accessRevoked({ kind: "diagram", diagramId });
  revokeLostAccess(notifier, gone);
}
