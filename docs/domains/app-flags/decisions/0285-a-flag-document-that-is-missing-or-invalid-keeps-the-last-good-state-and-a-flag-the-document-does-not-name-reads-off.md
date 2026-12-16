---
status: proposed
summary: The app rejects a missing, unreadable, syntax-broken or schema-invalid flag document as a whole, keeps the last good state, and reads every flag off before its first good load.
date: 2026-12-16
last-verified: 2026-12-16
---

# ADR 0285: A flag document that is missing or invalid keeps the last good state, and a flag the document does not name reads off

Source: [Staged App Flags Plan § Step 1](../../../../infra/plans/25-staged-app-flags.md#step-1-one-flag-on-for-one-named-user-in-local)

Refines: [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md)

## Context

[An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md) has one sentence on a bad flag:

> A flag that is unknown, malformed or whose state file is missing reads as off.

The proof of concept shows three more facts. A file that is syntax-broken after a good load keeps the last good state. A deleted file also keeps the last good state, with no age limit. A schema-invalid file turns every flag off in the file provider, and it makes flagd-core throw an error when a flag resolves. A rule that reads off for any bad file would turn off a live feature for a typing mistake.

## Decision

The app checks the whole document before it uses it. The app rejects a document that is missing, unreadable, syntax-broken or schema-invalid. The app keeps the last good state it loaded. Before its first good load every flag reads off, never an error. A flag that the document does not name reads off.

This ADR replaces one sentence of [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md). That sentence says a flag with an unknown or malformed state reads as off.

The check has three parts. They are the pinned flagd JSON schema, the Kore profile, and a trial resolve of every flag.

The Kore profile has four rules.

- Flag keys have dots.
- The variants are on and off.
- The default variant exists.
- Targeting uses the default fractional form with no explicit bucket expression.

A chart never deletes the file to turn a flag off. Off is a state change.

## Consequences

- Version 1 allows a replica that restarts before its first good load to answer off while other replicas answer on.
- Version 1 has no heartbeat and no maximum age. A deleted file keeps the feature on for the named user with no age limit.
- The BFF template owns the validator. A flagd release that validates a whole document would shrink the validator.
- The tests cover a syntax-broken, a schema-invalid, a mixed and an empty document and a missing file, each after a good load. A mixed document has one valid flag and one invalid flag.
