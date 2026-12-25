import { describe, test, expect, beforeEach, vi } from "vitest";

const exportScene = vi.hoisted(() => vi.fn(async () => new Blob()));
vi.mock("@excalidraw/excalidraw", () => ({ exportScene }));

import { exportPng } from "../lib/excalidraw";

const configFor = async (appState: object) => {
  await exportPng({ elements: [], appState, files: null });
  return (exportScene.mock.calls[0] as unknown as [{ config: object }])[0].config;
};

describe("exportPng", () => {
  beforeEach(() => exportScene.mockClear());

  test("follows the export settings of the person", async () => {
    const frameRendering = { enabled: false, name: true, outline: true, clip: true };
    expect(
      await configFor({ exportBackground: false, exportEmbedScene: true, frameRendering }),
    ).toEqual({
      canvasBackgroundColor: false,
      embedScene: true,
      frames: { name: false, outline: false, clip: false },
    });
  });

  test("draws the background of the board by default", async () => {
    expect(await configFor({ exportBackground: true })).not.toHaveProperty("canvasBackgroundColor");
  });
});
