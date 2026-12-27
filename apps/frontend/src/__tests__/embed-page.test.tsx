import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { shareApi } from "@/api/share";
import { Embed } from "@/pages/Embed";
import { renderWithProviders } from "./_helpers/render";

// Excalidraw cannot be imported under vitest.
vi.mock("@/components/ExcalidrawCanvas", () => ({
  ExcalidrawCanvas: () => <div data-testid="canvas" />,
}));

const open = () => renderWithProviders(<Embed />, { route: "/embed/t", path: "/embed/:token" });

describe("an embed that cannot show its board", () => {
  beforeEach(() => vi.restoreAllMocks());

  test.each([404, 410])("says that the link is gone after a %s", async (status) => {
    vi.spyOn(shareApi, "resolve").mockRejectedValue({ response: { status } });
    open();

    expect((await screen.findByRole("alert")).textContent).toMatch(/deleted or has expired/);
    expect(screen.queryByText("Loading...")).toBeNull();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  test("offers to try again after any other failure", async () => {
    vi.spyOn(shareApi, "resolve")
      .mockRejectedValueOnce(new Error("Network Error"))
      .mockResolvedValueOnce({ elements: [], appState: {} } as never);
    open();

    expect((await screen.findByRole("alert")).textContent).toMatch(/Could not load this board/);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByTestId("canvas")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
