import { describe, test, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, act, within, cleanup, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/api/api-keys", () => ({
  apiKeysApi: {
    list: vi.fn(),
    create: vi.fn(),
    revoke: vi.fn(),
  },
}));

vi.mock("@/api/workspaces", () => ({
  workspacesApi: {
    list: vi.fn(),
  },
}));

import { apiKeysApi, type ApiKeyResponse } from "@/api/api-keys";
import { workspacesApi } from "@/api/workspaces";
import { ApiKeysSettings } from "@/components/ApiKeysSettings";
import { ConfirmProvider } from "@/components/ConfirmDialog";

function renderKeys() {
  return render(
    <ConfirmProvider>
      <ApiKeysSettings />
    </ConfirmProvider>,
  );
}

async function confirmRevoke(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getAllByRole("button", { name: "Revoke" })[0]);
  const dialog = await screen.findByRole("dialog", { name: "Revoke API key" });
  await user.click(within(dialog).getByRole("button", { name: "Revoke" }));
}

const workspaces = [
  {
    id: "ws-1",
    name: "Personal",
    description: "",
    ownerId: "u1",
    isPersonal: true,
    color: "#000",
    icon: "",
    createdAt: "",
    updatedAt: "",
  },
  {
    id: "ws-2",
    name: "Team",
    description: "",
    ownerId: "u1",
    isPersonal: false,
    color: "#fff",
    icon: "",
    createdAt: "",
    updatedAt: "",
  },
];

function mockWorkspaces() {
  vi.mocked(workspacesApi.list).mockResolvedValue({ workspaces });
}

function getCreateSubmit(): HTMLButtonElement {
  // The submit button lives inside the modal form. The trigger button is outside any form.
  const buttons = screen.getAllByRole("button", { name: /Create key|Creating/ });
  const submit = buttons.find((b) => (b as HTMLButtonElement).form !== null);
  if (!submit) throw new Error("submit button not found");
  return submit as HTMLButtonElement;
}

function makeKey(overrides: Partial<ApiKeyResponse> = {}): ApiKeyResponse {
  return {
    id: "k1",
    name: "CI",
    workspaceId: "ws-1",
    keyPrefix: "dh_abc",
    readOnly: false,
    expiresAt: null,
    revokedAt: null,
    lastUsedAt: null,
    createdAt: "2024-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const clipboardWrite = vi.fn().mockResolvedValue(undefined);

// jsdom does not implement navigator.clipboard. Install a stable stub once.
Object.defineProperty(navigator, "clipboard", {
  configurable: true,
  value: { writeText: clipboardWrite },
});

describe("the expiration of a key", () => {
  // West of UTC, where midnight UTC still belongs to the day before.
  beforeEach(() => vi.stubEnv("TZ", "America/Mexico_City"));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  async function createExpiring(day: string): Promise<string> {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [] });
    vi.mocked(apiKeysApi.create).mockResolvedValue({ key: makeKey(), plainKey: "k" });
    mockWorkspaces();
    renderKeys();
    fireEvent.click(await screen.findByRole("button", { name: "Create key" }));
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "CI" } });
    fireEvent.change(screen.getByLabelText("Expiration (optional)"), { target: { value: day } });
    await act(async () => {
      fireEvent.submit(getCreateSubmit().form!);
    });
    return vi.mocked(apiKeysApi.create).mock.lastCall![0].expiresAt!;
  }

  test("lasts to the end of the chosen day, and the list shows that same day", async () => {
    const expiresAt = await createExpiring("2027-03-10");
    expect(expiresAt).toBe("2027-03-11T05:59:59.999Z");

    cleanup();
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [makeKey({ expiresAt })] });
    renderKeys();
    const shown = new Date(2027, 2, 10).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
    expect(await screen.findByText(shown)).toBeTruthy();
  });

  test("today is the first day offered, in the evening too, and the key still works", async () => {
    vi.useFakeTimers({ now: new Date("2027-03-11T03:00:00Z"), toFake: ["Date"] });

    const expiresAt = await createExpiring("2027-03-10");
    expect(new Date(expiresAt).getTime()).toBeGreaterThan(Date.now());

    fireEvent.click(screen.getByRole("button", { name: "Create key" }));
    expect(screen.getByLabelText("Expiration (optional)").getAttribute("min")).toBe("2027-03-10");
  });
});

describe("ApiKeysSettings", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clipboardWrite.mockClear();
  });

  test("shows loading then empty state when no keys exist", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [] });
    mockWorkspaces();
    renderKeys();
    expect(screen.getByText(/Loading/)).toBeTruthy();
    await waitFor(() => expect(screen.queryByText(/^Loading\.\.\.$/)).toBeNull());
    expect(screen.getByText("No API keys yet")).toBeTruthy();
  });

  test("renders a table row per key with status labels", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({
      keys: [
        makeKey({ id: "a", name: "Active key" }),
        makeKey({ id: "b", name: "Revoked key", revokedAt: "2024-01-02T00:00:00.000Z" }),
        makeKey({ id: "c", name: "Expired key", expiresAt: "2000-01-01T00:00:00.000Z" }),
      ],
    });
    mockWorkspaces();
    renderKeys();
    await waitFor(() => expect(screen.getByText("Active key")).toBeTruthy());
    expect(screen.getByText("Active")).toBeTruthy();
    expect(screen.getByText("Expired")).toBeTruthy();
    expect(screen.queryByText("Revoked")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: "Show revoked keys (1)" }));
    expect(screen.getByText("Revoked")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Hide revoked keys" }));
    expect(screen.queryByText("Revoked")).toBeNull();
  });

  test("workspaceName falls back to 'Unknown' when workspace is missing", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({
      keys: [makeKey({ workspaceId: "missing-ws" })],
    });
    mockWorkspaces();
    renderKeys();
    await waitFor(() => expect(screen.getByText("Unknown")).toBeTruthy());
  });

  test("clicking 'Create key' opens the form", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [] });
    mockWorkspaces();
    const user = userEvent.setup();
    renderKeys();
    await waitFor(() => expect(screen.queryByText(/^Loading\.\.\.$/)).toBeNull());
    // Trigger button is the only "Create key" before modal opens.
    await user.click(screen.getByRole("button", { name: "Create key" }));
    expect(screen.getByText("New API Key")).toBeTruthy();
    expect(screen.getByPlaceholderText(/e\.g\. Claude Code/)).toBeTruthy();
  });

  test("submit button is disabled with empty name", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [] });
    mockWorkspaces();
    const user = userEvent.setup();
    renderKeys();
    await waitFor(() => expect(screen.queryByText(/^Loading\.\.\.$/)).toBeNull());
    await user.click(screen.getAllByRole("button", { name: "Create key" })[0]);
    expect(getCreateSubmit().disabled).toBe(true);
  });

  test("creating a key shows the one-time plain key", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [] });
    mockWorkspaces();
    vi.mocked(apiKeysApi.create).mockResolvedValue({
      key: makeKey({ id: "new", name: "My key" }),
      plainKey: "dh_SECRET_PLAIN_TEXT",
    });

    const user = userEvent.setup();
    renderKeys();
    await waitFor(() => expect(screen.queryByText(/^Loading\.\.\.$/)).toBeNull());
    await user.click(screen.getByRole("button", { name: "Create key" }));
    await user.type(screen.getByPlaceholderText(/e\.g\. Claude Code/), "My key");

    await user.click(getCreateSubmit());

    await waitFor(() => expect(screen.getByText("dh_SECRET_PLAIN_TEXT")).toBeTruthy());
    expect(apiKeysApi.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: "My key", workspaceId: "ws-1" }),
    );
  });

  test("a key can be read-only, and the list says which ones are", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({
      keys: [makeKey(), makeKey({ id: "k2", name: "Panel", readOnly: true })],
    });
    mockWorkspaces();
    vi.mocked(apiKeysApi.create).mockResolvedValue({ key: makeKey(), plainKey: "k" });
    const user = userEvent.setup();
    renderKeys();

    const row = (await screen.findByText("Panel")).closest("tr")!;
    expect(within(row).getByText("Read only")).toBeTruthy();
    expect(screen.getAllByText("Read only")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Create key" }));
    await user.type(screen.getByPlaceholderText(/e\.g\. Claude Code/), "Herd");
    await user.click(screen.getByRole("checkbox", { name: "Read only" }));
    await user.click(getCreateSubmit());

    await waitFor(() =>
      expect(apiKeysApi.create).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Herd", readOnly: true }),
      ),
    );
  });

  test("clicking Copy writes plain key to clipboard and toggles the label", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [] });
    mockWorkspaces();
    vi.mocked(apiKeysApi.create).mockResolvedValue({
      key: makeKey({ id: "new", name: "X" }),
      plainKey: "dh_PLAINTEXT",
    });

    const user = userEvent.setup();
    // userEvent.setup() installs its own clipboard mock. Re-install ours afterward.
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: clipboardWrite },
    });

    renderKeys();
    await waitFor(() => expect(screen.queryByText(/^Loading\.\.\.$/)).toBeNull());
    await user.click(screen.getByRole("button", { name: "Create key" }));
    await user.type(screen.getByPlaceholderText(/e\.g\. Claude Code/), "X");
    await user.click(getCreateSubmit());

    const copyBtn = await screen.findByRole("button", { name: "Copy" });
    await user.click(copyBtn);
    expect(clipboardWrite).toHaveBeenCalledWith("dh_PLAINTEXT");
    expect(await screen.findByRole("button", { name: "Copied!" })).toBeTruthy();
  });

  test("create error surfaces the API error message", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [] });
    mockWorkspaces();
    vi.mocked(apiKeysApi.create).mockRejectedValue({
      response: { data: { error: "Name already taken" } },
    });

    const user = userEvent.setup();
    renderKeys();
    await waitFor(() => expect(screen.queryByText(/^Loading\.\.\.$/)).toBeNull());
    await user.click(screen.getByRole("button", { name: "Create key" }));
    await user.type(screen.getByPlaceholderText(/e\.g\. Claude Code/), "Dup");
    await user.click(getCreateSubmit());

    await waitFor(() => expect(screen.getByText("Name already taken")).toBeTruthy());
  });

  test("create error fallback message when no response detail", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [] });
    mockWorkspaces();
    vi.mocked(apiKeysApi.create).mockRejectedValue(new Error("nope"));

    const user = userEvent.setup();
    renderKeys();
    await waitFor(() => expect(screen.queryByText(/^Loading\.\.\.$/)).toBeNull());
    await user.click(screen.getByRole("button", { name: "Create key" }));
    await user.type(screen.getByPlaceholderText(/e\.g\. Claude Code/), "Z");
    await user.click(getCreateSubmit());

    await waitFor(() => expect(screen.getByText("Failed to create key")).toBeTruthy());
  });

  test("Cancel closes the form without creating", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [] });
    mockWorkspaces();
    const user = userEvent.setup();
    renderKeys();
    await waitFor(() => expect(screen.queryByText(/^Loading\.\.\.$/)).toBeNull());
    await user.click(screen.getByRole("button", { name: "Create key" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("New API Key")).toBeNull();
    expect(apiKeysApi.create).not.toHaveBeenCalled();
  });

  test("Revoke calls API and refreshes the list", async () => {
    const calls: ApiKeyResponse[][] = [
      [makeKey({ id: "k1", name: "K1" })],
      [makeKey({ id: "k1", name: "K1", revokedAt: "2024-02-02T00:00:00.000Z" })],
    ];
    vi.mocked(apiKeysApi.list).mockImplementation(() =>
      Promise.resolve({ keys: calls.shift() ?? [] }),
    );
    mockWorkspaces();
    vi.mocked(apiKeysApi.revoke).mockResolvedValue(undefined as never);

    const user = userEvent.setup();
    renderKeys();
    await waitFor(() => expect(screen.getByText("Active")).toBeTruthy());
    await confirmRevoke(user);
    await waitFor(() => expect(apiKeysApi.revoke).toHaveBeenCalledWith("k1"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Revoke" })).toBeNull());
  });

  test("Revoke error surfaces a banner error", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [makeKey()] });
    mockWorkspaces();
    vi.mocked(apiKeysApi.revoke).mockRejectedValue(new Error("nope"));

    const user = userEvent.setup();
    renderKeys();
    await waitFor(() => expect(screen.getByText("Active")).toBeTruthy());
    await confirmRevoke(user);
    await waitFor(() => expect(screen.getByText("Failed to revoke key")).toBeTruthy());
  });

  test("Revoke asks first and does nothing when cancelled", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [makeKey({ id: "k1", name: "K1" })] });
    mockWorkspaces();

    const user = userEvent.setup();
    renderKeys();
    await waitFor(() => expect(screen.getByText("Active")).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Revoke" }));
    const dialog = await screen.findByRole("dialog", { name: "Revoke API key" });
    expect(dialog.textContent).toMatch(/K1/);
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(apiKeysApi.revoke).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("with every key revoked the list says there are no active keys, even with the form open", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({
      keys: [makeKey({ id: "r", revokedAt: "2024-01-02T00:00:00.000Z" })],
    });
    mockWorkspaces();
    const user = userEvent.setup();
    renderKeys();
    await waitFor(() => expect(screen.getByText("No active API keys")).toBeTruthy());
    await user.click(screen.getByRole("button", { name: "Create key" }));
    expect(screen.getByText("No active API keys")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  test("a new key comes with the command that connects Claude Code, ready to copy", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [] });
    vi.mocked(apiKeysApi.create).mockResolvedValue({ key: makeKey(), plainKey: "dhk_new" });
    mockWorkspaces();
    const user = userEvent.setup();
    const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    renderKeys();
    await user.click(await screen.findByRole("button", { name: "Create key" }));
    await user.type(screen.getByLabelText("Name"), "Claude Code");
    await user.click(getCreateSubmit());

    await user.click(await screen.findByRole("button", { name: "Copy command" }));

    expect(copy).toHaveBeenCalledWith(
      `claude mcp add --transport http --scope user drawhaus ${window.location.origin}/mcp --header "Authorization: Bearer dhk_new"`,
    );
  });

  test("without a new key, the commands of each agent say where the key goes", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [makeKey()] });
    mockWorkspaces();
    const user = userEvent.setup();
    renderKeys();
    const connect = within(await screen.findByRole("region", { name: "Connect your agent" }));

    expect(connect.getByText(/claude mcp add .*Bearer YOUR_API_KEY"/)).toBeTruthy();

    expect(connect.getByText("claude mcp remove drawhaus")).toBeTruthy();

    await user.click(connect.getByRole("button", { name: "Codex" }));
    expect(connect.queryByText(/claude mcp remove/)).toBeNull();
    expect(connect.getByText('export DRAWHAUS_API_KEY="YOUR_API_KEY"')).toBeTruthy();
    expect(connect.queryByText(/claude mcp add/)).toBeNull();

    await user.click(connect.getByRole("button", { name: "Other agents" }));
    expect(connect.getByText(`${window.location.origin}/mcp`)).toBeTruthy();
    expect(connect.getByText("Authorization: Bearer YOUR_API_KEY")).toBeTruthy();
  });

  test("a new key that is revoked leaves the commands", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [makeKey({ id: "new" })] });
    vi.mocked(apiKeysApi.create).mockResolvedValue({
      key: makeKey({ id: "new" }),
      plainKey: "dhk_new",
    });
    vi.mocked(apiKeysApi.revoke).mockResolvedValue(undefined as never);
    mockWorkspaces();
    const user = userEvent.setup();
    renderKeys();
    await user.click(await screen.findByRole("button", { name: "Create key" }));
    await user.type(screen.getByLabelText("Name"), "Agent");
    await user.click(getCreateSubmit());
    expect(await screen.findByText(/claude mcp add .*dhk_new/)).toBeTruthy();

    await confirmRevoke(user);

    await waitFor(() => expect(screen.queryByText(/dhk_new/)).toBeNull());
    expect(screen.getByText(/claude mcp add .*YOUR_API_KEY/)).toBeTruthy();
  });

  test("a copy that fails says so beside its own text", async () => {
    vi.mocked(apiKeysApi.list).mockResolvedValue({ keys: [] });
    mockWorkspaces();
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("not allowed"));
    renderKeys();

    const copy = await screen.findByRole("button", { name: "Copy prompt" });
    await user.click(copy);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Could not copy/);
    expect(copy.parentElement!.parentElement!.contains(alert)).toBe(true);
  });

  test("list failure sets the error banner", async () => {
    vi.mocked(apiKeysApi.list).mockRejectedValue(new Error("oh no"));
    mockWorkspaces();
    await act(async () => {
      renderKeys();
    });
    await waitFor(() => expect(screen.getByText("Failed to load API keys")).toBeTruthy());
  });
});
