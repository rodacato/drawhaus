import { lazy, Suspense, useCallback, useMemo } from "react";
import type { ExcalidrawInitialDataState, ExcalidrawProps } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import { useTheme } from "@/contexts/ThemeContext";
import { loadExcalidraw, savedAppState, type ExcalidrawApi } from "@/lib/excalidraw";

const ExcalidrawLazy = lazy(async () => {
  const { Excalidraw } = await loadExcalidraw();
  return { default: Excalidraw };
});

type ExcalidrawCanvasProps = Readonly<
  Pick<ExcalidrawProps, "onExcalidrawAPI" | "viewModeEnabled" | "objectsSnapModeEnabled">
> & {
  // Scenes are untyped JSON in the rest of the app, so these two are cast below.
  readonly initialData: {
    elements: unknown[];
    appState: Record<string, unknown>;
  };
  readonly onChange?: (elements: readonly unknown[], appState: Record<string, unknown>) => void;
};

export function ExcalidrawCanvas({
  initialData,
  onChange,
  onExcalidrawAPI,
  ...props
}: ExcalidrawCanvasProps) {
  const { theme } = useTheme();
  const loaded = useMemo(
    () => ({ ...initialData, appState: savedAppState(initialData.appState) }),
    [initialData],
  );

  const handleApi = useCallback(
    (api: ExcalidrawApi | null) => {
      // The e2e tests read the scene from here; a production build drops this line.
      if (import.meta.env.DEV) Object.assign(window, { drawhausCanvas: api });
      onExcalidrawAPI?.(api);
    },
    [onExcalidrawAPI],
  );

  return (
    <Suspense
      fallback={
        <div className="flex h-full w-full items-center justify-center text-text-muted">
          Loading editor...
        </div>
      }
    >
      <ExcalidrawLazy
        {...props}
        onExcalidrawAPI={handleApi}
        initialData={loaded as ExcalidrawInitialDataState}
        onChange={onChange as ExcalidrawProps["onChange"]}
        theme={theme}
        UIOptions={{
          canvasActions: {
            export: false,
            saveAsImage: false,
            loadScene: false,
            saveToActiveFile: false,
          },
        }}
      />
    </Suspense>
  );
}
