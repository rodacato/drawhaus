import { lazy, Suspense, useCallback, useEffect, useMemo, useRef } from "react";
import type { ExcalidrawInitialDataState, ExcalidrawProps } from "@excalidraw/excalidraw/types";
import "@excalidraw/excalidraw/index.css";
import type { BoardFiles } from "@/lib/board-files";
import { useTheme } from "@/contexts/ThemeContext";
import {
  applyRemoteScene,
  loadExcalidraw,
  savedAppState,
  type ExcalidrawApi,
} from "@/lib/excalidraw";
import { canEmbed, guarded, hasForeignHtml, withoutForeignHtml } from "@/lib/foreign-content";

const ExcalidrawLazy = lazy(async () => {
  const { Excalidraw } = await loadExcalidraw();
  return { default: Excalidraw };
});

/** Excalidraw checks a link only the first time that it sees the element, and a link can change. */
const renderEmbeddable: ExcalidrawProps["renderEmbeddable"] = ({ link }) =>
  canEmbed(link) ? null : (
    <div className="flex h-full w-full items-center justify-center bg-surface p-4 text-center text-sm text-text-muted">
      This site cannot be shown on a board.
    </div>
  );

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
    () => ({
      elements: withoutForeignHtml(initialData.elements),
      appState: savedAppState(initialData.appState),
    }),
    [initialData],
  );

  const apiRef = useRef<ExcalidrawApi | null>(null);

  useEffect(() => {
    files.open();
    return () => files.close();
  }, [files]);

  const handleChange = useCallback(
    (elements: readonly unknown[], appState: Record<string, unknown>) => {
      // Pasted, dropped and library elements enter inside the editor. The clean scene calls back here.
      if (apiRef.current && hasForeignHtml(elements)) {
        applyRemoteScene(apiRef.current, { elements });
        return;
      }
      if (apiRef.current) files.load(apiRef.current, elements);
      onChange?.(elements, appState);
    },
    [files, onChange],
  );

  const handleApi = useCallback(
    (editor: ExcalidrawApi | null) => {
      const api = editor && guarded(editor);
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
        validateEmbeddable={canEmbed}
        renderEmbeddable={renderEmbeddable}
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
