# Workload Defaults at Admission

The Gatekeeper constraint `kore-workload-defaults` audits application workloads
against the runtime defaults of [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md),
so the guarantee holds whatever rendered the workload. Decided on issue
[#1526](https://github.com/corekraft/kore/issues/1526) (comment 7126300541).

It is behind the feature flag `workload-defaults-admission`, which is `false` in
every overlay. With the flag off nothing is installed. The constraint reads its
PodDisruptionBudget and HorizontalPodAutoscaler inventory from the one Gatekeeper
`Config`, which the feature flag `policy-inventory` gates. That flag is `false` in
every overlay too, and `workload-defaults-admission` and `platform-hostname-ownership`
both require it. It ships in **dryrun**:
it reports violations and refuses nothing. Promotion to enforce follows
[A repeatable constraint promotion and rollback procedure](../domains/policy/decisions/0072-constraint-promotion-procedure.md) and
[policy-changes.md](policy-changes.md).

## Where it applies

App namespaces only: the constraint matches namespaces that carry the activation
label `platform.kore.dev/activation-generation` ([The application admission gate, closed at the end of the foundation](../domains/policy/decisions/0054-application-admission-gate-closed-at-foundation.md)), with the platform's
system namespaces listed as a second line of defence. Platform charts are not
application workloads, so an observability or kube-system workload is never
checked.

## What it checks

| Rule              | Refuses                                                                                                                                                                                | Default it protects                                                                                                                                                            | Kinds                                            |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Replicas          | `spec.replicas` present and below 2, except the sign-in BFF (below); or `spec.replicas` absent with no HorizontalPodAutoscaler whose `minReplicas` is 2 or more targeting the workload | two replicas ([runtime defaults](../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md))                               | Deployment, StatefulSet                          |
| Disruption budget | no PodDisruptionBudget whose `selector.matchLabels` match the pod template labels, or a matching one whose `maxUnavailable` is not 1 (`minAvailable` is refused)                       | a budget per workload, `maxUnavailable: 1` ([runtime defaults](../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md)) | Deployment, StatefulSet                          |
| Rolling update    | `strategy.rollingUpdate.maxUnavailable` that is not `0` or `"0%"`; an absent field means 25 percent and is refused                                                                     | `maxUnavailable: 0` ([runtime defaults](../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md))                        | Deployment                                       |
| Memory            | a container whose memory request is absent or differs from its memory limit                                                                                                            | request equals limit ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../domains/host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md))                                                                                                                                                | Deployment, StatefulSet, DaemonSet, Job, CronJob |
| Priority          | any `priorityClassName`, the kore-owned class included                                                                                                                                 | the default class ([One-node capacity is a declared budget that quotas enforce, and memory favours the cluster](../domains/host-node/decisions/0152-one-node-capacity-is-a-declared-budget-that-quotas-enforce-and-memory-favours-the-cluster.md))                                                                                                                                                   | Deployment, StatefulSet, DaemonSet, Job, CronJob |

A budget selects pods only through `selector.matchLabels`; a budget with no
`matchLabels` selects nothing, so it does not satisfy the rule. `matchExpressions`
is not read.

Each message names the default that is broken and the fix. The tests live beside
the policy in `infra/policies/gatekeeper/tests/workloaddefaults.yaml`.

## The sign-in BFF exemption

While `golden-path-signin` is on, the chart writes the label
`platform.kore.dev/single-replica: sign-in-bff` on the BFF Deployment, and only
then. The BFF is the one single-replica app workload while sign-in is on
([runtime defaults](../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md), [sign-in BFF single replica](https://github.com/corekraft/kore/issues/1747) option D).

The replica rule skips a workload only when all three hold: the label has
exactly that value, the name ends in `-bff`, and `spec.replicas` is exactly 1.
The exemption covers the replica rule alone. The rollout, memory and priority
rules still apply to the BFF.

A hand-written manifest can copy the label, because admission cannot see who
rendered it. The exemption is narrow and visible in the manifest, and the
follow-up below may count the labelled workloads.

While `golden-path-bff-shared-session` is on, the chart writes no label and the
signed-in BFF is held to the replica rule like every other workload ([The golden-path BFF keeps its session in the platform PostgreSQL database](../domains/golden-path/decisions/0184-the-golden-path-bff-keeps-its-session-in-the-platform-postgresql-database.md)).
The exemption then matches nothing. It stays for the flag-off render, which
still carries the label.

## Not covered yet

- **Init containers are not checked.** The memory rule covers `containers`, as
  the container-security rule does. The golden-path BFF's truststore init
  container sets no resources, so it would not be caught.
- **Memory is compared as text.** `1Gi` and `1024Mi` are equal quantities but
  differ as text, so the rule refuses the pair. The refusal is conservative; a
  manifest can write the same text on both sides.

## Promotion

Do not promote until these hold:

1. [Gatekeeper: the workload-defaults constraint audits the PodDisruptionBudget and the autoscaled replica count](https://github.com/corekraft/kore/issues/2004)
   has landed. The disruption-budget rule and the autoscaler check are in place.
   At enforce, the constraint refuses each workload that has no budget or
   autoscaler in the inventory. Record an audit of the inventory before promotion.
2. The golden-path chart renders memory requests equal to limits. Today it sets
   none, so the memory rule refuses every golden-path workload on the current
   tree. That is a finding, not a regression: the constraint is in audit mode.
3. A recorded audit shows zero violations for the environment, as [A repeatable constraint promotion and rollback procedure](../domains/policy/decisions/0072-constraint-promotion-procedure.md)
   requires, and the flag's live outcome is recorded before `workload-defaults-admission`
   turns on ([A change activates in stages, each on proof](../principles/platform/change-activates-in-stages.md)).

This change ran no live audit: the cluster was not reachable from the writer's
environment. Its evidence is the gator suite (`mise run test-gatekeeper`) and the
overlay validation (`mise run validate`).
