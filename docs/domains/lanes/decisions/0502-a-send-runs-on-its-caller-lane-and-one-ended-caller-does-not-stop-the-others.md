---
status: accepted
scope: domain
summary: A send runs on the lane of its own caller, so an append and the other callers do not wait for a slow reader. One caller's end or error stops only that caller, a lane full of unread events ends only its stream, and the stream route refuses a caller over 64 open streams with 503.
date: 2027-01-01
last-verified: 2027-01-01
---

# A send runs on its caller's lane, and one slow or ended caller does not stop the other event stream callers

Source: [Lanes charter](../CHARTER.md#what-it-offers)

Ticket: [feat(lanes): one slow or ended event stream caller never holds up the others](https://github.com/corekraft/kore/issues/8977)

## Context

[Lanes streams events as server-sent events that resume by Last-Event-ID, and keeps them in memory until the database of Lanes lands](0451-lanes-streams-events-as-server-sent-events-that-resume-by-last-event-id-and-keeps-them-in-memory-until-the-database-of-lanes-lands.md)
sends the events of one product to each caller. It keeps an open stream for
other exceptions, but it does not say how a send, an ended caller, a full lane
or a stream limit behave. A send in the thread that appends the event, or one
caller that stops the others, would let one slow or ended caller hold up the
whole product stream.

## Decision

- A send does not run in the thread that appends the event. Each subscriber has
  its own lane with a worker thread. `append` offers the event to each lane and
  returns, so a slow caller holds up neither `append` nor another caller.
- One caller's end or error does not stop the other callers. A send that fails
  with an `IOException` or an `IllegalStateException` closes only the stream
  of that caller. An `IllegalStateException` calls the callback and ends the
  response with that error. Any other exception from a send reaches the
  listener log of the store, and the feed stays open.
- A lane that holds `LANE_CAPACITY` unread events and receives one more ends
  only the stream of its caller once, logs the reason, and leaves the other
  lanes open. The caller connects again with Last-Event-ID and loses no event.
- The stream route allows 64 open streams. The caller over the limit gets a
  503 with the code `too-many-streams`, the limit in the message, and the step
  to close a stream and connect again. The open streams stay open, and Lanes
  admits a new stream when one of them ends.
- This record refines [Lanes streams events as server-sent events that resume by Last-Event-ID, and keeps them in memory until the database of Lanes lands](0451-lanes-streams-events-as-server-sent-events-that-resume-by-last-event-id-and-keeps-them-in-memory-until-the-database-of-lanes-lands.md).

## Reason

- A send on its own lane keeps a slow or blocked caller from holding up the
  append and the other callers.
- Ending only the caller that ends or fails keeps the other callers connected
  to the same event stream.
- Ending a lane that is full bounds the memory of a caller that does not read,
  and its reconnect with Last-Event-ID resumes with no lost event.
- A limit of 64 open streams bounds the resources of the service. A 503 that
  names the limit and the next step tells the caller how to continue without
  closing the streams that are already open.

## Consequences

- A slow caller can hold up only its own stream. When its lane fills, that
  stream ends and the caller reconnects with Last-Event-ID.
- A send error other than an `IOException` or an `IllegalStateException` stays
  in the listener log of the store, and the feed stays open for the next event.
- One caller over the limit of 64 open streams gets 503 with
  `too-many-streams` until another stream ends.
