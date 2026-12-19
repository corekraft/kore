---
status: accepted
summary: The flagger takes its name, its pool, its SQL library and its packages by domain, and its rules move from the database to Kotlin.
date: 2026-12-18
last-verified: 2026-12-18
---

# ADR 0304: The flag service is named flagger, and its rules live in Kotlin

Source: [`infra/plans/25-flag-service.md` § Step 0](../../../../infra/plans/25-flag-service.md#step-0-decide-and-prove-the-stack)

Refines: [Feature flagging is a service with an API and database tables](0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md)

Refined 2026-12-18 ([Add the gate for the append-only triggers](https://github.com/corekraft/kore/issues/6664)): The triggers of V2 and V3 stay until the flagger connects as `app_dml`. Today the flagger runs as the owner role, and the owner role can drop a trigger. The migration that drops them waits for the proofs under [The append-only tables](#the-append-only-tables).

## Context

The flag service sits in `apps/flag-service`. Its name, its connection pool, its SQL library, its code layout and its rules need one recorded decision before any code moves.

Owner-main decided five points for the flag service. This ADR records each point and how it happens. This ADR does not ask whether to do them.

## Decision

### Why

Owner-main decided these five points:

- The canonical name of the product is `flagger`. The folder becomes `apps/flagger`. The package becomes `dev.kore.flagger`.
- HikariCP is the connection pool. `spring-boot-starter-jdbc` already brings it. This ADR makes it explicit.
- JDBI runs the raw SQL. It replaces `JdbcClient`.
- The code has one package for each domain. Today all 21 main files sit in one flat package.
- Rules, checks and decisions live in Kotlin. The database stores facts only.

Owner-relay relayed the reason for the last point:

A feature flag can hot swap an app to a correct version. The flag picks which version of a rule runs. A trigger, a function or a CHECK runs in the database for every writer and has no flag. So a flag can stage a rule in Kotlin. You can observe it and roll it back like any other change. A rule in SQL gives you none of this.

```
Platform authorisation (waypoint JWT check plus OPA) is opt-in per app and comes later under https://github.com/corekraft/kore/issues/6579. Until flagger opts in and that is proven in nonprod, flagger keeps its own role checks and fails closed.
```

- [Authorise end users at the mesh waypoint with a JWT check and OPA](https://github.com/corekraft/kore/issues/6579)

### How

**HikariCP.** The service already runs HikariCP through `spring-boot-starter-jdbc`. This ADR makes the pool explicit.

The pool settings go in `application.yaml`. The version comes from the Spring Boot BOM. No new library enters. Step 3 chooses the values.

**JDBI.** JDBI is a new pinned dependency. Step 4 uses the skill `pin-upgrade`. It pins an exact version, with a checksum or through the BOM. This ADR names no version.

**Packages by domain.** This ADR proposes these packages under `dev.kore.flagger`. Step 2 moves each file once and changes no code.

| Package | Files today |
| --- | --- |
| `evaluation` | Buckets, Evaluator, FlagReader, OfrepController, Percentage, Subjects |
| `rollout` | SampleRatio, StageRecords, VerdictRules |
| `holds` | Holds |
| `changes` | ChangeLog |
| `flags` | FlagService, FlagStore, FlagView |
| `api` | ApiError, Application, Callers, FlagsController, KeycloakTokenConfig |
| `persistence` | Clocks, migration/Migrate |

Tests move with the class they test. The shared test helpers `TestClock` and `TestDatabase` go in one package, `dev.kore.flagger.support`.

The packages have cycles today: `flags` and `rollout`, `flags` and `holds`, and `api` with every other package (Caller, Role and ApiException). Kotlin allows them inside one module. Step 2 keeps the cycles and changes no code. The later fixes are:

- Pass the facts into `StageRecord.refuseAgainst` as a small value type.
- Move `holdPeriods` to the `holds` package.
- Keep Caller, Role and ApiException in a base package that depends on no other package.

`FlagService.kt` has 810 lines and calls every package. A later ticket splits it by use case.

**Rules in Kotlin.** The database stores facts with tables, primary keys, foreign keys, unique constraints, NOT NULL and plain types. Atomic writes and concurrency guards stay in the database. They are storage mechanics, not rules. They are transactions, `ON CONFLICT` on a unique key, row locks (`FOR UPDATE`, `FOR SHARE`) and `pg_advisory_xact_lock`.

To move one rule, follow this order. Use one pull request for each area.

1. Write the check in Kotlin, with a test that proves the same refusal.
2. Only then write a new migration, V16 or higher, that drops the trigger, the function or the CHECK.
3. Never edit V1 to V15.

### In which order

There are five steps. Each step is one pull request. A later step starts only after the step before it has merged.

1. This ADR, the glossary and the charter, then the prose rename of the other docs. Docs only.
2. Move the code by domain. Rename the folder `apps/flag-service` to `apps/flagger` and the package to `dev.kore.flagger`. This is a pure move. Pattern no-behaviour-change. Every test stays as it is, except its imports. One pull request, while no other writer is open on the service.
3. Explicit HikariCP settings in `application.yaml`.
4. JDBI replaces `JdbcClient`, one area per pull request. Tests stay as they are. The rule move (step 4b) follows.
5. Rename the chart, the image and the platform flag `flag-service` to `flagger`. This touches `infra/environments`. It is a prod-path change. A full run and a real render go to owner-main before the merge.

The tickets of the flag service that wait resume after step 2, with titles that say flagger. They are [restore refusals under hold](https://github.com/corekraft/kore/issues/6197), [digest and percentage refusals](https://github.com/corekraft/kore/issues/6577) and the undo calls.

**What changes in which step.**

| Name | Step |
| --- | --- |
| The product name in the charter, the glossary and the other docs | 1 |
| The folder `apps/flag-service`, the Kotlin package `dev.kore.flags`, and the names that carry the folder (the mise task `test-flag-service`, the CI path filter, the charter file glob) | 2 (the ticket of step 2 lists each one) |
| The chart names, the image name, the workload and job names (`flag-service-migrate`), the platform flag key `flag-service`, `infra/environments/*` and `infra/catalog/flags.yaml` | 5 |
| The migrations V1 to V15 and the Flyway history | Never renamed |
| The path `/api/v1` of the API | Unchanged |

Step 4b is the rule move. It follows step 4. It moves the rules in the two inventories below to Kotlin, one area for each pull request. Under How, the section on rules gives the order of one move.

## Consequences

The rules that the two inventories below list move to Kotlin. The concurrency guards stay in the database. They are the unique indexes `hold_all_periods_one_open` (V7) and `audiences_one_row_per_group_member` (V8), and the key `UNIQUE (app, idempotency_key)` (V1).

### The schema rules in V1 to V15

| Where | What it enforces |
| --- | --- |
| `flags_stage_range` (V1, V11, V13) | The stage is 0 to 4. |
| `flags_source_known` (V1) | The source is `file` or `service`. |
| `flags_kind_known` (V1) | The kind is `staged` or `boolean`. |
| `flags_max_percentage_range` (V9) | The maximum percentage is 1 to 100. |
| `flags_percentage_within_maximum` (V9) | A percentage is null or 1 up to the maximum. |
| `audiences_kind_known` (V1, V8) | The audience kind is `user` or `group`. |
| `audiences_group_name_for_group` (V8) | A group row has a group name. A user row has none. |
| `audiences_subject_ref_size` (V1) | The subject hash has 32 bytes. |
| `changes_kind_known` (V1, V4, V5) | The change kind is one of 11 values. |
| `stage_records_stage_known` (V3) | The stage of a record is 0 or more. |
| `stage_records_verdict_known` (V3) | The verdict is `confirmed`, `refuted` or `inconclusive`. |
| `stage_records_counts_in_range` (V3) | The bad users never exceed the users, in both groups. |
| `stage_records_source_known` (V10) | The source is `live-run`, `owner-waiver` or `platform-window`. |
| `holds_scope_known` (V6) | The scope is `all`. |
| `hold_ceilings_not_negative` (V6) | The ceiling is 0 or more. |
| `hold_all_periods_end_not_before_start` (V7) | A period never ends before it starts. |
| Triggers and function `refuse_change_log_edit` (V2) | The table `changes` accepts inserts only. Moves to a permission (see [The append-only tables](#the-append-only-tables)). |
| Triggers and function `refuse_append_only_edit` (V3) | The table `stage_records` accepts inserts only. Moves to a permission (see [The append-only tables](#the-append-only-tables)). |

### The SQL strings in Kotlin

These strings sit under `apps/flag-service/src/main/kotlin/dev/kore/flags/`.

| Where | What it decides |
| --- | --- |
| `StageRecords.kt` `StageRecordStore.latest` | A stage record counts only if its change comes after the last real stage move. The newest record for the digest wins. |
| `Holds.kt` `HoldAll.writeCeilings` | The ceiling is the stage of the last change at or before `since`. A flag with a newer change gets a null digest and a null percentage. |
| `ChangeLog.kt` `RELEASED` and `HOLD_ROWS` | A hold is released if a release change names its id. The newest unreleased hold stands. |
| `ChangeLog.kt` `retryNaming` | A record can be retried once. |
| `ChangeLog.kt` `hasHistoryOf` | A flag has history when any change other than `declare` exists. |
| `FlagStore.kt` `liveAudienceCount` and `liveGroupCount` | A member is live only when `ends_at` is after now. |
| `FlagStore.kt` `holdPeriods` | A hold all period counts for the stage clock only when it started before now and it is open or ends after the clock start. |
| `FlagReader.kt` `snapshot` (group) | The latest `ends_at` of a subject counts. |
| `Holds.kt` `endOpenPeriod` | A period end is never before its start. |
| `FlagStore.kt` `UPDATE flags SET stage = :stage, revision = revision + 1` | The revision rises by 1. |
| `ChangeLog.kt` `append` (`SELECT row_hash ... ORDER BY id DESC LIMIT 1`) | The previous hash is the hash of the newest row. Borderline. |

### The append-only tables

Owner-main decided to replace the append-only triggers of V2 and V3 with a database permission.

The runtime role of flagger gets INSERT and SELECT only on the tables `changes` and `stage_records`. It gets no UPDATE and no DELETE.

A grant is a permission fact. So it fits the rule that the database stores facts.

The order has these steps.

First, a test proves that the database refuses UPDATE and DELETE from the runtime role on both tables.

Then a new migration, V16 or higher, drops the triggers and the functions `refuse_change_log_edit` and `refuse_append_only_edit`. Migrations keep running as the owner role. V1 to V15 stay unedited.

The triggers of V2 and V3 stay until the platform flag `database-role-split` is on where the flagger runs. They also stay until the flagger connects as `app_dml`. The migration that drops them waits for the activation of that flag after its live proof. It also waits for the test that proves the database refuses UPDATE and DELETE for a role with INSERT and SELECT only.

The flagger migration grants the rights to `app_dml` in a DO block, which raises a notice naming each skipped grant if `app_dml` does not exist.
