---
status: accepted
scope: platform
summary: The cockpit adds a card for each catalog component that runs a workload at the commit kore-nonprod runs, the commit comes from one repository variable, and the commit line stays a service entry until the contract has a field for it.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0449: Undercurrent adds a card for each platform service at the deployed commit, and one repository variable names that commit

Source: [`infra/plans/24-undercurrent-cockpit.md` § Step 12](../../infra/plans/24-undercurrent-cockpit.md#step-12-undercurrent-is-a-platform-service)

Refines: [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md)

## Context

Each registered service has one card. The decision of [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md) sets that rule. The platform services of kore-nonprod are not registered services. They are components of the catalog in `infra/catalog/components.yaml`. A component runs a workload when its readiness names a deployment, a statefulset or a daemonset.

The publisher reads those components at one commit. That commit is the commit that kore-nonprod runs. The publish workflow needs one place to read it from.

## Decision

- The cockpit adds one card for each catalog component that runs a workload at the commit. A component that a plan already covers keeps its one card.
- The commit comes from one repository variable, `COCKPIT_PLATFORM_COMMIT`. The publish workflow reads the variable, and fetches the commit when the value is a full commit. When the variable is unset, the publisher output does not change.
- The line that names the commit and the read time stays an entry of `services`. The snapshot contract has no field for it, and this record does not change the contract. The publish message does not count that line as a service.
- A platform card adds no missing item to the verdict, because it has no plan, no idea and no measured uptime. A stale measured reading of a card still counts, and adds the same stale item as a service. This refines [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md).
- At the size limit of the answer, platform cards give way first, after the lanes, the lane subjects and the sandboxes. Lanes, lane subjects and sandboxes show work that runs now. A platform card repeats what the catalog declares, and the answer says how many cards it left out.

## Consequences

- The commit of the platform services has one source, the repository variable. The publisher and the workflow read the same value.
- The publish message counts the cards of the services. It does not count the commit line.
- The commit line remains an entry of `services` until the snapshot contract has a field for it. A change to the contract replaces that entry.
- The cards do not appear on the page yet. They appear only after the part "the server keeps and serves cards that have no plan block" runs. The repository variable `COCKPIT_PLATFORM_COMMIT` stays unset until that part runs on kore-nonprod.
- The server keeps the list of platform cards as one record, and the newest post wins.
- A feature flag turns that part of the server on. After that flag was off for a while, the page shows the old list until the next post.
