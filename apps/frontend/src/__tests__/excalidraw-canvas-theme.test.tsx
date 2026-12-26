import { describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@excalidraw/excalidraw/index.css", () => ({}));
vi.mock("@excalidraw/excalidraw", () => ({
  useHandleLibrary: () => {},
  CommandPalette: () => null,
  Excalidraw: (props: { theme?: string; initialData?: { appState: object } }) => (
    <div
      data-testid="canvas"
      data-theme={props.theme}
      data-state={JSON.stringify(props.initialData?.appState)}
    />
  ),
}));

const themeState = vi.hoisted(() => ({ theme: "light" as "light" | "dark" }));
vi.mock("@/contexts/ThemeContext", () => ({
  useTheme: () => ({ theme: themeState.theme, toggleTheme: vi.fn(), setTheme: vi.fn() }),
}));

import { BoardFiles } from "../lib/board-files";
import { ExcalidrawCanvas } from "../components/ExcalidrawCanvas";

const files = new BoardFiles({ diagramId: "d1" });

describe("ExcalidrawCanvas", () => {
  test.each(["light", "dark"] as const)("hands the %s app theme to the canvas", async (theme) => {
    themeState.theme = theme;
    render(<ExcalidrawCanvas files={files} initialData={{ elements: [], appState: {} }} />);
    const canvas = await screen.findByTestId("canvas");
    expect(canvas.getAttribute("data-theme")).toBe(theme);
  });

  test("keeps the view and the styles of a saved board, and not the state of its session", async () => {
    const kept = {
      scrollX: 5,
      zoom: { value: 2 },
      currentItemRoughness: 0,
      gridSize: 10,
      exportBackground: false,
      colorTopPicks: { elementStroke: ["#1e1e1e"] },
    };
    const session = { searchMatches: [], selectedLinearElement: {}, openMenu: "shape", width: 9 };
    const appState = { ...kept, ...session };
    render(<ExcalidrawCanvas files={files} initialData={{ elements: [], appState }} />);
    const canvas = await screen.findByTestId("canvas");
    expect(JSON.parse(canvas.getAttribute("data-state")!)).toEqual(kept);
  });
});
