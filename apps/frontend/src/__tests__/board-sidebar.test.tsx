import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { useLocation } from "react-router-dom";
import { renderWithProviders } from "./_helpers/render";
import { authApi } from "../api/auth";
import { BoardSidebar } from "../components/BoardSidebar";

const Path = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
};
const path = () => screen.getByRole("status").textContent;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function openSettings(onBeforeLeave: () => Promise<boolean>, saveState = "saved") {
  renderWithProviders(
    <>
      <BoardSidebar
        {...({} as Parameters<typeof BoardSidebar>[0])}
        diagramId="d1"
        userEmail="ana@example.com"
        excalidrawApiRef={{ current: null }}
        activePanel="settings"
        onActivePanelChange={() => {}}
        presenceUsers={[]}
        canEdit
        saveState={saveState}
        onBeforeLeave={onBeforeLeave}
        canvasPrefs={{} as never}
      />
      <Path />
    </>,
    { route: "/board/d1" },
  );
  await wait(0);
}

let logout: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.spyOn(authApi, "getMe").mockResolvedValue({ id: "u1", name: "Ana" } as never);
  logout = vi.spyOn(authApi, "logout").mockResolvedValue(undefined as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("leaving a board", () => {
  test("logging out asks when the last save failed, although the browser has no copy", async () => {
    await openSettings(async () => false);
    fireEvent.click(screen.getByRole("button", { name: "Logout" }));
    await wait(0);

    expect(screen.getByRole("dialog").textContent).toContain("lose changes");
    expect(logout).not.toHaveBeenCalled();
  });

  test("logging out does not ask when everything is saved", async () => {
    await openSettings(async () => true);
    fireEvent.click(screen.getByRole("button", { name: "Logout" }));
    await wait(0);
    expect(logout).toHaveBeenCalledTimes(1);
  });

  test("a save that stalls does not keep a person in", async () => {
    await openSettings(() => new Promise(() => {}));
    fireEvent.click(screen.getByTitle("Go to Dashboard"));
    await wait(4_900);
    expect(path()).toBe("/board/d1");
    await wait(200);
    expect(path()).toBe("/dashboard");
  });

  test("a save that stalls counts as unsaved for logging out", async () => {
    await openSettings(() => new Promise(() => {}));
    fireEvent.click(screen.getByRole("button", { name: "Logout" }));
    await wait(5_100);
    expect(screen.getByRole("dialog").textContent).toContain("lose changes");
  });
});
