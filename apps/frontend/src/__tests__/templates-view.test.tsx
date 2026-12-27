import { describe, test, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { templatesApi } from "@/api/templates";
import { workspacesApi } from "@/api/workspaces";
import { TemplatesView } from "@/components/dashboard";
import { renderWithProviders } from "./_helpers/render";

const mine = { id: "a", title: "Mine", workspaceId: null, category: "general", usageCount: 0 };
const onStatusMessage = vi.fn();

describe("TemplatesView", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    onStatusMessage.mockReset();
    vi.spyOn(workspacesApi, "list").mockResolvedValue({ workspaces: [] });
  });

  test("a failed load does not say that there are no templates, and can be tried again", async () => {
    vi.spyOn(templatesApi, "list")
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({ templates: [mine] } as never);
    renderWithProviders(<TemplatesView workspaceId="ws-team" onStatusMessage={onStatusMessage} />);

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Could not load your templates.",
    );
    expect(screen.queryByText("No custom templates yet")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Mine")).toBeTruthy();
  });

  test("a failed delete is reported as an error and keeps the template", async () => {
    vi.spyOn(templatesApi, "list").mockResolvedValue({ templates: [mine] } as never);
    vi.spyOn(templatesApi, "delete").mockRejectedValue(new Error("boom"));
    renderWithProviders(<TemplatesView workspaceId="ws-team" onStatusMessage={onStatusMessage} />);

    await userEvent.click(await screen.findByTitle("Delete template"));

    expect(onStatusMessage.mock.calls).toEqual([
      [expect.stringContaining("Could not delete the template."), "error"],
    ]);
    expect(screen.getByText("Mine")).toBeTruthy();
  });

  test("Use creates the board in the workspace that is open", async () => {
    vi.spyOn(templatesApi, "list").mockResolvedValue({ templates: [mine] } as never);
    const use = vi
      .spyOn(templatesApi, "use")
      .mockResolvedValue({ diagram: { id: "d1", title: "Mine" } });
    renderWithProviders(<TemplatesView workspaceId="ws-team" onStatusMessage={onStatusMessage} />);

    await userEvent.click(await screen.findByRole("button", { name: "Use" }));

    expect(use).toHaveBeenCalledWith("a", { title: "Mine", workspaceId: "ws-team" });
  });
});
