import { beforeEach, describe, test, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { driveApi } from "@/api/drive";
import { ExportPanel } from "@/components/board-sidebar/ExportPanel";
import { DriveImportModal } from "@/components/DriveImportModal";
import { DriveIntegrationCard } from "@/components/DriveIntegrationCard";

vi.mock("@excalidraw/excalidraw", () => ({}));
vi.mock("@/api/drive", () => ({
  driveApi: { getStatus: vi.fn(), export: vi.fn(), listFiles: vi.fn(), importFile: vi.fn() },
}));

/** What the server answers when Google no longer accepts the stored connection. */
const CONNECTION_LOST = { response: { status: 409, data: { error: "Please reconnect" } } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(driveApi.getStatus).mockResolvedValue({
    connected: true,
    autoBackupEnabled: false,
    scopes: "drive.file",
  } as never);
});

describe("a Drive connection that was lost", () => {
  test("is told when a board is exported, with what to do", async () => {
    vi.mocked(driveApi.export).mockRejectedValue(CONNECTION_LOST);
    const api = { getSceneElements: () => [], getAppState: () => ({}), getFiles: () => ({}) };
    render(<ExportPanel excalidrawApiRef={{ current: api } as never} />);

    await userEvent.click(await screen.findByRole("button", { name: /Drive/ }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Google Drive is disconnected. Connect it again in Settings.",
    );
  });

  test("offers to connect again in the import dialog", async () => {
    vi.mocked(driveApi.listFiles).mockRejectedValue(CONNECTION_LOST);
    render(<DriveImportModal open onClose={() => {}} onImported={() => {}} />);

    expect(await screen.findByRole("link", { name: /Connect Google Drive/ })).toBeTruthy();
  });
});

describe("coming back from Google without access to Drive", () => {
  test("says that nothing changed and what to do", async () => {
    render(
      <MemoryRouter initialEntries={["/settings?tab=integrations&drive=denied"]}>
        <DriveIntegrationCard />
      </MemoryRouter>,
    );

    expect((await screen.findByRole("alert")).textContent).toMatch(/did not give access to Drive/);
  });
});
