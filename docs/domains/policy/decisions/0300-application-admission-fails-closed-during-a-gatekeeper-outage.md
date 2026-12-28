---
status: accepted
summary: When Gatekeeper is down, the application admission gate refuses application creates, updates and namespace activations while running pods keep serving, and the gate moves to deny one environment at a time, local, nonprod, then prod.
date: 2026-12-17
last-verified: 2026-12-28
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

## Related issues

Refined by [A rule in observe refuses nothing, and a gate's outage refusal of a whole namespace belongs to the gate](0312-a-rule-in-observe-refuses-nothing-and-a-gate-s-outage-refusal-of-a-whole-namespace-belongs-to-the-gate.md).

| Role | Issue |
|---|---|
| Decision: the owner chose option B | [Decision: How does the application admission gate move to deny, and what does it do when Gatekeeper is down on one node and on more than one node?](https://github.com/corekraft/kore/issues/6301) |
| Implementation | [Move the application admission gate to deny and fail closed for application namespaces behind a flag](https://github.com/corekraft/kore/issues/6355) |
| Proof on local | [Prove the admission gate denies and fails closed on local](https://github.com/corekraft/kore/issues/6356) |
| Proof on kore-nonprod | [Prove the admission gate denies and fails closed on kore-nonprod](https://github.com/corekraft/kore/issues/6357) |
| Proof on kore-prod | [Prove the admission gate denies and fails closed on kore-prod](https://github.com/corekraft/kore/issues/6358) |

## Refinement, 2026-12-27: the platform exemption holds while database-backups is off

Platform namespaces stay outside the webhook only while `database-backups` is off. The admission gate counts `kore-backup` and `kore-backup-freshness` as platform namespaces. Before `application-admission-deny` and `database-backups` are both on in one environment, the webhook exemption list in `infra/environments/common/values/gatekeeper-admission-deny.yaml` must also name `kore-backup` and `kore-backup-freshness`. The repository validation refuses an environment that turns both on while that list lacks either name. This refinement changes no webhook setting and no gate setting.

## Refinement, 2026-12-28: a catalog namespace stays inside the webhook

kore-signin-test stays inside the webhook, because the guard KoreSigninUserGuard refuses there. An outage also stops its creates and updates.
