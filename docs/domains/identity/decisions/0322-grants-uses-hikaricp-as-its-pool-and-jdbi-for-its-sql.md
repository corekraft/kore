---
status: accepted
summary: Grants uses HikariCP as its explicit pool and JDBI for its SQL, the same stack as the flag service.
date: 2026-12-19
last-verified: 2026-12-19
---

# ADR 0322: Grants uses HikariCP as its pool and JDBI for its SQL

Source: [`infra/plans/26-access-and-grants.md` § Step 3](../../../../infra/plans/26-access-and-grants.md#step-3-the-grants-service)

## Context

Grants keeps its grant store in `JdbcGrantStore`. The store is hand-written JDBC, and it takes a bare `DataSource`. Grants has no explicit connection pool.

The flag service runs the same Kotlin stack. It uses HikariCP as its pool and JDBI for its SQL. Owner feedback asks that Grants use the same data stack, so that the Kotlin services share one stack.

The [flag service decision](../../app-flags/decisions/0304-the-flag-service-is-named-flagger-and-its-rules-live-in-kotlin.md) sets the stack for the flag service only. This decision applies the same stack to Grants.

## Decision

- Grants uses HikariCP as its explicit pool, through `spring-boot-starter-jdbc` 4.1.2. The pool settings go in `application.yaml`.
- Grants uses JDBI to run its SQL. Grants pins the version through the BOM `org.jdbi:jdbi3-bom:3.55.0`, the same pin as the flag service.
- In the Kotlin services, JDBI runs the SQL, and HikariCP is the explicit pool.
- A long-lived Postgres `LISTEN` gets its own connection outside the pool. The [EventListener of Undercurrent](../../../../apps/undercurrent/bff/src/main/kotlin/dev/kore/bff/events/EventListener.kt) is the example.

## Consequences

- The store keeps the `GrantStore` interface. Callers see no change.
- The Testcontainers store tests stay as the proof. They run the store against a real Postgres.
- This decision changes no code. The code moves to this stack in later changes, each with its own pull request.
