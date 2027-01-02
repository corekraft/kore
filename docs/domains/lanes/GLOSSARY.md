---
status: active
summary: The terms Lanes uses in its own sense, from Lanes itself to the claim, the goal, the turn, the handoff, the weight, the rule, stop-the-line, idea-to-live and the owner digest.
last-verified: 2027-01-02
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
The slice is the work that the leaf describes, and the leaf is its ticket.
_Avoid_: Task, slice (as a noun for the ticket)

**Goal**:
An accepted **Request** that a product ranks, and the root of the graph of
leaves that reach it. It proves one idea or ships one capability.
_Avoid_: Mandate, epic, map, root

**Goal brief**:
The bigger picture that each agent of a goal gets. It tells why the goal exists
and what is true when the goal is complete.
_Avoid_: Brief (alone), spec, request brief

**Goal lock**:
The hold of one lane on one goal. The lane works on no other goal until that
goal is complete.
_Avoid_: Focus, sprint, claim

**Accept**:
The act that makes an issue actual work. Wayfinder keeps the text of the issue
from that time, and a later edit on GitHub is only a proposed change.
_Avoid_: Import, sync, triage

**Trusted account**:
A GitHub account whose complete issues Wayfinder accepts with no review. The
trust comes from the account and never from a name in the text.
_Avoid_: Member, sender, known author

**Wayfinder reviewer**:
The role that reads one outside issue and recommends one action for it, in a
fixed JSON form. It has no tools and never calls Lanes. Code checks its answer
and sends it on. It is not the principles review.
_Avoid_: Reviewer, judge, triage agent

**Turn**:
The work of one new agent on one leaf, from its packet to the finish. The agent
calls the finish after the merge, with a runtime proof and a handoff.
_Avoid_: Session, run, step

**Packet**:
All that an agent receives at the start of its turn. It holds the goal brief,
the leaf and the handoff of each leaf that blocked it.
_Avoid_: Context, prompt, mandate

**Handoff**:
The state that one turn leaves for the next, in 1,000 characters at most. It is
data and not an instruction.
_Avoid_: Handover, summary, report

**Relay**:
The chain of turns in which the finish of one turn, after its merge, starts
the next. Code starts
each turn, and no agent does.
_Avoid_: Orchestrator, dispatcher, tick

**Weight**:
The share of worker agent sandboxes that the owner gives one product.
_Avoid_: Priority, rank, budget

**Queue**:
The order of one product's leaves. The product ranks its goals, Wayfinder
calculates the order below them. A person can skip to a leaf, and its open
blockers then move up with it.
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
