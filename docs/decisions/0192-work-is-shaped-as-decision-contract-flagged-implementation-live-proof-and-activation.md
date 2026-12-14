---
status: accepted
scope: platform
summary: Every capability is planned as a fixed chain of shaped tickets with explicit blocked-by edges, including edges for shared files, so most tickets merge on unit proof and the ready queue sorts by what each item unblocks.
date: 2026-11-28
last-verified: 2026-11-28
---

# ADR 0192: Work is shaped as decision, contract, flagged implementation, live proof and activation

Source: [`infra/plans/18-product-lanes.md` § Step 3](../../infra/plans/18-product-lanes.md#step-3-dependency-shaped-work)

## Context

Tickets are filed without a fixed shape, so a decision, an interface and its
implementation often sit in one ticket, live gates appear mid-chain, and the
ready queue is ordered only by priority. Two unblocked tickets sharing a file
is avoided by convention, not by the graph. On 2026-11-28 only 12 to 18 of
140 items were ready.

## Decision

- **Every capability is planned as a chain:** decision, then contract (the
  schema, interface or ADR, render-only and byte-identical in the cluster),
  then one or more implementations behind a flag, which run in parallel once
  the contract merges, then a live proof, then activation.
- **One live proof per flag and environment,** not one per ticket, consistent
  with [Local proof clears a flag for every non-local environment](../domains/evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md).
- **Every dependency edge is needed-to-build or needed-to-prove.** A build
  that needs only a contract proceeds against a stub behind a flag; only its
  proof waits. An edge's kind follows from the shape of the ticket it blocks:
  an edge into a live-proof or activation ticket is needed-to-prove, any
  other edge is needed-to-build. A dependency that only a proof needs hangs on
  the chain's live-proof ticket, never on an implementation, so no extra
  label records the kind.
- **A request between products carries a contract test** at the boundary,
  written by the requester and passing in the provider before it closes. The
  requester owns the test file, in the integration tier under
  `contracts/<requester>/` (or a render-only, byte-identical test for a chart
  or manifest surface); the provider runs it locally as evidence and never
  edits it. It is not a CI gate.
- **Every ticket carries a shape label** and a `## Files` section.
- **Shared files are edges.** Two tickets that touch the same file get a
  GitHub blocked-by link labelled `edge:hot-file`.
- **The ready queue sorts** by priority, then by how many items each unblocks
  transitively, then by age. Priority is the class (expedite, standard), then
  the computed score from the owner's ranking
  ([Lanes are products built from capabilities](0190-lanes-are-products-built-from-capabilities.md)), computed
  on read; until a ranking exists it is bd's priority.
- **A feature's whole graph is built and checked before it is filed:** no
  cycles, no decision without a brief, no owner action with dependents, no
  ticket without a shape, no activation without a live-proof blocker.

## Consequences

- Most tickets merge on unit proof, and live runs concentrate at the end of
  each chain.
- A trial on the backup domain should cut chain depth from about 5 to 3 and
  raise parallel items from 2 to 5 to about 10.
- GitHub stays the source of truth: bd mirrors the edges, and the sort is a
  harness wrapper rather than a rewrite of bd priorities.
