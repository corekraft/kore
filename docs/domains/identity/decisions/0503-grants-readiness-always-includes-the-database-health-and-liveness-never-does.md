---
status: accepted
summary: Grants readiness always includes the database health, liveness never includes it, and Grants still does not start without a database address.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0503: Grants readiness always includes the database health and liveness never does

Source: [Grants readiness answers 200 without its database, before the first install on 2027-01-05](https://github.com/corekraft/kore/issues/9908)

## Context

The Grants chart has a readiness probe on `/actuator/health/readiness` and a liveness probe on `/actuator/health/liveness`. Before this change, Spring Boot used its default readiness group, which held only the readiness state. Readiness then answered 200 when Grants could not reach its database.

Grants does not start without a database address. `DataSourceUrlCheck` refuses to start Grants when `spring.datasource.url` is blank. Every running Grants app therefore has a DataSource.

No environment installs Grants today. The flag `grants-service` is off in every environment, so no running pod changes behavior when this change merges. Owner-main decided the health groups on 2027-01-01, before the first install on 2027-01-05.

## Decision

1. The application enables the health probes.
2. The readiness group always includes `readinessState` and `db`. Spring Boot gives a `db` health contributor when a DataSource exists, and every running Grants app has a DataSource.
3. The liveness group includes `livenessState` and never includes `db`.
4. Grants adds no custom health indicator. The chart template and `DataSourceUrlCheck` stay as they are.
5. A deployment with no database address still does not start. This change does not alter that refusal.

## Reasons

- A pod that cannot reach its database must not receive traffic as ready.
- A restart does not restore the database, so liveness stays up when the database is down.
- Every running Grants app has a DataSource, because `DataSourceUrlCheck` refuses to start Grants without a database address.
- No environment installs Grants and the flag `grants-service` is off in every environment, so no running pod changes behavior at merge.
- The chart probes ask the same paths before and after this change.

## Consequences

- When an environment sets a database address and Grants cannot reach the database, `/actuator/health/readiness` answers 503 with status `DOWN`.
- In the same state, `/actuator/health/liveness` answers 200 with status `UP`.
- Grants still refuses to start without a database address.
- The chart template stays as it is and both probes ask the same paths.
- A change to the health groups needs a new record that replaces this one.
