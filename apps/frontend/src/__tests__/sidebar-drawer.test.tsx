import { expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ToastProvider, useToast } from "@/components/Toast";
import { Dialog } from "@/components/Dialog";
import { SidebarDrawer } from "@/components/board-sidebar/SidebarDrawer";

test("Escape closes the dialog and leaves the panel behind it, then closes the panel", async () => {
  const closeDialog = vi.fn();
  const closePanel = vi.fn();
  const withDialog = (isOpen: boolean) => (
    <SidebarDrawer open onClose={closePanel}>
      {isOpen && (
        <Dialog label="Share" onClose={closeDialog}>
          <button>Inside</button>
        </Dialog>
      )}
    </SidebarDrawer>
  );
  const { rerender } = render(withDialog(true));

  await userEvent.keyboard("{Escape}");
  expect(closeDialog).toHaveBeenCalledTimes(1);
  expect(closePanel).not.toHaveBeenCalled();

  rerender(withDialog(false));
  await userEvent.keyboard("{Escape}");
  expect(closePanel).toHaveBeenCalledTimes(1);
});

test("a click on a toast leaves the panel open", async () => {
  const closePanel = vi.fn();
  function Panel() {
    const toast = useToast();
    return <button onClick={() => toast("Saved")}>Save</button>;
  }
  render(
    <ToastProvider>
      <div id="board-sidebar">
        <SidebarDrawer open onClose={closePanel}>
          <Panel />
        </SidebarDrawer>
      </div>
      <p>Outside</p>
    </ToastProvider>,
  );
  await userEvent.click(screen.getByText("Save"));
  await userEvent.click(screen.getByText("Saved"));
  expect(closePanel).not.toHaveBeenCalled();

  await userEvent.click(screen.getByText("Outside"));
  expect(closePanel).toHaveBeenCalledTimes(1);
});
