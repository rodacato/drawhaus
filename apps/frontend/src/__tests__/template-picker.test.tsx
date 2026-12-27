import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { useState } from "react";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { authApi } from "@/api/auth";
import { templatesApi } from "@/api/templates";
import { TemplatePicker } from "@/components/TemplatePicker";
import { renderWithProviders } from "./_helpers/render";

const template = (id: string, title: string, creatorId: string) => ({
  id,
  title,
  creatorId,
  workspaceId: "w",
  category: "general",
  usageCount: 0,
});

function openPicker() {
  renderWithProviders(
    <TemplatePicker
      open
      workspaceId="w"
      onClose={vi.fn()}
      onUseTemplate={vi.fn()}
      onUseBuiltIn={vi.fn()}
      onBlank={vi.fn()}
    />,
  );
}

describe("TemplatePicker", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal("confirm", () => true);
    vi.spyOn(authApi, "getMe").mockResolvedValue({ id: "me" } as never);
  });
  afterEach(() => vi.unstubAllGlobals());

  test("offers to delete only the templates of the person", async () => {
    vi.spyOn(templatesApi, "list").mockResolvedValue({
      templates: [template("a", "Mine", "me"), template("b", "Theirs", "other")],
    } as never);
    const remove = vi.spyOn(templatesApi, "delete").mockResolvedValue({ success: true });
    openPicker();

    await screen.findByText("Theirs");
    await waitFor(() => expect(screen.getAllByTitle("Delete template")).toHaveLength(1));
    await userEvent.click(screen.getByTitle("Delete template"));

    expect(remove.mock.calls).toEqual([["a"]]);
    await waitFor(() => expect(screen.queryByText("Mine")).toBeNull());
  });

  test("a failed delete says so and keeps the template", async () => {
    vi.spyOn(templatesApi, "list").mockResolvedValue({
      templates: [template("a", "Mine", "me")],
    } as never);
    vi.spyOn(templatesApi, "delete").mockRejectedValue(new Error("boom"));
    openPicker();

    await userEvent.click(await screen.findByTitle("Delete template"));

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Could not delete the template.",
    );
    expect(screen.getByText("Mine")).toBeTruthy();
  });

  test("a late failure of another workspace does not touch what is shown", async () => {
    let failLate = (_: Error) => {};
    vi.spyOn(templatesApi, "list").mockImplementation((id) =>
      id === "old"
        ? new Promise((_resolve, reject) => {
            failLate = reject;
          })
        : (Promise.resolve({ templates: [template("a", "Mine", "me")] }) as never),
    );
    const picker = (workspaceId: string) => (
      <TemplatePicker
        open
        workspaceId={workspaceId}
        onClose={vi.fn()}
        onUseTemplate={vi.fn()}
        onUseBuiltIn={vi.fn()}
        onBlank={vi.fn()}
      />
    );
    const Switcher = () => {
      const [id, setId] = useState("old");
      return (
        <>
          <button type="button" onClick={() => setId("w")}>
            switch
          </button>
          {picker(id)}
        </>
      );
    };
    renderWithProviders(<Switcher />);
    fireEvent.click(screen.getByText("switch"));
    await screen.findByText("Mine");

    await act(async () => failLate(new Error("timeout")));

    expect(screen.getByText("Mine")).toBeTruthy();
    expect(screen.queryByText("Could not load your templates.")).toBeNull();
  });

  test("a failed load says so, next to the built-in templates, and can be tried again", async () => {
    vi.spyOn(templatesApi, "list")
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValueOnce({ templates: [template("a", "Mine", "me")] } as never);
    openPicker();

    expect((await screen.findByRole("alert")).textContent).toContain(
      "Could not load your templates.",
    );
    expect(screen.getByText("Blank Canvas")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Mine")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
