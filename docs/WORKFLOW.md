# Workflow

> How work reaches a pull request, and how decisions are recorded.

## Two lanes

**Planned work** (features, ideas, debt someone decided to pay) starts as a story on the private board ([unpivotal](https://github.com/rodacato/unpivotal)):

1. Write the story with acceptance criteria that include a negative case. It waits in the Icebox or the Backlog.
2. If there are options to weigh, write the plan in the story, not in the repo. For cross-cutting tradeoffs, ask the [expert panel](EXPERTS.md).
3. Start the story and implement it on a branch. Open an issue only when the work has to be public, and add its URL to the story.
4. The PR body says `Closes #N`, or names the story when there is no issue. An ADR born from the work lands in the same PR.
5. Merge when CI is green and the criteria are met, then finish the story. It is delivered once it is deployed.

**Maintenance** found while working (fixes, chores, docs, CI, dependency bumps) may go straight to a PR, with no story and no issue. The PR body is the record: what changed, why, and how it was verified. If it changes behaviour a user would notice, it was planned work: give it a story.

Security findings stay stories, never issues ([SECURITY.md](../SECURITY.md)).

The checks to run and the commit convention are in [CONTRIBUTING.md](../CONTRIBUTING.md#development-workflow), the docs that change with the code in [CLAUDE.md](../CLAUDE.md#documentation-sync), and releases in [RELEASING.md](../RELEASING.md).

## ADRs

Write one when a decision had real tradeoffs, in `docs/adr/NNN-short-title.md`:

```markdown
# ADR-NNN: Title

**Status:** accepted | accepted · amended YYYY-MM-DD | superseded by ADR-NNN | superseded in part by ADR-NNN | deprecated
**Date:** YYYY-MM-DD

## Context

## Decision

## Alternatives Considered

## Consequences
```

ADRs are never deleted. To change a recorded decision:

- **A refinement that leaves it standing:** append a dated `## Amendment, YYYY-MM-DD` section and set the status to `accepted · amended YYYY-MM-DD`.
- **A new or reversed decision:** write a new ADR, and set the status of the old one to `superseded by ADR-NNN` or `superseded in part by ADR-NNN`.
