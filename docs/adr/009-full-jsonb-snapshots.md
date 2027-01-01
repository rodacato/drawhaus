# ADR-009: Full JSONB Snapshots over Event-Sourced Diffs

**Status:** accepted · amended 2027-01-01
**Date:** 2026-03-19

## Context

Diagram versioning needed a persistence strategy. Options ranged from storing every change as an event to storing periodic full snapshots.

## Decision

Store **full JSONB snapshots** of elements + app_state. Auto-trigger on open, close (last editor), and interval (5+ minutes). Content hash deduplication prevents redundant snapshots.

Retention: every auto-snapshot of the last 3 days, and the 10 newest of the older ones, so a run of agent edits does not push out what a person left before it. Named snapshots never purged. Max 20 named snapshots per diagram, max 5MB payload.

## Alternatives Considered

- **Event sourcing (diffs)** — rejected: complex replay logic, harder to debug, snapshot reconstruction adds latency. Storage is cheap.
- **Git-like commit history** — rejected: over-engineered for the use case. Full snapshots are simpler and restore is instant.

## Consequences

- Restore is a single row read — no replay or reconstruction needed.
- Storage grows linearly with snapshot count (mitigated by retention policy).
- Pre-restore automatic backup prevents accidental data loss.
- Offline snapshots via IndexedDB with conflict resolution on reconnect (replaced by ADR-038).
- Real-time `snapshot-created` events keep the snapshot panel synced across users.

## Amendment, 2027-01-01

A snapshot that a person saves by hand is never purged either, with or without a name. The history lists it as saved by a person, so it cannot disappear on its own. What an agent replaces has its own trigger, `agent`, and is purged like the automatic ones. Unnamed snapshots saved by hand have no limit per diagram.
