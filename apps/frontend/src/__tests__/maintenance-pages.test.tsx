import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { AxiosError, type AxiosAdapter } from "axios";
import { api } from "../api/client";
import { AppRouter } from "../router";
import { renderWithProviders } from "./_helpers/render";

// Excalidraw cannot be imported under vitest; the board, share and embed pages load it.
vi.mock("@/components/ExcalidrawCanvas", () => ({ ExcalidrawCanvas: () => null }));

const defaultAdapter = api.defaults.adapter;
const user = { id: "u1", name: "Ana", email: "ana@example.com", role: "user" };
const invite = { workspaceName: "Team", role: "editor" };
let answers: Record<string, unknown>;

// What maintenance mode leaves open, and the 503 that everything else gets.
const server: AxiosAdapter = async (config) => {
  const base = { statusText: "", headers: {}, config };
  const data = answers[`${config.method} ${config.url}`];
  if (data) return { ...base, status: 200, data };
  const response = { ...base, status: 503, data: { error: "x", code: "maintenance" } };
  throw new AxiosError("refused", "ERR_BAD_RESPONSE", config, null, response);
};

beforeEach(() => {
  // The page was open before maintenance began, so the layout did not see it.
  answers = { "get /api/auth/me": { user }, "get /api/site/status": { maintenanceMode: false } };
  api.defaults.adapter = server;
});

afterEach(() => {
  api.defaults.adapter = defaultAdapter;
});

const maintenancePage = () => screen.findByRole("heading", { name: "Under Maintenance" });

describe("during maintenance", () => {
  test.each(["/workspace-invite/t", "/share/t", "/embed/t", "/board/b1"])(
    "%s says so, instead of blaming the link or the connection",
    async (route) => {
      renderWithProviders(<AppRouter />, { route });

      expect(await maintenancePage()).toBeTruthy();
    },
  );

  test("an invitation that was already open says so when it cannot be accepted", async () => {
    answers["get /api/workspaces/invite/t"] = invite;
    renderWithProviders(<AppRouter />, { route: "/workspace-invite/t" });

    fireEvent.click(await screen.findByRole("button", { name: /accept/i }));

    expect(await maintenancePage()).toBeTruthy();
  });

  test("the login page says why a sign-in with a new account came back", async () => {
    answers["get /api/auth/me"] = undefined;
    renderWithProviders(<AppRouter />, { route: "/login?error=maintenance" });

    expect(await screen.findByText(/under maintenance/i)).toBeTruthy();
  });
});
