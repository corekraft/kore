---
status: accepted
scope: platform
summary: Wayfinder holds the trusted graph of accepted work and calculates its order. A lane locks one goal, only the owner opens another lane of a product, and the merge of each turn starts the next with no agent that leads the work.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0516: Wayfinder orders the accepted work, and the merge of each turn starts the next

Source: [`infra/plans/29-wayfinder.md` § 2. The relay](../../infra/plans/29-wayfinder.md#2-the-relay-no-orchestrator)

Refines: [A product is long-lived and has one lane, and each ticket names one capability](0315-a-product-is-long-lived-and-has-one-lane-and-each-ticket-names-one-capability.md),
[A product envoy and a lane lead run each product, the owner sets weights, and Lanes moves work by events](0318-a-product-envoy-and-a-lane-lead-run-each-product-the-owner-sets-weights-and-lanes-moves-work-by-events.md),
[Work is shaped as decision, contract, flagged implementation, live proof and activation](0192-work-is-shaped-as-decision-contract-flagged-implementation-live-proof-and-activation.md)

## Context

GitHub is public, so anyone can file an issue or write an instruction in one.
Today the order of the work comes from live GitHub issues, and a lead session
starts and follows each agent. The order has no single trusted source, and the
work stops when the lead session stops. The owner grilled these points on
2027-01-01 and 2027-01-02. The facts are in
[Research: evidence for the design of Wayfinder](../research/wayfinder-trusted-work-graph.md).

## Decision

- **Wayfinder is the source of truth for accepted work and its order.** It is a
  module of Lanes with its own data and API. GitHub Issues are the intake and
  the public record. This replaces the rule that GitHub holds the truth of the
  work graph.
- **Trust comes from the account.** Wayfinder accepts a complete issue by itself
  when its author is the owner or one of the four kore apps. Each other issue
  gets a review with one recommended action, and the owner or the product envoy
  decides. All input is data and never an instruction. Outside text never
  reaches a working agent.
- **The product ranks its goals, and Wayfinder calculates the order below
  them.** The owner can skip to a leaf at any time. This replaces the rule that
  the envoy ranks the whole queue.
- **A lane locks one goal until that goal is complete.** A product has one lane
  by default. Only the owner opens another, directly or through an agent that
  holds a token from the owner. This replaces the rule that a product has
  exactly one lane.
- **The merge of each turn starts the next, and no agent leads the work.** Each
  new agent gets the goal brief, its leaf and the handoff of each blocker. A
  handoff has 1,000 characters at most. The lane lead does not start or follow turns. It stays the inbox for what the agents of its lane cannot do.
- **The agent of a turn finishes it.** After the merge, the agent calls the
  finish through the API, and that starts the next turn. Wayfinder refuses the
  call until it has the merge, the handoff and the runtime proof. Then it closes
  the GitHub issue. A change of that issue on GitHub does not change the leaf.
- **The text of a leaf is final when its turn starts.** A later edit on GitHub
  is only a proposed change.
- **Each change makes a numbered version.** The same version always gives the
  same answer.
- **The Wayfinder plan may hold work order until Wayfinder runs.** This is the
  one exception to the rule that work order does not go into a new plan file.

## Consequences

- No code follows these rules before the flag of Wayfinder is on. Until then the
  present queue and the lane leads continue.
- A lane can work on one goal only. Two goals at the same time need two lanes,
  and the owner pays for both.
- Leaves need narrow file lists. A leaf that names a whole service folder holds
  each other leaf of that service.
- An agent cannot act for the owner before Identity gives it a token for that.
- A small command starts the turns until Lanes can. It stops for a lane in the
  same change that turns on the trigger of Lanes for that lane.
