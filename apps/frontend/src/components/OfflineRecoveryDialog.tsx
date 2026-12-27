import { useState } from "react";
import { Dialog } from "@/components/Dialog";
import { useToast } from "@/components/Toast";
import { ui } from "@/lib/ui";
import type { Recovery } from "@/lib/hooks/collaboration/useRecovery";

export function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

type Action = () => Promise<void>;

export function OfflineRecoveryDialog({ recovery }: { readonly recovery: Recovery }) {
  const { offer, recover, saveAsVersion, discard } = recovery;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  if (!offer) return null;

  async function run(action: Action, failure: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  const handleRecover: Action = async () => {
    if (await recover()) toast("Your changes are back on the board");
    else toast("Your changes are on the board, but they are not saved yet", "error");
  };
  const handleSaveAsVersion: Action = async () => {
    await saveAsVersion?.();
    toast("Saved as a version. Find it in Version History.");
  };

  const count = offer.elements.length;
  const elements = count === 1 ? "one element" : `${count} elements`;
  const secondary = `${ui.btn} ${ui.btnSecondary} w-full`;
  return (
    <Dialog
      label="Unsaved changes"
      onClose={() => {}}
      dismissible={false}
      className={`${ui.card} max-w-md space-y-4 shadow-2xl`}
    >
      <h2 className={ui.h2}>Unsaved changes</h2>
      <p className="text-sm text-text-secondary">
        {offer.reason === "replaced"
          ? `The diagram was replaced before your changes to ${elements} were saved.`
          : `You changed ${elements} on this board ${timeAgo(offer.savedAt)}, and that was never saved.`}
      </p>

      <div className="space-y-2 pt-2">
        <button
          type="button"
          className={`${ui.btn} ${ui.btnPrimary} w-full`}
          onClick={() => run(handleRecover, "Could not recover your changes. Try again.")}
          disabled={busy}
        >
          Recover my changes
        </button>
        {saveAsVersion && (
          <button
            type="button"
            className={secondary}
            onClick={() =>
              run(
                handleSaveAsVersion,
                "Could not save the version. Your changes are still in this browser.",
              )
            }
            disabled={busy}
          >
            Save as a version
          </button>
        )}
        <button type="button" className={secondary} onClick={discard} disabled={busy}>
          Discard my changes
        </button>
      </div>

      {error && (
        <p role="alert" className="text-center text-sm text-error">
          {error}
        </p>
      )}
      <p className="text-center text-xs text-text-muted">
        Recovering adds them to the board as it is now, and keeps what others did.
      </p>
    </Dialog>
  );
}
