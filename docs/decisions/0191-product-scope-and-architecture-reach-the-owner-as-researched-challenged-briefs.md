---
status: proposed
summary: Refines ADR 0120: two-way doors, checked by a test their author does not run, merge or take their default on silence and gather outcomes; one-way doors, including product scope and architecture, reach the owner only as a brief a domain researcher wrote and a challenger on another model tested.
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

- **Two-way doors do not wait for the owner.** A change or decision is a
  two-way door only if it is behind a flag that is off or changes no
  behaviour, `git revert` undoes it completely, it has no external effect
  (nothing bought, published, emailed or issued as a credential), and it
  destroys nothing and supersedes no accepted ADR. A check or the challenger
  decides, never the author. A two-way-door change merges once its evidence
  passes ([ADR 0195](0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md));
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
  from outside the domain, on a different model from the researcher
  tests it, and its strongest counter-argument is part of the brief.
- **One inbox,** the pinned owner-items issue, sorted by how many items each
  decision unblocks. An untagged reply is the owner's answer; a batch can be
  answered with one `approve all`.
- **A one-way door never defaults.** Without the owner's reply it waits.
- **Owner actions found at planning time** (purchases, credentials) are filed
  as decisions before the work that needs them.

## Consequences

- Adding the two categories is a change to the reserved list, which ADR 0120
  reserves, so the owner activates it.
- Every other routing choice stays with the advisor.
- The owner chose default on silence for two-way doors on 2026-11-28,
  reversing an earlier draft of this ADR, so that agents' time, not the
  owner's attention, is what delivery spends.
- The owner's decision wait is measured before and after (plan 18 Step 1),
  so the effect is an outcome, not an impression.
