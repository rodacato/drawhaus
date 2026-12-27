import { useCallback } from "react";
import { useToast } from "@/components/Toast";
import { useConfirm } from "@/components/ConfirmDialog";
import { useAuth } from "@/contexts/AuthContext";
import { BoardFiles } from "@/lib/board-files";
import { within } from "@/lib/within";
import { boardsWithUnsavedWork, UnsavedCopy } from "@/lib/unsaved-copy";

/** The boards that would lose something, once what is on its way has arrived. */
async function boardsAtRisk(userId: string): Promise<number> {
  await within(
    Promise.all([BoardFiles.sentAllOf(userId), UnsavedCopy.allSettled()]).then(() => {}),
    undefined,
  );
  return new Set([...boardsWithUnsavedWork(userId), ...BoardFiles.unsentBoardsOf(userId)]).size;
}

/** False when the person is still signed in. Signing out deletes the unsaved changes that this browser keeps, so it asks first. */
export function useSignOut(): (isBoardUnsaved?: boolean) => Promise<boolean> {
  const { user, logout } = useAuth();
  const confirm = useConfirm();
  const toast = useToast();
  const userId = user?.id;

  return useCallback(
    async (isBoardUnsaved = false) => {
      const stored = userId ? await boardsAtRisk(userId) : 0;
      // An open board may have work that this browser has no room for.
      const boards = Math.max(stored, isBoardUnsaved ? 1 : 0);
      if (boards > 0) {
        const where = boards === 1 ? "A board has" : `${boards} boards have`;
        const sure = await confirm({
          title: "Log out and lose changes?",
          message: `${where} changes that could not be saved. Open the board to recover them, or log out and delete them.`,
          confirmLabel: "Log out",
          variant: "danger",
        });
        if (!sure) return false;
      }
      try {
        await logout();
        return true;
      } catch {
        toast("Could not log out, so you are still signed in. Try again.", "error");
        return false;
      }
    },
    [userId, logout, confirm, toast],
  );
}
