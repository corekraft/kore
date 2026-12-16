---
status: proposed
summary: The chart adds a flagd document key beside the flat flags.json, which keeps booleans only. The second key holds flag state, never outcomes.
date: 2026-12-16
last-verified: 2026-12-16
---

# ADR 0286: The flag ConfigMap carries a second key for staged flag state and the app outcomes stay in the git record

Source: [Staged App Flags Plan § Step 1](../../../../infra/plans/25-staged-app-flags.md#step-1-one-flag-on-for-one-named-user-in-local)

Refines: [An app reads its own flag outcomes from the git record](0213-an-app-reads-its-own-flag-outcomes-from-the-git-record.md) and [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md)

## Context

[An app reads its own flag outcomes from the git record](0213-an-app-reads-its-own-flag-outcomes-from-the-git-record.md) says version 1 has no run-time file and the flag ConfigMap keeps only `flags.json`. [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md) says the ConfigMap holds `flags.json`. The staged flag state needs a second document in the pod.

## Decision

The flag ConfigMap gets a second key, named `flags.flagd.json`. The key holds the flagd document of the staged flags. The key `flags.json` stays and keeps flat booleans only. The chart refuses an object in `flags.json`. The chart puts a content hash in the ConfigMap, and the BFF serves it as the flag state version.

The second key holds flag state. It never holds outcomes. An app still reads its own outcomes from the git record, and version 1 has no outcome query service. This ADR changes lines in two ADRs, for flag state only.

- [An app reads its own flag outcomes from the git record](0213-an-app-reads-its-own-flag-outcomes-from-the-git-record.md): "v1 has no run-time file" and "the flag ConfigMap keeps only flags.json".
- [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md): the line that says the ConfigMap holds `flags.json`.

A reader that uses both keys reads them from one resolved snapshot of the mounted directory. It never mixes a key from one snapshot with a key from another.

## Consequences

- Apps that use `flags.json` keep working with no change.
- The workload chart owns the second key and the hash.
- The cockpit reads the same state files and the stage records, not a second source.
