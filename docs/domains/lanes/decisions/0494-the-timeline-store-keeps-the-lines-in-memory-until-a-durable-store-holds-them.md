---
status: accepted
scope: domain
summary: The timeline store keeps the lines in memory until a durable store holds them. The flag lanes-requests stays off in every environment until the durable store holds the timeline lines.
date: 2027-01-01
last-verified: 2027-01-01
---

# The timeline store keeps the lines in memory until a durable store holds them

Source: [feat(lanes): the timeline store, and one function that adds a line of at most 160 characters](https://github.com/corekraft/kore/issues/7492)

Ticket: [feat(lanes): the timeline store, and one function that adds a line of at most 160 characters](https://github.com/corekraft/kore/issues/7492)

## Context

The rules engine adds a line to the timeline of a product. Lanes adds the line
when a rule fires, when Lanes refuses a rule or when a rule runs as a dry run. The line sits in the timeline store of Lanes.
The wired timeline store is in memory, so a restart drops the lines.

## Decision

- The timeline store keeps the lines in memory in this step. A restart drops
  them.
- The flag `lanes-requests` stays off in every environment until a durable
  store holds the rows. That ticket is [feat(lanes): a durable store holds the requests and the spend rows, so a restart keeps them](https://github.com/corekraft/kore/issues/9927).
  It holds a durable store for the requests, the spend rows and the timeline
  lines. That issue is the limit that the activation criterion of
  `lanes-requests` names.
- This record follows [Lanes streams events as server-sent events that resume by Last-Event-ID, and keeps them in memory until the database of Lanes lands](0451-lanes-streams-events-as-server-sent-events-that-resume-by-last-event-id-and-keeps-them-in-memory-until-the-database-of-lanes-lands.md).
  Both keep their rows in memory until the durable store lands. Both keep the
  flag off so no caller relies on rows that a restart drops.
- [feat(lanes): a durable store holds the requests and the spend rows, so a restart keeps them](https://github.com/corekraft/kore/issues/9927)
  decides how long the timeline store keeps the lines.

## Reason

- A durable store is a separate change. This step ships the timeline store
  with its contract, its refusals and its tests.
- Keeping the flag off prevents a caller from relying on a line that a restart
  drops, until the durable store removes the limit.

## Consequences

- Until a durable store holds them, a restart drops the timeline lines.
- The activation criterion of `lanes-requests` names [feat(lanes): a durable store holds the requests and the spend rows, so a restart keeps them](https://github.com/corekraft/kore/issues/9927) as its limit.
- The retention policy of the timeline lines waits for [feat(lanes): a durable store holds the requests and the spend rows, so a restart keeps them](https://github.com/corekraft/kore/issues/9927).
