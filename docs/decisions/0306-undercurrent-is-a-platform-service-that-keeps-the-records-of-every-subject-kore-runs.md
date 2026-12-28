---
status: accepted
scope: platform
summary: Undercurrent is a platform service: each owner pushes the registration of its subjects, agent state comes from OpenTelemetry, state changes are kept as records, and anyone signed in reads the same API.
date: 2026-12-18
last-verified: 2026-12-18
---

# ADR 0306: Undercurrent is a platform service that keeps the records of every subject Kore runs

Source: [`infra/plans/24-undercurrent-cockpit.md` § How The Plan Changed On 2026-12-18](../../infra/plans/24-undercurrent-cockpit.md#how-the-plan-changed-on-2026-12-18)

Refines: [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md)

## Context

The cockpit decision made Undercurrent an app that shows each registered service as a card of progress, activation and uptime. The registered service was its only unit. On 2026-12-18 the owner widened the mandate. Undercurrent is how the owner makes sense of the whole factory: the services, the agents that do the work, the databases, the backups and the drills, and later the durable executions and the evals. Each thing that Kore runs must appear without a separate step. The owner must see at a glance what works, what does not work and how far the work is, and must see the spend. Undercurrent must not go down, because "a safe place to run your ideas" is the promise of Kore.

The alternatives were these. Undercurrent stays a tenant app. Undercurrent scans the clusters, git and the hosts. Undercurrent runs outside Kore. Undercurrent stores raw telemetry. Each was refused for the reason in the decision.

## Decision

- **Undercurrent is a platform service**, like the identity service and the flagger. It lives at `apps/undercurrent` and in the platform catalog. The prod instance is the single view of the factory. A person and an agent read the same API, and every read needs sign-in.
- **The unit is a subject** of a closed list of subject kinds: service, agent, lane, feature, idea, plan, step, database, backup and drill. A new kind needs a change to the list.
- **The owner of a subject pushes its registration.** Undercurrent never scans. A service registers when its repository registers with Kore: from `infra/services/` now, from the Kore API later, behind one reader. Argo CD pushes the deploy state. A subject that misses its promised report shows grey, never green.
- **Each agent registers at spawn** with its role, lane, product and work item. Its state comes from OpenTelemetry: working, waiting, blocked, silent, done or failed.
- **Undercurrent keeps state changes, not raw telemetry.** A state change is an append-only record and links to its telemetry window. Metrics, traces and logs stay in the telemetry stack.
- **Undercurrent observes and links. It does not act**, for now. Filing a ticket from a fault on the screen stays.
- **It must not go down.** It runs with more than one replica, a backed-up database with a tested restore, and Argo CD self-heal. A prober outside the cluster sends the alert email when Undercurrent is unreachable. Undercurrent is a subject of itself.
- **Spend shows after the fact**, as spent today and the projection to midnight, with a detail by service, capability and agent. The line that raises Needs you is the owner's money decision.

## Consequences

- The registered service of the cockpit decision becomes the subject of kind service. The snapshot, the publisher, the records and the subject key stay.
- Undercurrent becomes its own domain. Each owner of a subject kind is a publisher to it.
- Undercurrent depends on the platform it watches. The outside prober is the only signal when the whole cluster is down.
- The tenant record `infra/services/undercurrent.yaml` and the repository `corekraft/undercurrent` retire after the move.
- Raw telemetry has the retention of the telemetry stack, so the detail behind an old state change can expire while the state change stays.
- A spend line stays unset until the owner names it.

## Refinement, 2026-12-27: the Service record delivers Undercurrent, not a catalog entry

The first bullet of the Decision says that Undercurrent lives in the platform catalog. This is not correct. Undercurrent has no catalog entry. Its Service record delivers it to local, nonprod and prod. The step [Undercurrent Is A Platform Service](../../infra/plans/24-undercurrent-cockpit.md#step-12-undercurrent-is-a-platform-service) of the Undercurrent cockpit plan says the same. This record refines it too.

The facts on 2026-12-27:

- The Service record [`infra/services/undercurrent.yaml`](../../infra/services/undercurrent.yaml) names the environments `local`, `nonprod` and `prod`.
- The feature `undercurrent-delivery` is on in those three environments and off in `vps`. Its [delivery module](../../tools/kore/src/platform/golden-path-delivery-undercurrent.ts) stops with an error when the environment is not in the record's list.
- The records Application syncs the record in each of the three environments. When the feature is on, the ApplicationSet creates the Undercurrent workload from the record.
- No file in the [catalog](../../infra/catalog/) names Undercurrent as a service.

The reason: the Service record already gives local, nonprod and prod what Undercurrent needs. A catalog entry adds no delivery. We closed the request for one, [a catalog entry so that `platform up` installs Undercurrent](https://github.com/corekraft/kore/issues/6777).

kore-local runs template images for Undercurrent today. An image lock gives kore-local the Undercurrent images. That work is in [kore-local runs the Undercurrent images of one commit and shows the screen after a sign-in](https://github.com/corekraft/kore/issues/9442). The lock does not accept the signer of those images today. That change is in [the image lock on kore-local accepts the platform app image signer](https://github.com/corekraft/kore/issues/9443).

The Consequences say that the record `infra/services/undercurrent.yaml` retires after the move. This does not hold for the record. It delivers Undercurrent, so it stays. Do not remove it. The part of that line about the repository `corekraft/undercurrent` stays.

The rest of the Decision stands: the subject kinds, the registration, the telemetry rule, the observe-only rule and the sign-in rule for reads.
