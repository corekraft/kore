---
status: accepted
scope: platform
summary: The factory runs one lane per product: a domain product is a domain found by grouping capabilities, and a cross-domain product owns only the integration of the domains it needs.
date: 2026-11-28
last-verified: 2026-12-09
---

# ADR 0190: Lanes are products built from capabilities

Source: [`infra/plans/18-product-lanes.md` § The Model](../../infra/plans/18-product-lanes.md#the-model)

## Context

The lane run of 2026-11-28 groups tickets by topic. The lanes are uneven
(backup had 21 open items, dns had 1), work that needs several areas is filed
as one ticket in one lane, and dependencies between lanes are invisible until
a lane stalls. Grouping by folder would not help: classifying all 114 open
items by capability showed `delivery/` holding two domains and image trust
split between `config/` and `delivery/`.

## Decision

- **A capability** is one thing the platform offers, in user terms. A product
  is its capability list, and the product is done when every capability on
  it is live.
- **A domain is found by grouping capabilities** that share vocabulary,
  invariants and data and change together, never by the repository's
  folders. Code paths are mapped to domains afterwards.
- **A domain product is its domain, one lane each.** It owns that domain's
  code and has its own backlog, researcher, challenger, judge and worker
  pool.
- **A cross-domain product is its own lane.** It owns only the integration:
  the end-to-end contract, the glue, the end-to-end live proof and the
  activation. It never changes a domain's code; it files a capability request
  into the domain product's backlog and is blocked by it.
- **The owner ranks products and capabilities; priority is computed** from
  that ranking, what each item unblocks and its size, never set by a lane.
  Products compete for writers, reviews and merge slots by that priority.
- **Limits sit on the slow stages,** not on the number of agents: approved
  but unlanded pull requests and unproven dark flags. Open pull requests per
  product have no limit (see the amendment below). Landing goes through a merge queue: the harness's, serialized
  through the coordinator's `judge merge`, not GitHub's, whose merge groups
  re-run paid CI and would need a ruleset change.
- **Parallelism comes from the plan.** The dependency graph sets how much can
  run at once, and compute is provisioned to fit.

## Consequences

- Every resource keeps one owner: a domain's code is changed only by its
  domain product.
- Dependencies between products are blocked-by edges, so the critical path
  across products can be computed.
- Most live proofs belong to cross-domain products, which is where live-run
  capacity goes.
- About 20 products replace 10 lanes. A product holds a standing lead only
  while it has ready work; its other roles are spawned on demand and load the
  domain's documents ([Each domain keeps its own charter, capabilities, glossary and ADRs](0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md)).
- A domain judge and the existing principles review both pass a change, so a
  domain's shared assumptions are checked from outside it.

## Amendment, 2026-12-09: no limit on open pull requests per product

The owner removed the limit of 2 open pull requests per product. With that
limit, one product lead and an open-to-merge median near 1 hour landed about
2 pull requests per hour. Over 2026-12-08 and 2026-12-09 the factory merged
about 3.3 pull requests per hour, and `harness flow constraint` named slot
wait as the largest wait (440 open spans), while the agent host load was
about 0.6 and 286 ready tickets waited. The limit held work back on an idle
host, so a product lead now starts a writer for each ready ticket. The other
two limits and the load guard in the product lead's definition stay.
