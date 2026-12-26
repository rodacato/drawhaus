import { useCallback, useEffect, useState } from "react";
import { trashApi, type TrashedDiagram } from "@/api/trash";
import { useConfirm } from "@/components/ConfirmDialog";
import { useToast } from "@/components/Toast";
import { ui } from "@/lib/ui";

const DAY_MS = 86_400_000;

function timeLeft(purgeAt: string): string {
  const days = Math.ceil((new Date(purgeAt).getTime() - Date.now()) / DAY_MS);
  if (days <= 1) return "Deleted for good within a day";
  return `Deleted for good in ${days} days`;
}

export function TrashView({ onRestored }: { readonly onRestored: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [diagrams, setDiagrams] = useState<TrashedDiagram[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setDiagrams((await trashApi.list()).diagrams);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const remove = (id: string) => setDiagrams((prev) => prev?.filter((d) => d.id !== id) ?? null);

  async function restore({ id, title }: TrashedDiagram) {
    try {
      await trashApi.restore(id);
      remove(id);
      toast(`"${title}" is back where it was`);
      onRestored();
    } catch {
      toast("Could not restore the diagram.", "error");
    }
  }

  async function deleteForever({ id, title }: TrashedDiagram) {
    const ok = await confirm({
      title: "Delete for good",
      message: `"${title}" will be deleted with its history, comments and images. This cannot be undone.`,
      confirmLabel: "Delete for good",
      variant: "danger",
    });
    if (!ok) return;
    try {
      await trashApi.deleteForever(id);
      remove(id);
    } catch {
      toast("Could not delete the diagram.", "error");
    }
  }

  if (failed) {
    return (
      <div className={ui.empty}>
        <p className="mb-3">Could not load the trash.</p>
        <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} onClick={load}>
          Try again
        </button>
      </div>
    );
  }
  if (!diagrams) return <p className="text-sm text-text-muted">Loading...</p>;
  if (diagrams.length === 0) return <div className={ui.empty}>The trash is empty.</div>;

  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-surface-raised">
      {diagrams.map((diagram) => (
        <li key={diagram.id} className="flex items-center gap-4 p-4">
          <div className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white">
            {diagram.thumbnail && (
              <img src={diagram.thumbnail} alt="" className="h-full w-full object-contain" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-text-primary">{diagram.title}</p>
            <p className="text-sm text-text-muted">{timeLeft(diagram.purgeAt)}</p>
          </div>
          <button
            type="button"
            className={`${ui.btn} ${ui.btnSecondary}`}
            onClick={() => restore(diagram)}
          >
            Restore
          </button>
          <button
            type="button"
            className="rounded-lg px-3 py-2 text-sm text-error transition hover:bg-error/10"
            onClick={() => deleteForever(diagram)}
          >
            Delete for good
          </button>
        </li>
      ))}
    </ul>
  );
}
