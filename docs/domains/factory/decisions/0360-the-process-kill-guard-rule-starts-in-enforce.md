---
status: accepted
summary: The guard rule process-kill starts in enforce with no audit stage, because a stop by process search twice stopped the sessions of other lanes.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0360: The process-kill guard rule starts in enforce

Source: [`infra/plans/12-self-improving-loop.md` § Step 4](../../../../infra/plans/12-self-improving-loop.md#step-4-guardrail-activation-gate)

Refines: [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md)

## Context

On 2026-12-07 one `pkill` stopped the sessions of the [Capability Tiers Plan](../../../../infra/plans/19-capability-tiers.md). On 2026-12-23 one loop that gave the result of a process search to `kill` stopped 63 processes, and 40 of them were writers. [The ticket](https://github.com/corekraft/kore/issues/3795) records both faults.

[Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md) says that a changed guardrail starts in audit. In audit, a rule gives a warning and the command still runs. So the same fault can occur again in the audit window.

## Decision

The guard rule `process-kill` starts in enforce.

- owner-main ordered this on 2026-12-23, and owner-relay gave the order to the writer. [The comment with the order for the guard](https://github.com/corekraft/kore/issues/3795#issuecomment-7985297994) says that the exact head of each pull request goes to owner-main before the merge.
- The approval of owner-main for that head is the approval for enforce. Without it, the rule does not merge in enforce.
- A replay of the commands of the last 7 days on the agent host replaces the audit window. The writer sorts each refusal and corrects each wrong one before the merge. The pull request records the counts.

This exception covers the rule `process-kill` only.

## Consequences

- A wrong refusal stops one command and no session. The message names the safe command.
- A move of the rule back to audit stays with the owner, as for each guardrail in enforce.
