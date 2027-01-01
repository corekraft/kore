---
status: accepted
summary: The guard rule process-kill starts in enforce with no audit stage, because a stop by process search twice stopped the sessions of other lanes.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0364: The process-kill guard rule starts in enforce

Source: [`infra/plans/12-self-improving-loop.md` § Step 4](../../../../infra/plans/12-self-improving-loop.md#step-4-guardrail-activation-gate)

Refines: [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md) and [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md)

Refined by: [The process-kill target rule starts in audit](0489-the-process-kill-target-rule-starts-in-audit.md). The new refusals of the process-kill guard start in audit rule process-kill-target, while the refusals of this record stay in enforce.

## Context

On 2026-12-07 one `pkill` stopped the sessions of the [Capability Tiers Plan](../../../../infra/plans/19-capability-tiers.md). On 2026-12-23 one loop that gave the result of a process search to `kill` stopped 63 processes, and 40 of them were writers. The ticket [Guard refuses pkill and killall, which stopped two lanes on kore-agents](https://github.com/corekraft/kore/issues/3795) records both faults.

[Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md) says that a changed guardrail starts in audit. In audit, a rule gives a warning and the command still runs. So the same fault can occur again in the audit window.

## Decision

The guard rule `process-kill` starts in enforce. This is an exception to three rules:

- [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md), which starts a changed guardrail in audit.
- Rule 5 of [The delivery loop improves itself inside an owner charter](../../../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md), which moves a guardrail to enforce after an audit window.
- The observe stage of [A change activates in stages, each on proof](../../../principles/platform/change-activates-in-stages.md).

The order of owner-main for enforce is on record in [a comment of owner-relay on the pull request that adds the rule](https://github.com/corekraft/kore/pull/8587#issuecomment-7986572819).

The start in enforce needs the approval of owner-main for the exact head of the pull request that adds the rule. The approval must be on record on that pull request. Without it, the rule does not merge in enforce. The order for the refusal is a comment on [Guard refuses pkill and killall, which stopped two lanes on kore-agents](https://github.com/corekraft/kore/issues/3795#issuecomment-7985297994). That comment also sends each head to owner-main before the merge.

A replay of the commands of the last 7 days on the agent host replaces the audit window. The writer sorts each refusal and corrects each wrong one before the merge. The pull request records the counts.

This exception covers the rule `process-kill` only.

The pull request declares `no-behaviour-change`, as [The judge precheck treats developer tooling as no behaviour change](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md) decides for a guard rule that starts to enforce.

## Consequences

- A wrong refusal stops one command and no session. The message names the safe command.
- A move of the rule back to audit stays with the owner, as for each guardrail in enforce.
