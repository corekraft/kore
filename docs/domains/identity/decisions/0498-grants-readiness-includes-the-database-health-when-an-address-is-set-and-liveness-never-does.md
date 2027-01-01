---
status: accepted
summary: Grants readiness includes the database health when the environment sets a database address, liveness never includes it, and no address changes nothing.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0498: Grants readiness includes the database health when an address is set and liveness never does

Source: [Grants readiness answers 200 without its database, before the first install on 2027-01-05](https://github.com/corekraft/kore/issues/9908)

## Context

The Grants chart has a readiness probe on `/actuator/health/readiness` and a liveness probe on `/actuator/health/liveness`. Without health groups, Spring Boot does not include the database health in either probe. Readiness then answers 200 when Grants cannot reach its database.

No environment installs Grants today. The flag `grants-service` is off in every environment. Owner-main decided the health groups on 2027-01-01, before the first install on 2027-01-05.

## Decision

1. The readiness group includes `readinessState` and `db` when an environment sets a database address.
2. The liveness group includes `livenessState` and never includes `db`.
3. When an environment sets no database address, nothing changes.
4. Spring Boot gives a `db` health contributor only when a DataSource exists, so Grants adds no custom health indicator.

## Reasons

- A pod that cannot reach its database must not receive traffic as ready.
- A restart does not restore the database, so liveness stays up when the database is down.
- With no database address, Spring Boot has no `db` contributor, so the readiness group adds no database check.
- No environment installs Grants and the flag `grants-service` is off in every environment, so the change is dark.

## Consequences

- When an environment sets a database address and Grants cannot reach the database, `/actuator/health/readiness` answers 503 with status `DOWN`.
- In the same state, `/actuator/health/liveness` answers 200 with status `UP`.
- Without a database address, Grants keeps the behavior of main.
- The chart template stays as it is and both probes ask the same paths.
- A change to the health groups needs a new record that replaces this one.
