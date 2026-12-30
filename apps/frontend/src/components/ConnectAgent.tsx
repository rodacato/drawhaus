import { useState } from "react";
import { ui } from "@/lib/ui";

const API_URL = import.meta.env.VITE_API_URL || window.location.origin;
const MCP_URL = `${API_URL}/mcp`;
const KEY_PLACEHOLDER = "YOUR_API_KEY";

const FIRST_PROMPT =
  "Draw how signing in works in this project on Drawhaus. Keep it simple, and give me the link.";

const NEXT_STEPS = [
  {
    title: "Say who it is for",
    example: "“Explain it to someone who does not code”, or “I want a map of the code”.",
  },
  {
    title: "Ask for one idea at a time",
    example: "“First the general picture. Then a board only for the payments.”",
  },
  {
    title: "Comment on the board",
    example: "Leave comments on the shapes, then say “answer my comments on the board”.",
  },
  {
    title: "Change it by hand",
    example: "Move or add what you want. The agent reads the board again before it changes it.",
  },
];

type Client = {
  id: string;
  name: string;
  hint: string;
  snippets: (key: string) => { label: string; text: string }[];
  /** For who already connected it with another key. */
  replace?: { hint: string; label: string; text: string };
};

const CLIENTS: Client[] = [
  {
    id: "claude-code",
    name: "Claude Code",
    hint: "Run this in a terminal. It connects all your projects.",
    snippets: (key) => [
      {
        label: "Command",
        text: `claude mcp add --transport http --scope user drawhaus ${MCP_URL} --header "Authorization: Bearer ${key}"`,
      },
    ],
    replace: {
      hint: "Already connected with another key? Run this first: Claude Code keeps the old one otherwise.",
      label: "Remove command",
      text: "claude mcp remove drawhaus",
    },
  },
  {
    id: "codex",
    name: "Codex",
    hint: "Codex reads the key from a variable each time it runs, so keep the first line in the profile of your shell.",
    snippets: (key) => [
      { label: "Variable", text: `export DRAWHAUS_API_KEY="${key}"` },
      {
        label: "Command",
        text: `codex mcp add drawhaus --url ${MCP_URL} --bearer-token-env-var DRAWHAUS_API_KEY`,
      },
    ],
  },
  {
    id: "other",
    name: "Other agents",
    hint: "Add a remote MCP server (streamable HTTP) with this address and this header.",
    snippets: (key) => [
      { label: "Address", text: MCP_URL },
      { label: "Header", text: `Authorization: Bearer ${key}` },
    ],
  },
];

type Props = {
  /** The key that was just created. It cannot be read again later. */
  apiKey: string | null;
  copied: string | null;
  copyFailed: string | null;
  onCopy: (text: string) => void;
};

export function ConnectAgent({ apiKey, copied, copyFailed, onCopy }: Props) {
  const [clientId, setClientId] = useState(CLIENTS[0].id);
  const client = CLIENTS.find(({ id }) => id === clientId)!;

  return (
    <section aria-labelledby="connect-agent" className={`${ui.card} space-y-6`}>
      <div>
        <h2 id="connect-agent" className={ui.h2}>
          Connect your agent
        </h2>
        <p className={ui.subtitle}>
          Your agent draws, and you edit and comment on the same board. The key is all it needs:
          Drawhaus itself tells the agent how to draw well.
        </p>
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-text-primary">1. Connect it</h3>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Your agent">
          {CLIENTS.map(({ id, name }) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === clientId}
              className={`${ui.btn} !h-9 ${id === clientId ? ui.btnPrimary : ui.btnSecondary}`}
              onClick={() => setClientId(id)}
            >
              {name}
            </button>
          ))}
        </div>
        <p className={ui.muted}>{client.hint}</p>
        {client.snippets(apiKey ?? KEY_PLACEHOLDER).map(({ label, text }) => (
          <Snippet
            key={label}
            label={label}
            text={text}
            copied={copied}
            copyFailed={copyFailed}
            onCopy={onCopy}
          />
        ))}
        <p className={ui.muted}>
          {apiKey
            ? "Your new key is already in it. Copy it now: it won't be shown again."
            : `Replace ${KEY_PLACEHOLDER} with your key. A key is only shown when you create it, so create another one if you lost it.`}
        </p>
        {client.replace && (
          <>
            <p className={ui.muted}>{client.replace.hint}</p>
            <Snippet
              label={client.replace.label}
              text={client.replace.text}
              copied={copied}
              copyFailed={copyFailed}
              onCopy={onCopy}
            />
          </>
        )}
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-text-primary">2. Ask for your first board</h3>
        <p className={ui.muted}>Open your agent in one of your projects and paste this.</p>
        <Snippet
          label="Prompt"
          text={FIRST_PROMPT}
          copied={copied}
          copyFailed={copyFailed}
          onCopy={onCopy}
        />
      </div>

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-text-primary">3. Make it yours</h3>
        <dl className="grid gap-4 sm:grid-cols-2">
          {NEXT_STEPS.map(({ title, example }) => (
            <div key={title}>
              <dt className="text-sm font-medium text-text-primary">{title}</dt>
              <dd className="mt-1 text-sm text-text-secondary">{example}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export function CopyError() {
  return (
    <p role="alert" className="mt-1 text-sm text-error">
      Could not copy. Select the text and copy it manually.
    </p>
  );
}

function Snippet({
  label,
  text,
  copied,
  copyFailed,
  onCopy,
}: { label: string; text: string } & Omit<Props, "apiKey">) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 rounded border border-border bg-surface px-3 py-2 font-mono text-sm break-words text-text-primary">
          {text}
        </code>
        <button
          type="button"
          className={`${ui.btn} ${ui.btnSecondary}`}
          onClick={() => onCopy(text)}
          aria-label={`Copy ${label.toLowerCase()}`}
        >
          {copied === text ? "Copied!" : "Copy"}
        </button>
      </div>
      {copyFailed === text && <CopyError />}
    </div>
  );
}
