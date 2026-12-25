---
status: accepted
summary: Until 2027-01-29, an update of the PostgreSQL database or the golden store of Agent Substrate on kore-nonprod stops that store, an exception to It just works.
date: 2026-12-25
last-verified: 2026-12-25
---

# ADR 0412: The two one-replica stores of Agent Substrate stop during an update on kore-nonprod, for a limited time

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines: [It just works](../../../principles/platform/it-just-works.md), [Every change keeps the platform and each app available](../../../decisions/0387-every-change-keeps-the-platform-and-each-app-available.md). The second does not list these two stores among its departures. This record adds them as a new, time-limited departure from that decision, because no person or agent uses them now.

## Context

The flag `agent-substrate` runs two stores on kore-nonprod. Each one is a
StatefulSet with one replica, in the namespace `ate-system`:

- The database is the StatefulSet `postgres`. The API server of Agent Substrate,
  `ate-api-server`, connects to it.
- The golden store is the StatefulSet `ate-golden-store`. It serves the bucket
  `ate-golden`, which holds the golden snapshots. The object-store plugin of each
  node reaches the store through its endpoint.

The charts set no update strategy for either StatefulSet. With one replica, no
second pod keeps a store up. Kubernetes replaces the pod, so the store stops.

The ticket asks for this record, or for a second replica. The ticket is
[An update stops the one-replica PostgreSQL and golden store of Agent Substrate, and no record holds that stop](https://github.com/corekraft/kore/issues/9122).
owner-main chose the record first. The ticket gives the reason: no person or
agent uses these parts now, so the stop has no effect today.

## Decision

An update that replaces the pod of either store stops that store. This is an
exception to [It just works](../../../principles/platform/it-just-works.md). It
applies to the two stores of Agent Substrate on kore-nonprod only:

- the database `postgres` in `ate-system`;
- the golden store `ate-golden-store` in `ate-system`.

The exception holds until 2027-01-29. It ends earlier when a recorded update on
kore-nonprod shows that the Substrate API and the golden store still answer
during the restart.

### What a person sees during the stop

This part reads the code of agent-runtime and the chart. This record measures
nothing on a cluster.

- An action that calls the Substrate API returns HTTP 502 with the code
  `ACTION_FAILED`. The message is generic: "The sandbox cluster did not do the
  call. Send the call again. If it fails again, ask the owner of agent-runtime;
  the service log names the cause." Some causes get "the same call gets the same
  answer" instead.
- A command that may have run gets this message: "The sandbox cluster did not
  confirm the command, and it may have run. Look at its effect before you send it
  again; the service log names the cause."
- A start that cannot reach the router gets the same generic message. The router's
  own text, such as "No connection to atenet-router", goes to the service log only.
- Not measured: how long a store stops during an update.
- Not traced: whether commands and terminals of a running agent sandbox keep
  working during the stop.
- Not traced: which step of a start reads the golden store.

### How it comes back

Kubernetes keeps the claim of each StatefulSet when it replaces the pod.
The data stays.

The new pod is ready when its readiness probe passes.
For the database, the readiness probe checks that port 5432 accepts a connection.
Its liveness probe is `pg_isready`. For the golden store, the bucket must exist
and port 8333 must answer. Until then, the API and the store stay down.
This record adds no check that waits for the readiness.

### The way out

A second replica of each store. The charts give each store one pod and one
claim, so a change of the charts comes first. A second replica alone does not
end the record. It ends when a recorded update on kore-nonprod shows that the
Substrate API and the golden store still answer during the restart.

The flag `agent-runtime.sandbox-api` goes on in kore-nonprod only after this
record is on main.

## Consequences

- Each update of the database or the golden store on kore-nonprod stops that
  store until its new pod is ready.
- [It just works](../../../principles/platform/it-just-works.md) names this
  exception beside the others.
- The stop of the service is another exception. The record
  [agent-runtime runs on kore-nonprod as a platform component with one replica, for a limited time](0363-agent-runtime-runs-on-kore-nonprod-as-a-platform-component-with-one-replica-for-a-limited-time.md)
  holds it.
