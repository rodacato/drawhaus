import { createHash } from "node:crypto";
import type { AccessRevoked } from "../../domain/ports/realtime-notifier";
import type { SocketAdmission } from "../../application/use-cases/realtime/authenticate-socket";

// The Redis adapter sends room names to Redis, so a token is never one.
function digest(token: string): string {
  return createHash("sha256").update(token).digest("base64url");
}

/** Where one user has one diagram open by their own access, and not through a share link. */
export function diagramAccessRoom(userId: string, diagramId: string): string {
  return `access:user-diagram:${userId}:${diagramId}`;
}

export function revokedRooms(event: AccessRevoked): string[] {
  if (event.kind !== "diagram-access") return [accessRoom(event)];
  return event.diagramIds.map((id) => diagramAccessRoom(event.userId, id));
}

type SingleRoom = Exclude<AccessRevoked, { kind: "diagram-access" }>;

export function accessRoom(credential: SingleRoom): string {
  switch (credential.kind) {
    case "session":
      return `access:session:${digest(credential.sessionToken)}`;
    case "user-sessions":
    case "user-access":
      return `access:user:${credential.userId}`;
    case "share-link":
    case "share-link-role":
      return `access:share-link:${digest(credential.shareToken)}`;
    case "diagram":
      return `access:diagram:${credential.diagramId}`;
  }
}

/** The sockets of admins. A room can change in every container, and `socket.data` cannot. */
export const ADMINS_ROOM = "access:admins";

export function admissionRooms(admission: SocketAdmission): string[] {
  if (admission.via === "share-link") {
    return [accessRoom({ kind: "share-link", shareToken: admission.shareToken })];
  }
  return [
    accessRoom({ kind: "session", sessionToken: admission.sessionToken }),
    accessRoom({ kind: "user-sessions", userId: admission.userId }),
    ...(admission.isAdmin ? [ADMINS_ROOM] : []),
  ];
}
