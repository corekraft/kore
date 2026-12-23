---
status: accepted
summary: An open that returns a held claim stores no request ID, so a late retry after that claim ends opens a new claim, until ticket 8601 stores each completed request.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0371: An open that gets a held claim stores no request ID

Source: [`infra/plans/18-product-lanes.md`](../../../../infra/plans/18-product-lanes.md)

## Context

Every operation is safe to retry ([principle](../../../principles/safety/every-operation-is-safe-to-retry.md)). The claim store, in [the pull request that builds it](https://github.com/corekraft/kore/pull/8716), opens a claim with a request ID. An open that finds a held claim on its leaf returns that claim and stores no row for its request ID. A late retry of that open, after the held claim ends, finds no stored request and opens a new claim.

## Decision

An open that gets a held claim stores no request ID. This is one exception to every operation is safe to retry. It is accepted for two reasons: no caller of the claim store exists yet, and the flag `lanes-claims` is off in every environment.

The exception ends when [store each completed claim request](https://github.com/corekraft/kore/issues/8601) is on `main`. That ticket must be on `main` before `lanes-claims` is on in any environment.

## Consequences

Until that ticket lands, a late retry of an open that got a held claim can open a new claim after the held claim ends. No caller can reach that path while the flag is off. The claim store keeps no table of completed requests until then, and no stored data changes because of this record.
