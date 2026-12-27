import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { BoardFiles } from "@/lib/board-files";
import { shareApi } from "@/api/share";
import { isMaintenance } from "@/lib/api-error";
import { MaintenancePage } from "@/pages/MaintenancePage";
import { ExcalidrawCanvas } from "@/components/ExcalidrawCanvas";
import { ui } from "@/lib/ui";

export function Embed() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<{
    elements: unknown[];
    appState: Record<string, unknown>;
  } | null>(null);

  const [maintenance, setMaintenance] = useState(false);

  const files = useMemo(() => new BoardFiles({ shareToken: token ?? "" }), [token]);

  const [error, setError] = useState<"gone" | "failed" | null>(null);

  const load = useCallback(() => {
    if (!token) return;
    setError(null);
    shareApi
      .resolve(token)
      .then((res) => {
        const d = res.diagram ?? res;
        setData({ elements: d.elements ?? [], appState: d.appState ?? d.app_state ?? {} });
      })
      .catch((err: { response?: { status?: number } }) => {
        if (isMaintenance(err)) return setMaintenance(true);
        const status = err?.response?.status;
        setError(status === 404 || status === 410 ? "gone" : "failed");
      });
  }, [token]);

  useEffect(load, [load]);

  if (maintenance) return <MaintenancePage />;
  if (error)
    return (
      <div
        role="alert"
        className="flex h-screen flex-col items-center justify-center gap-3 px-4 text-center text-sm text-text-muted"
      >
        {error === "gone"
          ? "This board is not available. Its link was deleted or has expired. Ask its owner for a new one."
          : "Could not load this board. Check your connection and try again."}
        {error === "failed" && (
          <button type="button" className={`${ui.btn} ${ui.btnSecondary}`} onClick={load}>
            Try again
          </button>
        )}
      </div>
    );

  if (!data)
    return (
      <div className="flex h-screen items-center justify-center text-sm text-text-muted">
        Loading...
      </div>
    );

  return (
    <div className="h-screen w-screen">
      <ExcalidrawCanvas
        files={files}
        initialData={{
          elements: data.elements,
          appState: { ...data.appState, viewBackgroundColor: "#ffffff" },
        }}
        viewModeEnabled={true}
      />
    </div>
  );
}
