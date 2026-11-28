---
status: proposed
summary: Refines ADR 0120: product scope and architecture become reserved, and reach the owner only as a one-page brief that a domain researcher wrote and a challenger tested, sorted in one inbox by what each unblocks.
date: 2026-11-28
last-verified: 2026-11-28
---

# ADR 0191: Product scope and architecture reach the owner as researched, challenged briefs

Source: [`infra/plans/18-product-lanes.md` § Step 2](../../infra/plans/18-product-lanes.md#step-2-decision-pipeline)

Refines: [ADR 0120](0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md)

## Context

ADR 0120 sends recommended decisions to an advisor and reserved ones to the
owner. Product scope and architecture are on neither list explicitly, so
they surface mid-ticket, and owner decisions wait: resolved waits had a p90
of 86 hours on 2026-11-28, and the 8 still open were about 5 days old. The
owner's goal is to judge only product and architecture decisions, and only
after agents have researched them.

## Decision

- **Product scope and architecture are reserved.** Architecture means a new
  dependency or external service, superseding an accepted ADR, or a change of
  who owns a resource; a refinement of an ADR is not architecture.
- **A decision is its own item,** `shape:decision`, and the build tickets it
  affects are blocked by it, so builders never stall mid-ticket.
- **It reaches the owner only as a brief:** question, options, evidence
  links, recommendation, reversibility, what it unblocks and the default if
  agreed. The domain's researcher writes it; a challenger, including one
  from outside the domain, tests it, and its strongest counter-argument is
  part of the brief.
- **One inbox,** the pinned owner-items issue, sorted by how many items each
  decision unblocks. An untagged reply is the owner's answer; a batch can be
  answered with one `approve all`.
- **No consent by silence.** A default is never applied without a reply.
- **Owner actions found at planning time** (purchases, credentials) are filed
  as decisions before the work that needs them.

## Consequences

- Adding the two categories is a change to the reserved list, which ADR 0120
  reserves, so the owner activates it.
- Every other routing choice stays with the advisor.
- The owner's decision wait is measured before and after (plan 18 Step 1),
  so the effect is an outcome, not an impression.
