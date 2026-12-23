---
status: accepted
summary: A pull request that turns a flag on outside local declares the activation pattern, and the judge's precheck passes it only with a confirmed outcome on the head for each flag and environment, accepted by the flag activation gate, and a Decision line for a production overlay; the pattern is off until judge-activation is on in local. The exception is a declared app flag turned on in nonprod that prod leaves off, which needs no activation entry (refinement 2026-12-23).
date: 2026-12-09
last-verified: 2026-12-09
---

# ADR 0242: A flag turned on outside local is an activation the judge checks with its proof

Source: [Let the judge land a flag activation outside local that carries its proof and decision](https://github.com/corekraft/kore/issues/4070). The specification is part two of [The activation decision](https://github.com/corekraft/kore/issues/1404#issuecomment-7538719398), which the advisor decided on [the tracking issue](https://github.com/corekraft/kore/issues/1404).

## Context

The judge's dark-launch pattern covers a change whose flags are on only in the local overlay. A flag turned on outside local matched no pattern, so the judge sent it to the owner. [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md) gives a production activation to the factory, so the judge now lands it itself, with its proof and its decision on the record.

## Decision

- **A pattern for the pull request.** A pull request declares `Safety pattern: activation`. It is a declaration only, not an idea safety pattern. The judge refuses it as an unknown pattern while the `judge-activation` flag is off in the local overlay, and nothing else changes.
- **Only the flip.** The diff may turn a flag from false to true outside local. It changes no other overlay value, turns no flag on in local, and adds no source file. It may change idea records and spec files beside it.
- **The proof is the activation gate's.** For each flag and environment, the head holds a confirmed verification outcome that the flag activation gate accepts. The judge uses that gate and does not copy it, so a refuted or missing outcome refuses, as it does for the flag activation command.
- **The decision for production.** An overlay marked production needs exactly one `Decision:` line linking a comment in this repository, an advisor decision or a challenged brief that covers the flag and environment. The precheck refuses a missing or unreadable link, and the judge reads that the decision covers them.
- **The owner's stop.** The precheck refuses every activation while the owner's hold all stands.
- **Reads both sides.** The judge reads each overlay at the merge base and at the head, and does not rely on the diff lines alone.

## Consequences

- An activation reaches main through the judge, with its outcome and its decision on the record. A writer who declares it before the flag is on gets the unknown-pattern message.
- The flag stays off in local until a recorded outcome shows the gate works for this pattern, as [the activation idea](../../../ideas/0192-judge-activation-works-in-local.md) records.

## Refinement 2026-12-16: the flag service holds the gate of a staged flag

This ADR keeps its words for overlay `features:` flips. A staged app flag changes through a call to the flag service, which no pull request carries. So the judge cannot check it. The service holds the proof gate for it. The new ADR is:

- [A hold stops a staged flag's advance, and hold all lets an agent turn a feature off and back on up to its start stage](0289-a-hold-stops-a-staged-flag-s-advance-and-hold-all-lets-an-agent-turn-a-feature-off-and-back-on-up-to-its-start-stage.md)
  - The judge keeps its present checks and reads no state file of a staged flag. The service refuses an advance without a confirmed stage record, and its `changes` table keeps the proof.

## Refinement 2026-12-23: a declared app flag turned on in nonprod needs no activation entry

The judge's feature-flagged pattern now passes a pull request that turns on an app flag in `nonprod` with no activation entry, when the app declares that flag and prod leaves it off. The change is made by [the pattern check reads the app's own flags.yaml](https://github.com/corekraft/kore/issues/6005), which names the rule and its tests.

- The flag file must be `infra/environments/nonprod/flags/<app>.json`. The judge reads each release file at the merge base of the pull request, not at its head or at the base branch tip. The declared flags come from `apps/<app>/flags.yaml` at the release commit of `nonprod`. The prod value comes from the prod overlay when it names the flag, and otherwise from the prod default in `apps/<app>/flags.yaml` at the release commit of `prod`.
- A turn-on in any other environment, an undeclared flag, and a flag that prod has on each still refuse, and the verdict names the reason. A prod overlay whose features cannot be read (null) refuses. When the release file or `flags.yaml` cannot be read, or neither the prod overlay nor the prod default gives a value, the flag is not counted, so the rule fails closed.
- The exception applies only to a diff of `nonprod` app flag files. A diff that also changes any other file refuses, because that change can reach past the flag. A flag that a second flag file turns on, for an app that does not declare it, is not counted.
- The judge precheck refuses the exception while the owner's hold all stands, as for each activation.
- This exception has no pre-registered criteria and no recorded outcome. [The platform turns an app flag on under a controlled rollout](../../evidence-activation/decisions/0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md) asks for both when the platform turns an app flag on. It stays the rule for prod.
- Why: the app keeps its flags in its own file, and a flag that prod leaves off reaches no production user. The `activation` pattern accepts no app flag file, so a turn-on of such a file in prod has no route through the judge yet.
