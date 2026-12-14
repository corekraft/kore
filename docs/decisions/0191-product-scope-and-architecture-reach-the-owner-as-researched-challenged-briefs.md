---
status: accepted
scope: platform
summary: Refines "Recommended decisions go to an advisor, reserved decisions to the owner": two-way doors, checked by a test their author does not run, merge or take their default on silence and gather outcomes; one-way doors, including product scope and architecture, reach the owner only as a brief a domain researcher wrote and a challenger on another model tested.
date: 2026-11-28
last-verified: 2026-12-04
---

# ADR 0191: Product scope and architecture reach the owner as researched, challenged briefs

Source: [`infra/plans/18-product-lanes.md` § Step 2](../../infra/plans/18-product-lanes.md#step-2-decision-pipeline)

Refines: [Recommended decisions go to an advisor, reserved decisions to the owner](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md)

## Context

[Recommended decisions go to an advisor, reserved decisions to the owner](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md) sends recommended decisions to an advisor and reserved ones to the
owner. Product scope and architecture are on neither list explicitly, so
they surface mid-ticket, and owner decisions wait: resolved waits had a p90
of 86 hours on 2026-11-28, and the 8 still open were about 5 days old. The
owner's goal is to judge only product and architecture decisions, and only
after agents have researched them.

## Decision

- **Two-way doors do not wait for the owner.** A change or decision is a
  two-way door only if it is behind a flag that is off or changes no
  behaviour, `git revert` undoes it completely, it has no external effect
  (nothing bought, published, emailed or issued as a credential), and it
  destroys nothing and supersedes no accepted ADR. A check or the challenger
  decides, never the author. A two-way-door change merges once its evidence
  passes ([Every pull request carries evidence tied to its head commit](0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md));
  a two-way-door decision takes its recommended default on silence by its
  stated date. The owner reads a digest of both.
- **A one-way door is first researched into a two-way door.** The researcher
  looks for a flag, a split of the irreversible core from a reversible part, a
  staged step (a dry run, a shadow, a sandbox), a reversible alternative, or
  the smallest reversible first step. If one works, the work takes the
  two-way path; only what stays irreversible reaches the owner, and the brief
  says what was tried.
- **Product scope and architecture are reserved,** as one-way doors. Architecture means a new
  dependency or external service, superseding an accepted ADR, or a change of
  who owns a resource; a refinement of an ADR is not architecture.
- **A decision is its own item,** `shape:decision`, and the build tickets it
  affects are blocked by it, so builders never stall mid-ticket.
- **It reaches the owner only as a brief:** question, options, evidence
  links, recommendation, reversibility, what it unblocks and the default if
  agreed. The domain's researcher writes it; a challenger, including one
  from outside the product, on a different model from the researcher
  tests it, and its strongest counter-argument is part of the brief.
- **One inbox,** the pinned owner-items issue, sorted by how many items each
  decision unblocks. An untagged reply is the owner's answer; a batch can be
  answered with one `approve all`.
- **A one-way door never defaults.** Without the owner's reply it waits.
- **Owner actions found at planning time** (purchases, credentials) are filed
  as decisions before the work that needs them.

### Refined with the owner (2026-11-28)

- **Three routes.** A question in no reserved category goes to the advisor
  and is decided at once, as [Recommended decisions go to an advisor, reserved decisions to the owner](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md) says, with no brief and no date. A
  product-scope or architecture question (or an ADR refinement that leaves
  the accepted ADR standing) that research makes a two-way door gets a brief,
  a default and a date. Everything else reserved (destruction, credentials,
  spend and accounts, external services, flag activation, guardrail mode,
  dispatch, superseding an ADR, the advisor's own files) is a one-way door
  by definition. An external sign-up stays a one-way door even behind an off
  flag; research splits off the in-repository part, which may be two-way.
- **Both layers decide, not either.** A two-way door needs a deterministic
  check (the brief's four tests ticked, and the reserved matcher matching no
  category but product scope or architecture) and a challenger verdict of
  two-way, posted by a challenger session on a different model. An unticked
  test, a missing verdict or a verdict from the author's session makes it a
  one-way door. The advisor and the challenger may escalate, never
  downgrade.
- **The owner's reply.** `approve`, `option <X>`, `reject` (closes without
  unblocking; its dependents go back to triage) and `hold` (a one-way wait)
  are keywords; any other untagged text is still an answer, read back by the
  researcher and, on a one-way door, acted on only after the owner approves
  that reading. `approve all` on the inbox applies to the decisions listed
  when it was written.
- **A default only closes the decision.** It is re-checked against main
  before it acts, never turns a flag on, merges or runs anything live, and an
  owner reopen after it counts as a revert.

This is stricter than "a check or the challenger" above: requiring both
fails closed, at the cost of a challenger run per two-way decision.

### Challenger term aligned with the shipped flag (2026-11-30)

- **The outside challenger is outside the product,** not outside the domain.
  `decision post verdict --outside-product` records it, and [Decision Pipeline, in the Product Lanes Plan](../../infra/plans/18-product-lanes.md#step-2-decision-pipeline)
  states it. A domain product is its domain, so for a domain brief the two
  match. A cross-domain product owns a result across several domains
  ([Lanes are products built from capabilities](0190-lanes-are-products-built-from-capabilities.md)), so "outside
  the domain" has no single meaning there; the product is the unit that
  decides.

## Consequences

- Adding the two categories is a change to the reserved list, which [Recommended decisions go to an advisor, reserved decisions to the owner](../domains/factory/decisions/0120-recommended-decisions-go-to-an-advisor-reserved-decisions-to-the-owner.md)
  reserves, so the owner activates it.
- Every other routing choice stays with the advisor.
- The owner chose default on silence for two-way doors on 2026-11-28,
  reversing an earlier draft of this ADR, so that agents' time, not the
  owner's attention, is what delivery spends.
- The owner's decision wait is measured before and after ([Flow Baseline, in the Product Lanes Plan](../../infra/plans/18-product-lanes.md#step-1-flow-baseline)),
  so the effect is an outcome, not an impression.

## Refinement, 2026-12-04

[The delivery loop improves itself inside an owner charter](0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md)
replaces three parts of this Decision. Product scope and architecture are no
longer reserved one-way doors. They take a default on silence unless they
touch a hard limit of the owner charter. The sentence "Everything else
reserved (...) is a one-way door by definition" now covers only the hard
limits of the owner charter. Flag activation outside a production
environment, guardrail moves to enforce, dispatch and the advisor's own files
leave it. "A one-way door never defaults" still holds for the hard limits.
The other rules of this ADR stay in force.

## Refinement, 2026-12-06

[A no-default brief the owner does not keep goes to the advisor](0226-a-no-default-brief-the-owner-does-not-keep-goes-to-the-advisor.md)
refines where a brief that names no default waits. Behind the
`decision-no-default-advisor` flag, such a brief goes to the advisor unless the
owner keeps it by the hard-limit or reserved matcher. "A one-way door never
defaults on silence" still holds for every brief: a brief with no default has
no default to take, and the flag never acts on it.
