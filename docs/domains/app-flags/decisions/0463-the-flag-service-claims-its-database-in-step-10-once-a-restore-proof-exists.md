---
status: accepted
summary: The flag service claims its database in Step 10, with backup on and a restore proof, and makes no database claim in Steps 2 and 3.
date: 2026-12-28
last-verified: 2026-12-28
---

# ADR 0463: The flag service claims its database in Step 10, once a restore proof exists

Source: [`infra/plans/25-flag-service.md` § Step 10](../../../../infra/plans/25-flag-service.md#step-10-the-service-on-kore-nonprod-with-backup-and-a-restore-proof)

## Context

The plan put the database claim of the flag service in Step 2 and Step 3. The record [`infra/services/flag-service.yaml`](../../../../infra/services/flag-service.yaml) holds no database claim. A review found that the plan and the record disagree.

A claim that keeps its data needs a backup. A backup needs a restore proof. No restore proof exists before Step 10.

## Decision

The database claim of the flag service enters the record in Step 10. The claim is `flag-service-db`, with Retain and backup on. Its ticket is [feat(flag-service): the service record claims its database with backup on, with a restore proof](https://github.com/corekraft/kore/issues/9565).

Steps 2 and 3 make no database claim.

A second choice was a claim with a dated backup exception, held in the local environment until Step 10. This choice was not taken.

## Consequences

- Step 7 runs the service in the local cluster, and it needs a database. Before the live run, Step 7 decides how the local service gets its database. This ADR does not make that decision.
- Step 10 adds the claim, with backup on. The backup then has its restore proof.
- Until Step 10, the record holds no database claim, so no backup applies to the service.
