import { lazy, Suspense, useCallback, useEffect, useMemo, useRef } from "react";
import type { ExcalidrawInitialDataState, ExcalidrawProps } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import type { BoardFiles } from "@/lib/board-files";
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
  /** Where the images of the board come from. */
  readonly files: BoardFiles;
  readonly onChange?: (elements: readonly unknown[], appState: Record<string, unknown>) => void;
};

export function ExcalidrawCanvas({
  initialData,
  files,
  onChange,
  onExcalidrawAPI,
  ...props
}: ExcalidrawCanvasProps) {
  const { theme } = useTheme();
  const loaded = useMemo(
    () => ({ ...initialData, appState: savedAppState(initialData.appState) }),
    [initialData],
  );

  const apiRef = useRef<ExcalidrawApi | null>(null);

  useEffect(() => {
    files.open();
    return () => files.close();
  }, [files]);

  const handleChange = useCallback(
    (elements: readonly unknown[], appState: Record<string, unknown>) => {
      if (apiRef.current) files.load(apiRef.current, elements);
      onChange?.(elements, appState);
    },
    [files, onChange],
  );

  const handleApi = useCallback(
    (api: ExcalidrawApi | null) => {
      // The e2e tests read the scene from here; a production build drops this line.
      if (import.meta.env.DEV) Object.assign(window, { drawhausCanvas: api });
      apiRef.current = api;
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
        onChange={handleChange as unknown as ExcalidrawProps["onChange"]}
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
