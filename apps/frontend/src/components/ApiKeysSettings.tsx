import { useState, useEffect, useCallback } from "react";
import { apiKeysApi, type ApiKeyResponse } from "@/api/api-keys";
import { workspacesApi, type Workspace } from "@/api/workspaces";
import { ui } from "@/lib/ui";
import { useConfirm } from "@/components/ConfirmDialog";
import { endOfLocalDay, localDay } from "@/lib/format-utils";
import { getErrorMessage } from "@/lib/api-error";

const API_URL = import.meta.env.VITE_API_URL || window.location.origin;

function connectCommand(key: string): string {
  return `claude mcp add --transport http drawhaus ${API_URL}/mcp --header "Authorization: Bearer ${key}"`;
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function keyStatus(key: ApiKeyResponse): { label: string; className: string } {
  if (key.revokedAt) return { label: "Revoked", className: "text-text-muted" };
  if (key.expiresAt && new Date(key.expiresAt) < new Date())
    return { label: "Expired", className: "text-warning" };
  return { label: "Active", className: "text-success" };
}

export function ApiKeysSettings() {
  const [keys, setKeys] = useState<ApiKeyResponse[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showRevoked, setShowRevoked] = useState(false);
  const confirm = useConfirm();

  // Create modal state
  const [showCreate, setShowCreate] = useState(false);
  const [createName, setCreateName] = useState("");
  const [createWorkspaceId, setCreateWorkspaceId] = useState("");
  const [createExpires, setCreateExpires] = useState("");
  const [creating, setCreating] = useState(false);

  // Post-create: show the plain key
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const loadKeys = useCallback(async () => {
    try {
      const res = await apiKeysApi.list();
      setKeys(res.keys);
    } catch {
      setError("Failed to load API keys");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadKeys();
    workspacesApi
      .list()
      .then((res) => {
        setWorkspaces(res.workspaces);
        if (res.workspaces.length > 0) setCreateWorkspaceId(res.workspaces[0].id);
      })
      .catch(() => {});
  }, [loadKeys]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const res = await apiKeysApi.create({
        name: createName.trim(),
        workspaceId: createWorkspaceId,
        ...(createExpires ? { expiresAt: endOfLocalDay(createExpires).toISOString() } : {}),
      });
      setCreatedKey(res.plainKey);
      setCreateName("");
      setCreateExpires("");
      setShowCreate(false);
      await loadKeys();
    } catch (err: unknown) {
      const msg = getErrorMessage(err, "Failed to create key");
      setError(msg);
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(key: ApiKeyResponse) {
    const ok = await confirm({
      title: "Revoke API key",
      message: `Revoke "${key.name}"? Anything using it stops working immediately and this cannot be undone.`,
      confirmLabel: "Revoke",
      variant: "danger",
    });
    if (!ok) return;
    const id = key.id;
    try {
      await apiKeysApi.revoke(id);
      await loadKeys();
    } catch {
      setError("Failed to revoke key");
    }
  }

  async function handleCopy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setError("Could not copy. Select the text and copy it manually.");
    }
  }

  const workspaceName = (id: string) => workspaces.find((w) => w.id === id)?.name ?? "Unknown";

  const revokedCount = keys.filter((k) => k.revokedAt).length;
  const visibleKeys = showRevoked ? keys : keys.filter((k) => !k.revokedAt);

  if (loading) return <p className={ui.muted}>Loading...</p>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className={ui.h2}>API Keys</h2>
          <p className={`${ui.muted} mt-1`}>Keys for agents (MCP) and scripts (the /v1/ API).</p>
        </div>
        <button
          className={`${ui.btn} ${ui.btnPrimary}`}
          onClick={() => {
            setShowCreate(true);
            setCreatedKey(null);
          }}
        >
          Create key
        </button>
      </div>

      {error && (
        <div role="alert" className={ui.alertError}>
          {error}
        </div>
      )}

      {/* Post-create: show the plain key once */}
      {createdKey && (
        <div className="rounded-lg border border-success/30 bg-success/5 p-4 space-y-2">
          <p className="text-sm font-medium text-text-primary">
            Your API key was created. Copy it now — it won't be shown again.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded bg-surface px-3 py-2 text-sm font-mono text-text-primary break-all border border-border">
              {createdKey}
            </code>
            <button
              className={`${ui.btn} ${ui.btnSecondary}`}
              onClick={() => handleCopy(createdKey)}
            >
              {copied === createdKey ? "Copied!" : "Copy"}
            </button>
          </div>
          <p className="pt-2 text-sm text-text-primary">
            To connect Claude Code, run this in a terminal. Other agents need the same URL and key.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded bg-surface px-3 py-2 text-sm font-mono text-text-primary break-all border border-border">
              {connectCommand(createdKey)}
            </code>
            <button
              className={`${ui.btn} ${ui.btnSecondary}`}
              onClick={() => handleCopy(connectCommand(createdKey))}
              aria-label="Copy command"
            >
              {copied === connectCommand(createdKey) ? "Copied!" : "Copy"}
            </button>
          </div>
        </div>
      )}

      {/* Create modal */}
      {showCreate && (
        <div className={ui.card}>
          <h3 className="text-sm font-semibold text-text-primary mb-4">New API Key</h3>
          <form onSubmit={handleCreate} className="space-y-4">
            <label className={ui.label}>
              <span>Name</span>
              <input
                className={ui.input}
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder="e.g. Claude Code, CI/CD"
                required
                maxLength={100}
                aria-describedby="api-key-name-hint"
              />
            </label>
            <p id="api-key-name-hint" className={ui.muted}>
              Agents sign their comments with this name, and everyone on the board sees it.
            </p>
            <label className={ui.label}>
              <span>Workspace</span>
              <select
                className={ui.input}
                value={createWorkspaceId}
                onChange={(e) => setCreateWorkspaceId(e.target.value)}
                required
              >
                {workspaces.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <label className={ui.label}>
              <span>Expiration (optional)</span>
              <input
                type="date"
                className={ui.input}
                value={createExpires}
                onChange={(e) => setCreateExpires(e.target.value)}
                min={localDay(new Date())}
              />
            </label>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                className={`${ui.btn} ${ui.btnSecondary}`}
                onClick={() => setShowCreate(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={`${ui.btn} ${ui.btnPrimary}`}
                disabled={creating || !createName.trim()}
              >
                {creating ? "Creating..." : "Create key"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Keys list */}
      {revokedCount > 0 && (
        <button
          type="button"
          className="text-xs font-medium text-primary hover:underline"
          onClick={() => setShowRevoked((value) => !value)}
        >
          {showRevoked ? "Hide revoked keys" : `Show revoked keys (${revokedCount})`}
        </button>
      )}

      {visibleKeys.length === 0 ? (
        <div className={ui.empty}>
          {keys.length === 0 ? (
            <>
              <p className="font-medium">No API keys yet</p>
              <p className="mt-1">Create one to connect an agent or a script to your diagrams.</p>
            </>
          ) : (
            <p className="font-medium">No active API keys</p>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-text-muted">
                <th className="pb-2 font-medium">Name</th>
                <th className="pb-2 font-medium">Workspace</th>
                <th className="pb-2 font-medium">Key</th>
                <th className="pb-2 font-medium">Last used</th>
                <th className="pb-2 font-medium">Expires</th>
                <th className="pb-2 font-medium">Status</th>
                <th className="pb-2 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {visibleKeys.map((k) => {
                const status = keyStatus(k);
                const isActive =
                  !k.revokedAt && (!k.expiresAt || new Date(k.expiresAt) >= new Date());
                return (
                  <tr key={k.id} className="border-b border-border/50">
                    <td className="py-3 text-text-primary">{k.name}</td>
                    <td className="py-3 text-text-secondary">{workspaceName(k.workspaceId)}</td>
                    <td className="py-3 font-mono text-text-muted">{k.keyPrefix}...</td>
                    <td className="py-3 text-text-secondary">{formatDate(k.lastUsedAt)}</td>
                    <td className="py-3 text-text-secondary">
                      {k.expiresAt ? formatDate(k.expiresAt) : "Never"}
                    </td>
                    <td className={`py-3 font-medium ${status.className}`}>{status.label}</td>
                    <td className="py-3 text-right">
                      {isActive && (
                        <button
                          className={`${ui.btn} ${ui.btnDanger} !h-8 !px-3 !text-xs`}
                          onClick={() => handleRevoke(k)}
                        >
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
