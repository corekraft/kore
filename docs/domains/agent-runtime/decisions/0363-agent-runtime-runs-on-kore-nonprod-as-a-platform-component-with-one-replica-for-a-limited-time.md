---
status: accepted
summary: "Two temporary exceptions for agent-runtime on kore-nonprod only: a platform component installs its chart, and it runs one replica that stops before its successor starts."
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0363: agent-runtime runs on kore-nonprod as a platform component with one replica, for a limited time

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines: [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md)

## Context

A Service record accepts only the components `frontend` and `bff`, so the golden
path cannot deploy agent-runtime. The Substrate adapter of agent-runtime keeps
its records in memory, so only one instance can hold them. The ticket
[fix(agent-runtime): the Substrate adapter keeps its records through a restart](https://github.com/corekraft/kore/issues/8400)
moves them to one directory. That directory also takes one instance only.

## Decision

owner-main decided both exceptions on 2026-12-23. Each one applies to
agent-runtime on kore-nonprod only.

### A platform component installs the chart

- A platform component behind its own flag installs the chart of agent-runtime.
  The flag is off.
- The component has its own namespace. It never installs into `agent-sandboxes`.
- The image comes by digest. The signature check of each other app image applies
  to its namespace.
- The exception ends when the golden path can deploy a service component. The
  ticket is [feat(app-release): the golden path deploys a service component with its own chart values, off](https://github.com/corekraft/kore/issues/8569).

### The service runs one replica

- The service runs one replica, and an update stops the old pod before the new
  pod starts (`Recreate`). The reason is that only one instance can hold the
  records.
- At an update, the API and each open terminal stop until the new pod is ready.
  The agent sandboxes continue to run.
- Do not update the service while a person is in a sign-in terminal.
- The exception ends when two instances can share the records. In each case it
  ends before the second lane moves to an agent sandbox, and before prod.

The admission policy of the flag `workload-defaults-admission` does not read the
namespace of this component. The policy matches only a namespace with the label
`platform.kore.dev/activation-generation`. Only `kore app install` puts that
label on a namespace. So the policy does not refuse the one replica, and it needs
no exemption. A change that puts the label on this namespace adds an exemption
first.

## Consequences

- [It just works](../../../principles/platform/it-just-works.md) and
  [Workloads run two replicas, roll out one surge pod at a time and keep a disruption budget](../../../decisions/0154-workloads-run-two-replicas-roll-out-one-surge-pod-at-a-time-and-keep-a-disruption-budget.md)
  name the replica exception.
- An update of agent-runtime on kore-nonprod is a short outage of its API.
- A later record supersedes this one when both exceptions end.
