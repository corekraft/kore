---
status: proposed
summary: A refuted verdict stays in the record, and a retry is a new entry that only the flag owner role or the platform agent may record.
date: 2026-12-16
last-verified: 2026-12-16
---

# ADR 0287: A refuted staged flag restarts only by a recorded retry from its flag owner role or the platform agent

Source: [Flag Service Plan § Step 8](../../../../infra/plans/25-flag-service.md#step-8-hold-resume-retry-undo-and-restore)

Refines: [The platform turns an app flag on under a controlled rollout](0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md)

## Context

[The platform turns an app flag on under a controlled rollout](0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md) says two things. A refuted result is final. The platform never retries a refuted flag without a new release. A staged flag needs a way to start again after a fix. A command that anyone can run would make the rule empty.

## Decision

A refuted verdict stays in the record. A retry is one call to the flag service. It adds a row to `changes` and never changes the refuted record.

Only the flag owner role or the platform agent may record a retry. The flag owner role must resolve to a lane or a role. A retry never skips the proof of the stage. This ADR replaces the retry line of [The platform turns an app flag on under a controlled rollout](0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md) for staged flags.

## Consequences

- The flag service has the call `POST /apps/{app}/flags/{flag}/retry`. The `flag app retry` command calls it.
- The service refuses a retry from any role but the flag owner role and the platform agent.
- A retry shows in the history as its own change and starts a new run.
