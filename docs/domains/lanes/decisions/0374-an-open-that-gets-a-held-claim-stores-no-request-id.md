---
status: accepted
summary: An open that returns a held claim, or is refused on a held leaf, stores no request ID, so a late retry after that claim ends opens a new claim, until the change of the ticket [feat(lanes): store each completed claim request, so a late repeat gets the stored result](https://github.com/corekraft/kore/issues/8601) is on main.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0374: An open that gets a held claim stores no request ID

Source: [Product Lanes Plan](../../../../infra/plans/18-product-lanes.md)

## Context

Every operation is safe to retry ([principle](../../../principles/safety/every-operation-is-safe-to-retry.md)). The claim store, in [feat(lanes): the claim store, with one open claim for each leaf, behind the lanes-claims flag](https://github.com/corekraft/kore/pull/8716), opens a claim with a request ID. An open that finds a held claim on its leaf either returns that claim, when the sandbox and role are the same, or is refused as `leaf-already-claimed`. Both outcomes store no row for the request ID. A late retry of that open, after the held claim ends, finds no stored request and opens a new claim.

## Decision

An open that gets a held claim stores no request ID. It covers both outcomes: the open that returns the held claim, and the open refused as `leaf-already-claimed`. This is one exception to every operation is safe to retry. It is accepted for two reasons: no caller of the claim store exists yet, and the flag `lanes-claims` is off in every environment.

The exception ends when the change of the ticket [feat(lanes): store each completed claim request, so a late repeat gets the stored result](https://github.com/corekraft/kore/issues/8601) is on `main`. That ticket must be on `main` before `lanes-claims` is on in any environment.

## Consequences

Until that ticket lands, a late retry of an open that got a held claim can open a new claim after the held claim ends. No caller can reach that path while the flag is off. The claim store keeps no table of completed requests until then, and no stored data changes because of this record.
