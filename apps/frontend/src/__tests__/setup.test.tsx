import { beforeEach, describe, test, expect, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { authApi } from "@/api/auth";
import { setupApi, type SetupStatus } from "@/api/setup";
import { Setup } from "@/pages/Setup";
import { renderWithProviders } from "./_helpers/render";

vi.mock("@/api/auth", () => ({ authApi: { getMe: vi.fn() } }));
vi.mock("@/api/setup", () => ({
  setupApi: {
    getStatus: vi.fn(),
    submitStep2: vi.fn(),
    skipIntegrations: vi.fn(),
    complete: vi.fn(),
  },
}));

const SKIP = "Skip for now & finish setup";

/** An instance with users whose setup never finished: the server answers by its instance name. */
let server: { completed: boolean; step: number };

function renderWizard() {
  renderWithProviders(
    <Routes>
      <Route path="/setup" element={<Setup />} />
      <Route path="/login" element={<p>login page</p>} />
      <Route path="/dashboard" element={<p>dashboard page</p>} />
    </Routes>,
    { route: "/setup" },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  server = { completed: false, step: 2 };
  vi.mocked(authApi.getMe).mockResolvedValue({ id: "u1", role: "admin" } as never);
  vi.mocked(setupApi.getStatus).mockImplementation(
    async () => ({ setupCompleted: server.completed, step: server.step }) as SetupStatus,
  );
  vi.mocked(setupApi.submitStep2).mockResolvedValue({} as never);
  vi.mocked(setupApi.skipIntegrations).mockResolvedValue({} as never);
  vi.mocked(setupApi.complete).mockImplementation((async () => {
    server.completed = true;
  }) as never);
});

describe("Setup wizard on an instance that already has users", () => {
  test("keeping the default name still moves on, and skipping finishes the setup", async () => {
    renderWizard();

    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await userEvent.click(await screen.findByRole("button", { name: SKIP }));

    expect(await screen.findByText("dashboard page")).toBeTruthy();
    expect(server.completed).toBe(true);
  });

  test("a failure to finish is shown and the step can be tried again", async () => {
    server.step = 3;
    vi.mocked(setupApi.complete).mockRejectedValueOnce({
      response: { data: { error: "Admin access required" } },
    });
    renderWizard();

    await userEvent.click(await screen.findByRole("button", { name: SKIP }));
    expect((await screen.findByRole("alert")).textContent).toBe("Admin access required");

    await userEvent.click(screen.getByRole("button", { name: SKIP }));
    expect(await screen.findByText("dashboard page")).toBeTruthy();
  });

  test("a signed-out visitor is sent to sign in, since only an admin can finish", async () => {
    vi.mocked(authApi.getMe).mockRejectedValue(new Error("no session"));
    renderWizard();

    expect(await screen.findByText("login page")).toBeTruthy();
  });

  test("a signed-out visitor of an empty instance stays to create the admin", async () => {
    server.step = 1;
    vi.mocked(authApi.getMe).mockRejectedValue(new Error("no session"));
    renderWizard();

    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Create admin account" })).toBeTruthy(),
    );
  });
});
