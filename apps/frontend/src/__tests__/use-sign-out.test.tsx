import { beforeEach, expect, test, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "./_helpers/render";
import { authApi } from "../api/auth";
import { boardFilesApi } from "../api/board-files";
import { useAuth } from "../contexts/AuthContext";
import { useSignOut } from "../lib/hooks/useSignOut";
import { BoardFiles } from "../lib/board-files";
import { UnsavedCopy } from "../lib/unsaved-copy";

function SignOut() {
  const signOut = useSignOut();
  const { user } = useAuth();
  return (
    <button disabled={!user} onClick={() => signOut()}>
      Leave
    </button>
  );
}

const copy = new UnsavedCopy("u1", "d1");
let logout: ReturnType<typeof vi.spyOn>;

beforeEach(async () => {
  vi.restoreAllMocks();
  localStorage.clear();
  vi.spyOn(authApi, "getMe").mockResolvedValue({ id: "u1", name: "Ana" } as never);
  logout = vi.spyOn(authApi, "logout").mockResolvedValue(undefined as never);
  renderWithProviders(<SignOut />);
  await waitFor(() => expect(screen.getByText("Leave")).toHaveProperty("disabled", false));
});

test("signing out with nothing unsaved does not ask", async () => {
  await userEvent.click(screen.getByText("Leave"));
  await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
});

test("signing out asks before it deletes unsaved changes, and then deletes them", async () => {
  copy.keep([{ id: "a", version: 1 }], {});

  await userEvent.click(screen.getByText("Leave"));
  await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
  expect(logout).not.toHaveBeenCalled();
  expect(copy.read()).not.toBeNull();

  await userEvent.click(screen.getByText("Leave"));
  await userEvent.click(await screen.findByRole("button", { name: "Log out" }));
  await waitFor(() => expect(copy.read()).toBeNull());
  copy.keep([{ id: "written while the board closes", version: 1 }], {});
  expect(copy.read()).toBeNull();
});

test("a sign-out that fails says so, and has deleted what the person gave up", async () => {
  copy.keep([{ id: "a", version: 1 }], {});
  logout.mockRejectedValue(new Error("network"));

  await userEvent.click(screen.getByText("Leave"));
  await userEvent.click(await screen.findByRole("button", { name: "Log out" }));
  expect(await screen.findByText(/Could not log out/)).toBeTruthy();
  expect(copy.read()).toBeNull();

  copy.keep([{ id: "drawn after it", version: 1 }], {});
  expect(copy.read(), "the person is still signed in").not.toBeNull();
});

test("a sign-out whose answer is lost still counts, and nothing is kept after it", async () => {
  copy.keep([{ id: "a", version: 1 }], {});
  logout.mockRejectedValue(new Error("timeout"));
  vi.mocked(authApi.getMe).mockRejectedValue({ response: { status: 401 } });

  await userEvent.click(screen.getByText("Leave"));
  await userEvent.click(await screen.findByRole("button", { name: "Log out" }));
  await waitFor(() => expect(screen.getByText("Leave")).toHaveProperty("disabled", true));

  copy.keep([{ id: "written while the board closes", version: 1 }], {});
  expect(copy.read()).toBeNull();
  expect(screen.queryByText(/Could not log out/)).toBeNull();
});

test("signing out asks when an image could not be sent, and then gives it up", async () => {
  const put = vi.spyOn(boardFilesApi, "put").mockRejectedValue(new Error("network"));
  const files = new BoardFiles({ diagramId: "d2", userId: "u1" });
  const id = "f1";
  const file = { id, mimeType: "image/png", dataURL: "data:image/png;base64,AA==", created: 1 };
  files.save([{ id: "i", type: "image", fileId: id }], { [id]: file } as never);
  await waitFor(() => expect(put).toHaveBeenCalled());

  await userEvent.click(screen.getByText("Leave"));
  await userEvent.click(await screen.findByRole("button", { name: "Log out" }));
  await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(files.getState()).toBe("idle"));
});

test("signing out waits for an image on its way instead of asking", async () => {
  let arrive = () => {};
  vi.spyOn(boardFilesApi, "put").mockReturnValue(new Promise((resolve) => (arrive = resolve)));
  const files = new BoardFiles({ diagramId: "d2", userId: "u1" });
  const file = { id: "f1", mimeType: "image/png", dataURL: "data:image/png;base64,AA==" };
  files.save([{ id: "i", type: "image", fileId: "f1" }], { f1: file } as never);

  await userEvent.click(screen.getByText("Leave"));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(logout).not.toHaveBeenCalled();
  arrive();
  await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole("dialog")).toBeNull();
});
