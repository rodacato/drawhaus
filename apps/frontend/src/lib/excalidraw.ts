import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";

export type ExcalidrawApi = ExcalidrawImperativeAPI;

/** On demand: a static import would pull Excalidraw into every chunk that reaches this file. */
export const loadExcalidraw = () => import("@excalidraw/excalidraw");

type SceneUpdate = Parameters<ExcalidrawApi["updateScene"]>[0];
type CaptureUpdate = NonNullable<SceneUpdate["captureUpdate"]>;

export type UntypedScene = {
  elements?: readonly unknown[];
  appState?: Record<string, unknown>;
};

// Type-only on purpose: importing the runtime constant would pull Excalidraw into the entry bundle.
const NEVER: CaptureUpdate = "NEVER";
const IMMEDIATELY: CaptureUpdate = "IMMEDIATELY";

function update(api: ExcalidrawApi, scene: UntypedScene, captureUpdate: CaptureUpdate) {
  // Scenes arrive as JSON from the socket, REST or IndexedDB, so this is where they get typed.
  api.updateScene({ ...scene, captureUpdate } as unknown as SceneUpdate);
}

/**
 * Apply a scene that did not come from this user's hand: a collaborator's change, the server's
 * copy, a restore, a followed viewport. Excalidraw keeps such updates out of the undo stack only
 * when told so; otherwise the next local action captures them and undo reverts them.
 */
export function applyRemoteScene(api: ExcalidrawApi, scene: UntypedScene): void {
  update(api, scene, NEVER);
}

/** The same, for a live change of a person in the room: what they move glides with their cursor. */
export function applyLiveChange(
  api: ExcalidrawApi,
  elements: readonly unknown[],
  userId: string,
): void {
  api.updateScene({
    elements,
    captureUpdate: NEVER,
    animateTransforms: { collaboratorId: userId },
  } as unknown as SceneUpdate);
}

const KEPT_APP_STATE = new Set([
  "scrollX",
  "scrollY",
  "zoom",
  "name",
  "gridSize",
  "gridStep",
  "gridModeEnabled",
  "viewBackgroundColor",
  "objectsSnapModeEnabled",
  "zenModeEnabled",
  "stats",
  "frameRendering",
  "exportBackground",
  "exportEmbedScene",
  "exportFileType",
  "exportScale",
  "exportWithDarkMode",
  "colorTopPicks",
  "fontTopPicks",
]);

/**
 * What a saved app state gives back to the editor. The rest belongs to the session that saved it
 * (search, selection, open menus), and its shape changes with the version of Excalidraw: the
 * search of 0.18.0 stops the current one.
 */
export function savedAppState(appState: Record<string, unknown> = {}): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(appState).filter(
      ([key]) => KEPT_APP_STATE.has(key) || key.startsWith("currentItem"),
    ),
  );
}

/** Longer than the animation of the panels at the sides of the canvas. */
const PANELS_SETTLE_MS = 400;

/**
 * Selects an element and brings its middle to the middle of the canvas, at any zoom. The click that
 * asks for it can open or close a panel, so it follows the size of the canvas until that ends.
 */
export async function centerOnElement(
  api: ExcalidrawApi,
  elementId: string,
  canvas: HTMLElement,
): Promise<void> {
  const element = api.getSceneElements().find((el) => el.id === elementId);
  if (!element) return;
  const { getCommonBounds } = await loadExcalidraw();
  const [left, top, right, bottom] = getCommonBounds([element]);
  api.updateScene({ appState: { selectedElementIds: { [elementId]: true } } });

  // It also calls back once at the start.
  const observer = new ResizeObserver(() => {
    const { zoom } = api.getAppState();
    api.updateScene({
      appState: {
        scrollX: canvas.clientWidth / 2 / zoom.value - (left + right) / 2,
        scrollY: canvas.clientHeight / 2 / zoom.value - (top + bottom) / 2,
      },
    });
  });
  observer.observe(canvas);
  setTimeout(() => observer.disconnect(), PANELS_SETTLE_MS);
}

/** Apply a scene the user chose, as one undoable step. */
export function applyLocalScene(api: ExcalidrawApi, scene: UntypedScene): void {
  update(api, scene, IMMEDIATELY);
}

export type ExportableScene = {
  elements: readonly unknown[];
  appState: object;
  files: object | null;
};

type ExportData = import("@excalidraw/excalidraw").ExportSceneData;

const THUMBNAIL_SIZE = 300;

function exportData(scene: ExportableScene): ExportData {
  return {
    elements: scene.elements as ExportData["elements"],
    appState: scene.appState as ExportData["appState"],
    files: scene.files as ExportData["files"],
  };
}

/**
 * What the person chose in Excalidraw's own menus. The theme is left out on purpose: exports are
 * always light, whatever theme the person has on.
 */
function frameAndBackground({ appState }: ExportableScene) {
  const { exportBackground, frameRendering } = appState as Partial<AppState>;
  const { enabled = true, ...frames } = frameRendering ?? {};
  return {
    ...(exportBackground === false && { canvasBackgroundColor: false as const }),
    frames: enabled ? frames : { name: false, outline: false, clip: false },
  };
}

function fileConfig(scene: ExportableScene) {
  const { exportEmbedScene = false } = scene.appState as Partial<AppState>;
  return { ...frameAndBackground(scene), embedScene: exportEmbedScene };
}

export function sceneOf(api: ExcalidrawApi): ExportableScene {
  return {
    elements: api.getSceneElements(),
    appState: api.getAppState(),
    files: api.getFiles(),
  };
}

export async function exportPng(scene: ExportableScene): Promise<Blob> {
  const { exportScene } = await loadExcalidraw();
  return exportScene({ type: "png", data: exportData(scene), config: fileConfig(scene) });
}

export async function exportSvg(scene: ExportableScene): Promise<Blob> {
  const { exportScene } = await loadExcalidraw();
  const svg = await exportScene({
    type: "svg",
    data: exportData(scene),
    config: fileConfig(scene),
  });
  return new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
}

export async function exportCanvas(
  scene: ExportableScene,
  maxWidthOrHeight: number,
): Promise<HTMLCanvasElement> {
  const { exportScene } = await loadExcalidraw();
  return exportScene({
    type: "canvas",
    data: exportData(scene),
    config: { ...frameAndBackground(scene), maxWidthOrHeight },
  });
}

/** A small PNG of the scene, as a data URL. */
export async function exportThumbnail(scene: ExportableScene): Promise<string> {
  const { exportScene } = await loadExcalidraw();
  const blob = await exportScene({
    type: "png",
    data: exportData(scene),
    config: { ...frameAndBackground(scene), maxWidthOrHeight: THUMBNAIL_SIZE },
  });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Stored elements may lack fields such as `seed`, and `updateScene` renders those as blanks. */
export async function restoreElements(elements: readonly unknown[]): Promise<unknown[]> {
  const excalidraw = await loadExcalidraw();
  type Stored = Parameters<typeof excalidraw.restoreElements>[0];
  return excalidraw.restoreElements(elements as Stored, null);
}

/** Turns the skeletons of the Mermaid and PlantUML converters into full elements. */
export async function elementsFromSkeletons(
  skeletons: readonly unknown[],
  { keepIds = false }: { keepIds?: boolean } = {},
) {
  const { convertToExcalidrawElements } = await loadExcalidraw();
  type Skeletons = Parameters<typeof convertToExcalidrawElements>[0];
  return convertToExcalidrawElements(skeletons as Skeletons, { regenerateIds: !keepIds });
}
