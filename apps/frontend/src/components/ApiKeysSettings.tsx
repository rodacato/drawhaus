import { useState, useEffect, useCallback } from "react";
import { apiKeysApi, type ApiKeyResponse } from "@/api/api-keys";
import { workspacesApi, type Workspace } from "@/api/workspaces";
import { ui } from "@/lib/ui";
import { useConfirm } from "@/components/ConfirmDialog";
import { ConnectAgent, CopyError } from "@/components/ConnectAgent";
import { endOfLocalDay, localDay } from "@/lib/format-utils";
import { getErrorMessage } from "@/lib/api-error";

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
  const [createReadOnly, setCreateReadOnly] = useState(false);
  const [creating, setCreating] = useState(false);

  // Post-create: show the plain key
  const [created, setCreated] = useState<{ id: string; plainKey: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState<string | null>(null);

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
        readOnly: createReadOnly,
        ...(createExpires ? { expiresAt: endOfLocalDay(createExpires).toISOString() } : {}),
      });
      setCreated({ id: res.key.id, plainKey: res.plainKey });
      setCreateName("");
      setCreateExpires("");
      setCreateReadOnly(false);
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
      setCreated((current) => (current?.id === id ? null : current));
      await loadKeys();
    } catch {
      setError("Failed to revoke key");
    }
  }

  async function handleCopy(text: string) {
    setCopyFailed(null);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setCopyFailed(text);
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
            setCreated(null);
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
      {created && (
        <div className="rounded-lg border border-success/30 bg-success/5 p-4 space-y-2">
          <p className="text-sm font-medium text-text-primary">
            Your API key was created. Copy it now — it won't be shown again.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 rounded bg-surface px-3 py-2 text-sm font-mono text-text-primary break-all border border-border">
              {created.plainKey}
            </code>
            <button
              className={`${ui.btn} ${ui.btnSecondary}`}
              onClick={() => handleCopy(created.plainKey)}
            >
              {copied === created.plainKey ? "Copied!" : "Copy"}
            </button>
          </div>
          {copyFailed === created.plainKey && <CopyError />}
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
            <label className="flex items-center gap-2 text-sm text-text-primary">
              <input
                type="checkbox"
                className="accent-primary"
                checked={createReadOnly}
                onChange={(e) => setCreateReadOnly(e.target.checked)}
                aria-describedby="api-key-read-only-hint"
              />
              Read only
            </label>
            <p id="api-key-read-only-hint" className={ui.muted}>
              For a panel or a script that only shows your boards. It cannot draw, comment or
              delete, and you cannot change this later.
            </p>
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
                    <td className="py-3 text-text-primary">
                      {k.name}
                      {k.readOnly && (
                        <span className="ml-2 whitespace-nowrap rounded bg-surface px-1.5 py-0.5 text-xs text-text-muted">
                          Read only
                        </span>
                      )}
                    </td>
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

      <ConnectAgent
        apiKey={created?.plainKey ?? null}
        copied={copied}
        copyFailed={copyFailed}
        onCopy={handleCopy}
      />
    </div>
  );
}
