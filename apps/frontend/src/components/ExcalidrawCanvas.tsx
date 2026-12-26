import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CommandPaletteItem } from "@excalidraw/excalidraw/components/CommandPalette/types";
import type { LibraryPersistenceAdapter } from "@excalidraw/excalidraw/data/library";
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

type EditorProps = ExcalidrawProps & {
  /** Where the library of the person is kept. Without it, the library ends with the page. */
  readonly library?: LibraryPersistenceAdapter;
  /** Added to those of Excalidraw in the command palette. Without them there is no palette. */
  readonly commands?: CommandPaletteItem[];
};

const ExcalidrawLazy = lazy(async () => {
  const { CommandPalette, Excalidraw, useHandleLibrary } = await loadExcalidraw();

  function Editor({ library, commands, onInitialize, ...props }: EditorProps) {
    const [api, setApi] = useState<ExcalidrawApi | null>(null);
    const handleInitialize = useCallback(
      (editor: ExcalidrawApi) => {
        setApi(editor);
        onInitialize?.(editor);
      },
      [onInitialize],
    );
    useHandleLibrary(library ? { excalidrawAPI: api, adapter: library } : { excalidrawAPI: null });
    // The same element while the commands do not change, or the editor would render again each time.
    const palette = useMemo(
      () => commands && <CommandPalette customCommandPaletteItems={commands} />,
      [commands],
    );
    return (
      <Excalidraw {...props} onInitialize={handleInitialize}>
        {palette}
      </Excalidraw>
    );
  }
  return { default: Editor };
});

/** Excalidraw checks a link only the first time that it sees the element, and a link can change. */
const renderEmbeddable: ExcalidrawProps["renderEmbeddable"] = ({ link }) =>
  canEmbed(link) ? null : (
    <div className="flex h-full w-full items-center justify-center bg-surface p-4 text-center text-sm text-text-muted">
      This site cannot be shown on a board.
    </div>
  );

type ExcalidrawCanvasProps = Readonly<
  Pick<
    EditorProps,
    | "library"
    | "commands"
    | "onExcalidrawAPI"
    | "onInitialize"
    | "viewModeEnabled"
    | "objectsSnapModeEnabled"
    | "isCollaborating"
    | "onPointerUpdate"
    | "onUserFollow"
    | "userToFollow"
  >
> & {
  // Scenes are untyped JSON in the rest of the app, so these two are cast below.
  readonly initialData: {
    elements: unknown[];
    appState: Record<string, unknown>;
  };
  /** Where the images of the board come from. */
  readonly files: BoardFiles;
  readonly onChange?: (elements: readonly unknown[], appState: Record<string, unknown>) => void;
  /** The page puts its own bar, with the title, on top of the canvas. */
  readonly hasTopBar?: boolean;
};

/** The sidebar of a board, which the canvas does not get. */
const SIDEBAR_WIDTH = 56;

/** Where `CanvasTopBar` ends, with some room: it has two places, by the width of the canvas. */
const topBarEnd = () => (window.innerWidth - SIDEBAR_WIDTH < 1180 ? 156 : 100);

/**
 * The tools that the editor puts at the bottom on a phone, with some room. They only show once the
 * server says that the person can edit, which can be after the first view, so they are not measured.
 */
const PHONE_TOOLS = 125;

/** The rule of the editor for a phone, also when it lies on its side. */
function isPhone(): boolean {
  const width = window.innerWidth - SIDEBAR_WIDTH;
  return width < 600 || (window.innerHeight < 500 && width < 1000);
}

type InitialState = NonNullable<ExcalidrawProps["initialState"]>;

/** A board that nobody has moved yet, such as one that an agent drew, opens with all of it in view. */
function firstView(
  { elements, appState }: ExcalidrawCanvasProps["initialData"],
  hasTopBar?: boolean,
): InitialState | undefined {
  const drawn = (elements as readonly { isDeleted?: boolean }[]).filter((el) => !el.isDeleted);
  if (typeof appState.scrollX === "number" || drawn.length === 0) return undefined;
  const target = drawn as unknown as NonNullable<InitialState["viewport"]>["target"];
  const offsets = {
    ui: true as const,
    ...(hasTopBar && { top: topBarEnd(), ...(isPhone() && { bottom: PHONE_TOOLS }) }),
  };
  return { viewport: { target, fit: "scale-down", offsets } };
}

export function ExcalidrawCanvas({
  initialData,
  files,
  onChange,
  onExcalidrawAPI,
  hasTopBar,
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

  // The same object each time: a new one draws the editor again, which can call back here forever.
  const initialState = useMemo(() => firstView(loaded, hasTopBar), [loaded, hasTopBar]);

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
        initialState={initialState}
        validateEmbeddable={canEmbed}
        renderEmbeddable={renderEmbeddable}
        // Text to diagram needs a service that Drawhaus does not have. Mermaid stays.
        aiEnabled={false}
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
