---
status: proposed
summary: Anyone may hold a staged flag. The delivery-loop command and the judge refuse an advance while a hold or hold all stands. The judge reads the state files and the stage record.
date: 2026-12-16
last-verified: 2026-12-16
---

# ADR 0289: A hold stops a staged flag's advance, and the judge accepts an advance only on a confirmed stage record

Source: [Staged App Flags Plan § Step 5](../../../../infra/plans/25-staged-app-flags.md#step-5-hold-resume-retry-and-the-return-audit)

Refines: [A flag turned on outside local is an activation the judge checks with its proof](0242-a-flag-turned-on-outside-local-is-an-activation-the-judge-checks-with-its-proof.md)

## Context

[A flag turned on outside local is an activation the judge checks with its proof](0242-a-flag-turned-on-outside-local-is-an-activation-the-judge-checks-with-its-proof.md) lets the judge read only overlay `features:` flips. A staged flag changes a state file, and the owner's `hold all` must stop it.

## Decision

Anyone may place a hold on a staged flag. A hold is an entry with its author on the rollout ticket of the flag. A hold older than 7 days raises a notify-only alert. Only the flag owner role or the platform agent may release a hold. The command `resume <flag>` never clears `hold all`.

The owner places `hold all` as an untagged comment on the owner-items issue. The owner-items issue is [Lane run: owner items](https://github.com/corekraft/kore/issues/1923). The code `standingHoldOf` reads it, and only the login of the owner counts.

The delivery-loop command refuses to open an advance pull request while a hold or `hold all` stands. It refuses when it cannot read the owner-items issue.

The judge reads the hold on the rollout ticket and calls `standingHoldOf`. It refuses a state-file advance while a hold or `hold all` stands. It refuses when it cannot read the owner-items issue. The refusal does not depend on the flag `loop-owner-stop`. The judge accepts a state advance only with a confirmed stage record for the same digest.

`hold all` has two parts.

- Part A blocks every app-flag stage advance. It has the confirmation of owner-main, a session that speaks for the owner.
- Part B would let a return or a flag-off pass while `hold all` stands. It has no confirmation and stays with the owner.

No agent returns a stage or turns a flag off under `hold all`.

`hold all` does not cover the hold of an app owner. The hold of a flag stays a separate action.

[The Owner Statements](../../../../infra/plans/25-staged-app-flags.md#the-owner-statements) of the plan record who said each part and when.

## Consequences

- The judge precheck accepts a new class of pull request. This widens what the judge merges, so this ADR has its own challenger verdict.
- The rollout ticket of each flag has a field for its hold.
