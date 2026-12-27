---
status: active
summary: The terms Lanes uses in its own sense, from Lanes itself to the claim, the weight, the rule, stop-the-line, idea-to-live and the owner digest.
last-verified: 2026-12-19
---

# Lanes glossary

The terms this domain defines. The terms that every product shares, such as
product, lane, request, product envoy and lane lead, are in
[Product lanes](../product-lanes.md).

**Lanes**:
The platform service that structures the work of each product so that it
reaches live. It holds the weights, the queues, the request states and the
claims, and moves work by events and rules.
_Avoid_: Orchestrator, tick, board

**Claim**:
The hold of one lane on one leaf ticket for one agent sandbox. A leaf has at
most one claim. A claim ends on merge, on give-back or when its agent sandbox
is gone.
_Avoid_: Lock, assignment, bead

**Leaf**:
A ticket with no sub-tickets that one Haiku writer can finish. Only an
unblocked leaf that passed ticket review can have a claim.
_Avoid_: Task, slice (as a noun for the ticket)

**Weight**:
The share of worker agent sandboxes that the owner gives one product.
_Avoid_: Priority, rank, budget

**Queue**:
The order of one product's leaves, which its envoy sets.
_Avoid_: Backlog, ranking

**Rule**:
One mechanical move, declared in git, that fires on one event.
_Avoid_: Tick, step, hook

**Stop-the-line**:
A request for an outage or a red main. It skips the weights and takes the next
free slot.
_Avoid_: Incident, hotfix

**Idea-to-live**:
The time from received to live of one request, split by state.
_Avoid_: Lead time, cycle time

**Owner digest**:
The one pinned issue where Lanes writes a daily comment of approved request
briefs. The owner replies there to veto or steer.
_Avoid_: Owner inbox, report

**Veto**:
The owner's reply that closes a request. Its open pull requests close and its
merged work stays dark.
_Avoid_: Reject, cancel

**Steer**:
The owner's reply that pauses new claims on a request until its envoy revises
the request brief.
_Avoid_: Redirect, feedback
