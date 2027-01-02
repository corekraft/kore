---
status: accepted
scope: platform
summary: An intake that the user runs stops at five gates that only the user can pass. The griller and the answerer run without stops. No agent leads the work that follows, which becomes a principle.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0518: A product intake that the user runs stops at five gates, and no agent leads the work that follows

Source: [`infra/plans/29-wayfinder.md` § 2. The relay](../../infra/plans/29-wayfinder.md#2-the-relay-no-orchestrator)

Refines: [A product envoy and a lane lead run each product, the owner sets weights, and Lanes moves work by events](0318-a-product-envoy-and-a-lane-lead-run-each-product-the-owner-sets-weights-and-lanes-moves-work-by-events.md),
[Wayfinder orders the accepted work, and the merge of each turn starts the next](0516-wayfinder-orders-the-accepted-work-and-the-merge-of-each-turn-starts-the-next.md)

## Context

The owner took the request for Wayfinder from a rough idea to tickets in one
session. The agent first read "Start the plan" as a yes to four open questions.
The `griller` agent does the same stages and never stops for the owner.
The skill `product-intake` holds the way of the owner, and the two ways need one
rule for when to stop.

## Decision

- **An intake that the user runs stops at five gates.** The gates are the
  problem, the shape, the prototype, the plan and the start. Only the user
  passes them, and only with a clear answer.
- **The `griller` and the `answerer` run without stops.** No user is in their
  session. The owner can veto their result after the workflow, as before.
- **No agent leads the work that follows.** This is now the principle
  [No agent leads the work](../principles/platform-agents/no-agent-leads-the-work.md).
  The Wayfinder decision is its first use.
- **The expectations of the skill come from the real session.** They are in
  `.claude/evals/product-intake/expectations.md`. If a case fails, the skill
  changes and the case stays.

## Consequences

- The product envoy still asks the owner only about money. The gates apply only
  when the user starts the skill.
- Until the flag of Wayfinder is on, the lane leads and the present queue start
  the work.
- The eval cases get only the tools that read, so a run cannot publish a ticket
  or merge. They need a run before the evals can prove the skill.
