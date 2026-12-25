import type { Page } from "@playwright/test";
import type { SceneElement } from "../fixtures/api";

// ExcalidrawCanvas exposes the editor's API here in development, which is what Vite serves.
type CanvasHook = {
  drawhausCanvas?: {
    getSceneElements(): SceneElement[];
    getAppState(): { scrollX: number; scrollY: number; zoom: { value: number } };
  } | null;
};

export function liveSceneElements(page: Page): Promise<SceneElement[]> {
  return page.evaluate(() =>
    ((window as unknown as CanvasHook).drawhausCanvas?.getSceneElements() ?? []).map(
      ({ id, type, x, y, width, height, version, text }) => ({
        id,
        type,
        x,
        y,
        width,
        height,
        version,
        text,
      }),
    ),
  );
}

export async function liveSceneIds(page: Page): Promise<string[]> {
  return (await liveSceneElements(page)).map((e) => e.id);
}

export function viewport(page: Page) {
  return page.evaluate(() => {
    const state = (window as unknown as CanvasHook).drawhausCanvas?.getAppState();
    if (!state) throw new Error("Excalidraw state is not available");
    return { scrollX: state.scrollX, scrollY: state.scrollY, zoom: state.zoom.value };
  });
}
