export const TRIGGER_LABELS: Record<string, string> = {
  open: "Auto-save",
  close: "Auto-save",
  interval: "Auto-save",
  manual: "Manual",
  restore: "Before a restore",
  agent: "Before an agent's change",
};

/** With seconds: an agent can change a board more than once in a minute. */
export function exactTime(dateStr: string): string {
  return new Date(dateStr).toLocaleString();
}

export function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function SessionBadge({ activeUsers }: { readonly activeUsers: number }) {
  if (activeUsers <= 1) return null;
  return (
    <span
      className="inline-flex items-center gap-0.5 text-text-muted"
      title={`${activeUsers} users in session`}
    >
      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" className="shrink-0">
        <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
      </svg>
      {activeUsers}
    </span>
  );
}
