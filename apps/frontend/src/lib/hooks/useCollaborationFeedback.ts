import { useRef } from "react";
import { useToast } from "@/components/Toast";
import type {
  ConflictCallback,
  EditsReplacedCallback,
  RemoteDeleteCallback,
} from "./collaboration/types";

export type CollaborationView = {
  readonly presenceUsers: ReadonlyArray<{ readonly userId: string; readonly name: string }>;
  readonly canEdit: boolean;
};

export type CollaborationFeedback = {
  readonly onConflict: ConflictCallback;
  readonly onRemoteDelete: RemoteDeleteCallback;
  readonly onEditsReplaced: EditsReplacedCallback;
  readonly onImageRefused: () => void;
  readonly onCopyRefused: () => void;
  readonly onTooLarge: (kept: boolean) => void;
};

function describeTarget(ids: readonly string[]): string {
  return ids.length === 1 ? "an element" : `${ids.length} elements`;
}

export function useCollaborationFeedback(): {
  readonly callbacks: CollaborationFeedback;
  readonly collabRef: React.RefObject<CollaborationView>;
} {
  const toast = useToast();
  // useCollaboration takes the callbacks and returns the presence they read, so the caller fills this in.
  const collabRef = useRef<CollaborationView>({ presenceUsers: [], canEdit: false });

  const nameOf = (userId: string) =>
    collabRef.current.presenceUsers.find((u) => u.userId === userId)?.name ?? "Another user";

  // Excalidraw re-versions elements it re-indexes, which reads as a local edit on a canvas that
  // never saves; a read-only user has nothing to lose, so they hear nothing.
  const canEdit = () => collabRef.current.canEdit;

  const callbacks: CollaborationFeedback = {
    onConflict: (conflictIds, fromUserId) => {
      if (!canEdit()) return;
      toast(
        `${nameOf(fromUserId)} changed ${describeTarget(conflictIds)} you were editing`,
        "info",
      );
    },
    onRemoteDelete: (deletedIds, fromUserId) => {
      if (!canEdit()) return;
      toast(`${nameOf(fromUserId)} deleted ${describeTarget(deletedIds)} you were editing`, "info");
    },
    onEditsReplaced: (discardedIds) => {
      if (!canEdit()) return;
      toast(
        `The diagram was replaced; your changes to ${describeTarget(discardedIds)} were discarded`,
        "error",
      );
    },
    onImageRefused: () =>
      toast(
        "An image could not be saved: it is too large, or the board has no room for it",
        "error",
      ),
    onCopyRefused: () =>
      toast(
        "This browser has no room to keep your unsaved changes. Leave the board open until they are saved.",
        "error",
      ),
    onTooLarge: (kept) =>
      toast(
        `This board is too large to save. Undo your last changes or move a part to another board. ${
          kept
            ? "They are only in this browser."
            : "This browser could not keep them, so leave the board open."
        }`,
        "error",
      ),
  };

  return { callbacks, collabRef };
}
