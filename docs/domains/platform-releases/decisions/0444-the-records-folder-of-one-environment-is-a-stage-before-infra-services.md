---
status: accepted
summary: The records folder of one environment is a stage before infra/services. Only local and nonprod set it, and prod never reads it, so kore and the delivery chart refuse it for prod.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0444: The records folder of one environment is a stage before infra/services

## Status

Accepted on 2026-12-28.

## Context

A Service record lives in `infra/services`, which every environment reads. A record that is new, or still under test, has no stage that only one environment reads before it reaches the others. An environment can now hold its own records in `infra/environments/<env>/records`.

## Decision

1. The records folder of an environment is a stage before `infra/services`. Its records are read after the shared folder. A name that both folders hold is refused, and the error names both files.
2. Only local and nonprod set the delivery chart value that reads the records folder, and only while the platform flag `environment-records-stage` is on. The flag is off in both environments, so no environment turns the value on yet.
3. prod never reads a records folder, so its render has no difference from the render before this decision. Kore refuses the value for prod, and the delivery chart refuses it for prod too.
4. A lookup with no environment reads only `infra/services`. So no caller without an environment reaches a records folder, and a prod path cannot read one.

## Consequences

- A Service record that moves from a records folder to `infra/services` keeps its name. The move is a stage, not a second copy.
- The records Application and the ApplicationSet read the records folder of local and nonprod.
- prod gets its Service records from `infra/services` only.
