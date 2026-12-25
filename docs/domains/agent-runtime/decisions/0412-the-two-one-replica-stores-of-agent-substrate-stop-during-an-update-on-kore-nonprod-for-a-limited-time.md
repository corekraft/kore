---
status: accepted
summary: Until 2027-01-29, an update of the PostgreSQL database or the golden store of Agent Substrate on kore-nonprod stops that store, an exception to It just works.
date: 2026-12-25
last-verified: 2026-12-25
---

# ADR 0412: The two one-replica stores of Agent Substrate stop during an update on kore-nonprod, for a limited time

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines: [It just works](../../../principles/platform/it-just-works.md)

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
owner-main chose the record first.

## Decision

An update that replaces the pod of either store stops that store. This is an
exception to [It just works](../../../principles/platform/it-just-works.md). It
applies to the two stores of Agent Substrate on kore-nonprod only:

- the database `postgres` in `ate-system`;
- the golden store `ate-golden-store` in `ate-system`.

The exception holds until 2027-01-29. It ends earlier when each store runs two
replicas on kore-nonprod.

### What a person sees during the stop

This part reads the code of agent-runtime and the chart. This record measures
nothing on a cluster.

- An action that calls the Substrate API returns HTTP 502 with the code
  `ACTION_FAILED`. The message begins "Substrate did not" and names the action.
  It ends with the last line of the error of `kubectl-ate`. That line may name
  the store. The message tells the caller to send the call again when the cause
  can pass, and not to send it again when it cannot.
- A start that cannot reach the router returns HTTP 502 with the message
  "No connection to atenet-router", or "atenet-router did not answer".
- Not measured: how long a store stops during an update.
- Not traced: whether commands and terminals of a running agent sandbox keep
  working during the stop.
- Not traced: which step of a start reads the golden store.

### How it comes back

Kubernetes keeps the claim of each StatefulSet when it replaces the pod, so the
data stays. The new pod is ready when its readiness probe passes. For the
database, the probe is `pg_isready`. For the golden store, the bucket must exist
and port 8333 must answer. Until then, the API and the store stay down. This record
adds no check that waits for the readiness.

### The way out

A second replica of each store. The charts give each store one pod and one
claim, so a change of the charts comes first. The record ends when each store
runs two replicas on kore-nonprod.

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
