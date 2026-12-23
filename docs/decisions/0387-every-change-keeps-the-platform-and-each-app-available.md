---
status: accepted
scope: platform
summary: Every platform, app, operator, API and config change keeps each workload serving, through replicas, rollout and disruption budgets, a no-replace sync rule and a live fail check.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0387: Every change keeps the platform and each app available

Source: [`docs/principles/platform/it-just-works.md` § It just works](../principles/platform/it-just-works.md#it-just-works)

Refines: [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md)

## Context

The principle [It just works](../principles/platform/it-just-works.md) says that the platform, its operators, its APIs and each app stay available through every change. A platform update, an app deployment and a config change are changes of this kind. The one exception is the scheduled reboot window for a kernel update.

[Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md) sets the defaults for each app workload. It also sets them for the shared gateway proxy. It does not cover operators, APIs or the Helm releases that `kore platform up` installs. It does not stop an Argo CD sync from recreating a running pod.

No live check covers the whole platform. [Live drill: zero failed requests and no replica dip during a rollout](https://github.com/corekraft/kore/issues/1543) rolls the Deployments of one golden-path service and the shared gateway proxy. It does not cover operators, APIs, an Argo CD sync or `kore platform up`.

## Decision

This record decides the following. It grants no new exception to the principle.

This record settles, in one record, the scope, the components, the sync rule and the fail check. The alternative that leaves operators, APIs and platform changes undecided is not taken, because it leaves them without a rule.

- **Scope.** Every change that the principle names keeps each workload serving. The scope covers apps, operators and APIs, whether Argo CD or a kore-owned Helm release through `kore platform up` delivers the change. The only exception is the scheduled reboot window for a kernel update.
- **Replicas, rollout strategy and disruption budget.** Each operator and API has a replica count, a rollout strategy and a disruption budget. A component may instead have a recorded reason why its absence during a change stops nothing from serving. A component whose absence does stop serving, and that is to stay single-replica, goes to its own brief. As [The owner keeps only money](0222-the-owner-keeps-only-money.md) records, the owner decides only money questions, and the advisor decides the rest.
- **App workloads.** The record this one refines requires at least two replicas, a rollout strategy and a budget for each app workload. The chart renders them only behind `golden-path-safety-defaults`. That flag is off in the local, vps and managed-example overlays and not set in nonprod or prod, so those workloads render without them today.
- **Existing departures.** The policy controller and the registry run one replica each. They fail closed, so while one is down, the platform denies new admissions and image pulls. The record this one refines accepts that risk.
- **Other departures.** The sign-in BFF runs one replica while golden-path-signin is on. The backup watcher and Backstage also run one replica, and the backup watcher uses the Recreate strategy. This list is not complete; the survey finds the rest.
- **No new departure.** This record adds no departure and gives no operator an accepted risk.
- **No sync that replaces a running pod.** A sync of a workload Application never deletes and recreates a running pod. A check must refuse the `Replace=true` and `Force=true` sync options on workload Applications and on their resources. This check does not exist yet.
- **The fail check.** A live run fails when a request fails during a change with no retries, or when ready replicas fall below the minimum during a change. The existing drill is [`golden-path-rollout.live.spec.ts`](../../tools/kore/src/platform/golden-path-rollout.live.spec.ts). Its limit: it rolls the Deployments of one golden-path service and the shared gateway proxy only. Operators, APIs, an Argo CD sync and `kore platform up` each need their own coverage, and each needs a probe of what it serves.
- **Where the proof runs.** kore-vps has expired. The live proof runs on kore-nonprod and reaches kore-prod through Argo CD. The restart case is [Live drill: restart k3s in place under the probe](https://github.com/corekraft/kore/issues/1544).

## Consequences

- This record changes no code, no chart and no flag. The platform keeps its current behavior until the work below lands.
- Five follow-up items remain. No ticket for them exists yet:
  - A survey of each operator and API: its replicas, strategy and budget, and what stops serving while it is away.
  - A contract for the fields and checks of the replica and sync rules.
  - An implementation behind a flag that is off.
  - A live proof on kore-nonprod that extends the drill to a platform change and an Argo CD sync.
  - The safety defaults of each app workload in nonprod and prod, behind `golden-path-safety-defaults`.
- The fail check does not cover operators, APIs, an Argo CD sync or `kore platform up` until its own coverage lands.
