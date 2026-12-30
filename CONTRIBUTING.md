# Contributing to Drawhaus

Thanks for your interest in contributing to Drawhaus! This guide will help you get started.

## Getting Started

1. **Fork** the repository and clone it locally.
   Using VS Code? **Dev Containers: Reopen in Container** skips steps 2 and 3; see [.devcontainer/README.md](.devcontainer/README.md).
2. **Install dependencies**:
   ```bash
   npm install
   ```
3. **Set up the environment**: Copy `.env.example` to `.env` in the project root and fill in the required values (the defaults work for Docker Compose).
4. **Start the dev servers**:
   ```bash
   npm run dev
   ```
   This starts both the frontend (React/Vite) and backend (Express) concurrently.

## Project Structure

```
drawhaus/
├── apps/
│   ├── frontend/                # React + Vite + Excalidraw
│   └── backend/                 # Express + TypeScript (Clean Architecture)
├── packages/
│   ├── board-image/             # Boards as PNG on the server, without a browser
│   ├── helpers/                 # @drawhaus/helpers — element builders, layout, validator
│   ├── mermaid-to-excalidraw/   # Mermaid parser and converter
│   └── plantuml-to-excalidraw/  # PlantUML parser and converter
├── e2e/                         # Playwright end-to-end tests
├── design/                      # Pencil designs; brand/ holds the brand guide and sources
└── docs/                        # Vision, roadmap, architecture, ADRs, guides
```

## Development Workflow

1. Create a branch from `master`:
   ```bash
   git checkout -b feat/your-feature
   ```
2. Make your changes.
3. Run the checks CI runs:
   ```bash
   npm run lint
   npm run typecheck
   npm run format:check
   ```
4. Run the tests:
   ```bash
   npm test --workspace=backend
   npm test --workspace=frontend
   npm run test:pg --workspace=backend
   ```
   `test:pg` needs PostgreSQL 16, with `pg_dump` and `psql` of that version (`PG_BIN_PATH` when they are not on the `PATH`), and a superuser. The devcontainer has all of it; elsewhere, point `DATABASE_URL` at a disposable database whose name ends in `_test`: the run rebuilds its schema and empties its tables.
5. (Optional) Run the E2E suite. CI runs its `@smoke` part on every PR, and all of it nightly and on `release/*` branches. It starts its own backend and frontend on ports 4000/5173 and needs a disposable `drawhaus_e2e` PostgreSQL database; see [e2e/README.md](e2e/README.md):
   ```bash
   cd e2e && npm test
   ```
6. Commit your changes following [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`).
7. Open a Pull Request against `master`.

See [docs/WORKFLOW.md](docs/WORKFLOW.md) for how planned work reaches a PR and when to write an ADR.

## Code Style

- **TypeScript** is used across the entire codebase.
- Follow existing patterns and conventions in the code.
- Run `npm run lint` before submitting a PR.
- Keep changes focused: one feature or fix per PR.

## Reporting Bugs

Open an issue with:

- A clear title and description.
- Steps to reproduce the problem.
- Expected vs. actual behavior.
- Environment details (OS, browser, Node version).

**Security vulnerabilities:** do not open a public issue — follow [SECURITY.md](SECURITY.md).

## Suggesting Features

Open an issue describing:

- The problem your feature would solve.
- Your proposed solution.
- Any alternatives you've considered.

Planned work is tracked on the maintainer's private board; issues you open are triaged into it.

## Pull Request Guidelines

- Keep PRs small and focused.
- Include a description of **what** changed and **why**.
- Make sure all checks pass (lint, typecheck, format, tests).
- Update documentation if your change affects user-facing behavior.

## License

By contributing to Drawhaus, you agree that your contributions will be licensed under the [MIT License](LICENSE.md).
