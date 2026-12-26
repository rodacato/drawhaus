# Drawhaus — Vision

> The project's compass. Every "should we build this?" gets filtered through this page.

## In one line

**Your whiteboard, on your server, where you and your agents think together.**

Drawhaus is an open-source, self-hosted whiteboard built on Excalidraw's editor. It adds what I
like to have around the editor, without a paid plan for the basics, and treats LLM agents as
people at the same board.

## Mission

Make a diagram the place where a person and an agent agree on something before it becomes code.

## Why it exists

- **Agents explain in text faster than I can read it.** An architecture or a fix is easier to
  judge as ten boxes than as forty lines of terminal output.
- **The conversation has to go both ways.** I also want to sketch an idea, let an agent read it,
  argue about it on the board, and have it build the result.
- **The basics should not need a subscription.** Accounts, workspaces, sharing, history and
  comments are part of the open-source version, on my own server and with my own data.
- **A good diagram outlives the chat.** It should end up in the repository it explains, for the
  next person who reads it and for learning.

Excalidraw is the best drawing tool I know, and its editor stays theirs. If Excalidraw+ covers
your needs, use it.

## The loop

```
        a person sketches            an agent draws
                  └────────┐  ┌────────┘
                           ▼  ▼
                       one diagram
                            │
             discuss it: comment, move, redraw
                            │
                            ▼
               code, and a diagram in the repo
```

Each step has to work for a person with a mouse and for an agent with an API key. Neither is a
second-class user.

**Where it stands today:** people have the whole editor, sharing, comments and history. Agents
draw, read, change and discuss a diagram over MCP since 0.15.0, and can take it to a repository as a
picture. Turning the diagram into code is still up to the agent.

## Principles

1. **One diagram, whoever drew it.** What an agent draws is made of the same editable elements a
   person would draw. Never a flat image.
2. **Agents say what, Drawhaus decides where.** An agent sends meaning (nodes, edges, Mermaid),
   and the server handles layout. No model should compute coordinates.
3. **Simple beats complete.** A diagram that explains one idea is worth more than one that shows
   everything.
4. **Good without agents.** Drawhaus has to be a good whiteboard for someone who never connects
   an LLM.
5. **Self-hosting is the product.** Everything works with `docker compose up`. Integrations are
   optional, and nothing is held back for a paid tier.
6. **Excalidraw is the editor.** We build around it and follow its releases. We do not fork it.

## Who it is for

- **First, me.** I use it to understand what agents are building, and to show them what I want.
- **Developers who self-host** and work with coding agents.
- **Small teams** that want a shared whiteboard without paying per seat.

It is not for enterprises that need SSO or an SLA, for pixel-perfect UI design, or for people who
don't want to run Docker.

## What success looks like

- I open a diagram to understand a change before I read its diff.
- A sketch of mine becomes working code without me explaining it again in text.
- My repositories carry diagrams that are still true.
- Someone else self-hosts it and gets the same loop working from the docs alone.

Success is not a company, a hosted service, or competing with Excalidraw+.

## The litmus test

Before adding a feature, ask:

1. Does it make the loop shorter or clearer?
2. Does it work for a person and for an agent, or is there a reason it is only for one?
3. Does it work with `docker compose up`?
4. Would I use it this week?

A "no" to the last one sends it to the Icebox.

## What comes next

1. **Stop losing content.** What goes in through the API or an import comes out complete.
2. **Agents draw well.** Mermaid or nodes and edges in, a clear diagram out, over HTTP MCP.
3. **Agents read and discuss.** They understand what a person drew and answer comments on it.
4. **Diagrams reach the repository.**

Each step has to be in real use before the next one starts. The stories are on the maintainer's
board; what we decided not to build, and why, is in the [roadmap](ROADMAP.md#not-doing).
