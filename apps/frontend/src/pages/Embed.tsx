import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { BoardFiles } from "@/lib/board-files";
import { shareApi } from "@/api/share";
import { isMaintenance } from "@/lib/api-error";
import { MaintenancePage } from "@/pages/MaintenancePage";
import { ExcalidrawCanvas } from "@/components/ExcalidrawCanvas";

export function Embed() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<{
    elements: unknown[];
    appState: Record<string, unknown>;
  } | null>(null);

  const [maintenance, setMaintenance] = useState(false);

  const files = useMemo(() => new BoardFiles({ shareToken: token ?? "" }), [token]);

  useEffect(() => {
    if (!token) return;
    shareApi
      .resolve(token)
      .then((res) => {
        const d = res.diagram ?? res;
        setData({ elements: d.elements ?? [], appState: d.appState ?? d.app_state ?? {} });
      })
      .catch((err: unknown) => setMaintenance(isMaintenance(err)));
  }, [token]);

  if (maintenance) return <MaintenancePage />;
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
