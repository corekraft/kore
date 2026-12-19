---
status: accepted
summary: A rule in observe refuses nothing because of what it finds, a gate may refuse a whole namespace in an outage, and the local outage proof is recorded here with its three answers.
date: 2026-12-19
last-verified: 2026-12-19
---

# ADR 0312: A rule in observe refuses nothing, and a gate's outage refusal of a whole namespace belongs to the gate

Source: [`infra/plans/2-implementation.md` § Platform Bootstrap Completion Gate](../../../../infra/plans/2-implementation.md#platform-bootstrap-completion-gate)

Refines: [Application admission fails closed during a Gatekeeper outage](0300-application-admission-fails-closed-during-a-gatekeeper-outage.md)

## Context

The principle [A change activates in stages, each on proof](../../../principles/platform/change-activates-in-stages.md) says a rule in observe reports and refuses nothing. The outage decision refuses every create and update in an application namespace during a Gatekeeper outage, dry-run constraints included. That refusal comes from the namespace's webhook setting, not from an observe rule. The brief for this decision found a conflict in the words, not in the behaviour.

Owner-main decided that route one holds after the local proof. Route one is a text-only change to the two principles. The other route would change the fail-closed decision for namespaces that hold observe rules.

On 2026-12-18 a local proof ran on an old local cluster, context `k3d-kore-local`, with Gatekeeper v3.23.1. That cluster is not main. The run patched the failurePolicy of each Gatekeeper webhook entry to Fail for the run, then restored the recorded values. Gatekeeper ran at zero replicas, and the webhook refused every create in both test namespaces. The refusal named the webhook and no rule, and the namespace with an observe rule got the same refusal as the namespace without one.

In the two dry-run cases that ran after Gatekeeper returned, the cluster admitted each create, as the message field of the proof report shows. The run did not reach the timeout case, so the timeout case stays unproven. The recorded failurePolicy of the webhook `validation.gatekeeper.sh` on that cluster is Ignore, so the closed behaviour exists there only after the patch. The proof is local only, and it proves nothing on kore-nonprod.

## Decision

A rule in observe refuses nothing because of what it finds. A gate may refuse for the whole namespace, and that refusal belongs to the gate. The refusal message is to name the gate and the outage, and to name no rule. The local proof observed only that the refusal named the webhook, so the wording of the message is not yet proven.

Before any app rule moves to enforce in an environment, a live webhook check must run in that environment. That check must show no evaluation error and no timeout for that rule. A rule that fails the check stays in observe.

The principle text changes in [A change activates in stages, each on proof](../../../principles/platform/change-activates-in-stages.md) and in [Fail closed](../../../principles/platform/fail-closed.md) go to owner-main before the merge. Owner-main confirms the three answers when it reads the principle text before the merge. The three answers are:

1. Admission policy owns the refusal message, because it owns the gate.
2. The change is a docs-only pull request, and a judge who is not its author reviews it.
3. If a later proof fails, a `git revert` undoes the principle change. The failing proof reopens its ticket, and no app rule moves to enforce.

## Consequences

- [Application admission fails closed during a Gatekeeper outage](0300-application-admission-fails-closed-during-a-gatekeeper-outage.md) keeps its status and its Decision text. It gains only a pointer to this ADR.
- Both principle lines change as this ADR decides, and owner-main reads them before the merge.
- No app rule moves to enforce until its live webhook check on local passes.
- The closed webhook behaviour is proven only on the old local cluster, after the patch. kore-nonprod and kore-prod each need their own proof.
