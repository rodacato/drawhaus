import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { CaptureUpdateActionType } from "@excalidraw/excalidraw/store";

export type ExcalidrawApi = ExcalidrawImperativeAPI;

/** On demand: a static import would pull Excalidraw into every chunk that reaches this file. */
export const loadExcalidraw = () => import("@excalidraw/excalidraw");

type SceneUpdate = Parameters<ExcalidrawApi["updateScene"]>[0];

export type UntypedScene = {
  elements?: readonly unknown[];
  appState?: Record<string, unknown>;
};

// Type-only on purpose: importing the runtime constant would pull Excalidraw into the entry bundle.
const NEVER: CaptureUpdateActionType = "NEVER";
const IMMEDIATELY: CaptureUpdateActionType = "IMMEDIATELY";

function update(api: ExcalidrawApi, scene: UntypedScene, captureUpdate: CaptureUpdateActionType) {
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

/** Apply a scene the user chose, as one undoable step. */
export function applyLocalScene(api: ExcalidrawApi, scene: UntypedScene): void {
  update(api, scene, IMMEDIATELY);
}

export type ExportableScene = {
  elements: readonly unknown[];
  appState: object;
  files: object | null;
};

type ExportOptions = Parameters<Awaited<ReturnType<typeof loadExcalidraw>>["exportToBlob"]>[0];

const THUMBNAIL_SIZE = 300;

/** Exports are always light, whatever theme the person has on. */
function lightExport(scene: ExportableScene): ExportOptions {
  return {
    elements: scene.elements as ExportOptions["elements"],
    appState: { ...scene.appState, exportWithDarkMode: false },
    files: scene.files as ExportOptions["files"],
  };
}

export function sceneOf(api: ExcalidrawApi): ExportableScene {
  return {
    elements: api.getSceneElements(),
    appState: api.getAppState(),
    files: api.getFiles(),
  };
}

export async function exportPng(scene: ExportableScene): Promise<Blob> {
  const { exportToBlob } = await loadExcalidraw();
  return exportToBlob(lightExport(scene));
}

export async function exportSvg(scene: ExportableScene): Promise<Blob> {
  const { exportToSvg } = await loadExcalidraw();
  const svg = await exportToSvg(lightExport(scene));
  return new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
}

export async function exportCanvas(
  scene: ExportableScene,
  maxWidthOrHeight: number,
): Promise<HTMLCanvasElement> {
  const { exportToCanvas } = await loadExcalidraw();
  return exportToCanvas({ ...lightExport(scene), maxWidthOrHeight });
}

/** A small PNG of the scene, as a data URL. */
export async function exportThumbnail(scene: ExportableScene): Promise<string> {
  const { exportToBlob } = await loadExcalidraw();
  const blob = await exportToBlob({ ...lightExport(scene), maxWidthOrHeight: THUMBNAIL_SIZE });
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
export async function elementsFromSkeletons(skeletons: readonly unknown[]) {
  const { convertToExcalidrawElements } = await loadExcalidraw();
  type Skeletons = Parameters<typeof convertToExcalidrawElements>[0];
  return convertToExcalidrawElements(skeletons as Skeletons);
}
