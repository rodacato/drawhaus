import type { Event, Socket } from "socket.io";
import type { MaintenanceMode } from "../../application/helpers/maintenance-mode";
import { ADMINS_ROOM } from "./access-rooms";

const COMMENT_EVENT = /^comment-(create|reply|resolve|delete)$/;

/**
 * Refuses what an open board writes; the people on it still see each other. It must stay
 * synchronous: socket.io drops an event whose socket closes before `next`, such as a last save.
 */
export function maintenanceGuard(socket: Socket, maintenance: MaintenanceMode) {
  return ([event, ...args]: Event, next: (err?: Error) => void): void => {
    const last: unknown = args.at(-1);
    const answer = (reason: string) => {
      if (typeof last === "function") last({ ok: false, reason });
    };
    // Anything else becomes a string to find its handler, but does not match a name here.
    if (typeof event !== "string") return answer("invalid-payload");

    const commentAction = COMMENT_EVENT.exec(event)?.[1];
    const writes = event === "save-scene" || commentAction !== undefined;
    if (!writes || !maintenance.isOn || socket.rooms.has(ADMINS_ROOM)) return next();

    answer("maintenance");
    socket.emit("maintenance");
    if (commentAction) {
      socket.emit("comment-rejected", { action: commentAction, reason: "failed" });
    }
  };
}
