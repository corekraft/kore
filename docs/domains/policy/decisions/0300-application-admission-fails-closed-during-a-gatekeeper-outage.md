---
status: accepted
summary: When Gatekeeper is down, the application admission gate refuses application creates, updates and namespace activations while running pods keep serving, and the gate moves to deny one environment at a time, local, nonprod, then prod.
date: 2026-12-17
last-verified: 2026-12-17
---

# ADR 0300: Application admission fails closed during a Gatekeeper outage

Source: [`infra/plans/2-implementation.md` § Platform Bootstrap Completion Gate](../../../../infra/plans/2-implementation.md#platform-bootstrap-completion-gate)

Refines:

- [Gate application admission on complete, fail-closed bootstrap](0004-fail-closed-application-admission-gate.md)
- [The application admission gate, closed at the end of the foundation](0054-application-admission-gate-closed-at-foundation.md)
- [Services attach to the platform Gateways through ListenerSets and hostname claims](../../name-serving/decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md)

## Context

The application admission gate is one Gatekeeper constraint.

It ships in `dryrun`. The repository sets no `failurePolicy` on the Gatekeeper webhook, so the webhook uses the default, `Ignore`. During a Gatekeeper outage, the gate does not run. The API server admits every application workload and namespace activation.
[The application admission gate, closed at the end of the foundation](0054-application-admission-gate-closed-at-foundation.md)
records this. The cluster policy has teeth only after the audit period, once the webhook fails closed.

The owner chose option B on the decision issue listed under [Related issues](#related-issues).

Option B fails closed for application namespaces only. It keeps platform namespaces outside the webhook, so the cluster can recreate Gatekeeper during an outage. The other options were not chosen. Keeping the webhook at `Ignore` leaves the gate open during an outage. A second webhook for the gate needs its own component and its own owner decision. A Kubernetes-native admission policy replaces the Gatekeeper constraint that an accepted decision chose.

## Decision

Owner-main decided this on 2026-12-17 (issue 6301); the owner approved this charter line the same day.

- The Gatekeeper webhook sets `failurePolicy: Fail` for application namespaces only. A namespace selector sends only application namespaces to the webhook. Platform namespaces never reach the webhook, so the cluster can always create and recreate Gatekeeper.
- During a Gatekeeper outage, Kore refuses application creates, updates and namespace activations. Running pods keep serving. A pod that the cluster evicts or rolls out stays down until Gatekeeper returns.
- The gate moves to deny in this order: local, then kore-nonprod, then kore-prod. Each environment is its own change, made after its own live proof.

## Consequences

- This decision revises the recorded exception in [Services attach to the platform Gateways through ListenerSets and hostname claims](../../name-serving/decisions/0159-services-attach-to-the-platform-gateways-through-listener-sets-and-hostname-claims.md). That exception kept the Gatekeeper webhook at `Ignore`. The webhook now fails closed for application namespaces, and platform namespaces stay outside it.
- The webhook fails for every Gatekeeper constraint in application namespaces, including the `dryrun` constraints. During an outage, those namespaces refuse changes that the constraints would only have reported.
- With more than one Gatekeeper replica, the webhook refuses only when no replica answers. The repository sets no replica count. The live proof for each environment reads the upstream default for the pinned Gatekeeper version first.

Amendment (live webhook check before enforce, and the local outage proof; proposed, and accepted when the judge merges the change that carries it): before any app rule moves to enforce, a live webhook check on local must run. That check must show no evaluation error and no timeout for that rule. A rule that fails the check stays in observe.

The local outage proof of 2026-12-18 ran on an old local cluster, context `k3d-kore-local`, with Gatekeeper v3.23.1. That cluster is not main. The run patched the failurePolicy of each Gatekeeper webhook entry to Fail for the run, then restored the recorded values. Gatekeeper ran at zero replicas, and the webhook refused every create in both test namespaces. The refusal named the webhook and no rule. The namespace with an observe rule and the namespace without one got the same refusal.

In the two dry-run cases that ran after Gatekeeper returned, the cluster admitted each create. The message field of the proof report holds the object output, which shows the admission. The run did not reach the timeout case, so the timeout case stays unproven. The recorded failurePolicy of the webhook `validation.gatekeeper.sh` on that cluster is Ignore. The closed behaviour therefore exists there only after the patch. This proof is local only, and it proves nothing on kore-nonprod.

Proposed, for owner-main to confirm. Admission policy owns the refusal message, because it owns the gate. The message names the gate and the outage, and it names no rule. A docs-only pull request carries the principle change, and a judge who is not its author reviews it. Owner-main reads the principle text before the merge. If a later proof fails, a `git revert` undoes the principle change, the failing proof reopens its ticket, and no app rule moves to enforce.

## Related issues

| Role | Issue |
|---|---|
| Decision: the owner chose option B | [Decision: How does the application admission gate move to deny, and what does it do when Gatekeeper is down on one node and on more than one node?](https://github.com/corekraft/kore/issues/6301) |
| Implementation | [Move the application admission gate to deny and fail closed for application namespaces behind a flag](https://github.com/corekraft/kore/issues/6355) |
| Proof on local | [Prove the admission gate denies and fails closed on local](https://github.com/corekraft/kore/issues/6356) |
| Proof on kore-nonprod | [Prove the admission gate denies and fails closed on kore-nonprod](https://github.com/corekraft/kore/issues/6357) |
| Proof on kore-prod | [Prove the admission gate denies and fails closed on kore-prod](https://github.com/corekraft/kore/issues/6358) |
