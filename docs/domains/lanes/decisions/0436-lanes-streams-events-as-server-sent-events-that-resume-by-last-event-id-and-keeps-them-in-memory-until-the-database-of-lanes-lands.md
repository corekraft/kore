---
status: accepted
scope: domain
summary: Lanes streams the events of one product as server-sent events, each with its id, and resumes a stream by the Last-Event-ID header. It keeps the events in memory until the database of Lanes lands, and append takes no request key yet because nothing calls it.
date: 2026-12-27
last-verified: 2026-12-27
---

# Lanes streams events as server-sent events that resume by Last-Event-ID, and keeps them in memory until the database of Lanes lands

Source: [The event store and the slot event stream](https://github.com/corekraft/kore/issues/7485)

Ticket: [feat(lanes): the event store and the slot event stream](https://github.com/corekraft/kore/issues/7485)

## Context

The event store keeps each event with an id. The stream sends the events of one
product to a caller. The events are kept in memory until the database that
keeps them, [feat(lanes): keep weights, audit entries and events in the database of Lanes](https://github.com/corekraft/kore/issues/8624),
lands. That ticket must land before the flag `lanes-weights` is activated.

## Decision

- `GET /events/stream?product=<slug>` sends the events of that product as
  server-sent events. Each event carries its id. The caller needs the scope
  `read`.
- A `Last-Event-ID` header sends only the events after that id, so a caller
  resumes a stream by the last id it holds.
- The event store is the interface `EventStore`. Its only form is
  `InMemoryEventStore`, until [feat(lanes): keep weights, audit entries and events in the database of Lanes](https://github.com/corekraft/kore/issues/8624)
  adds the database. A restart drops the events.
- `append` takes no request key yet, because nothing calls it. The first caller
  of `append` brings the key, and its own send-twice, stop-and-run and send-late
  tests.
- A listener that throws does not stop the other listeners, and does not fail
  the append. The store logs the event id and the cause.
- A feed closes when a send fails with an IOException or an
  IllegalStateException, and that failure does not escape. Any other exception
  from a send reaches the store, which logs it, and the feed stays open.

## Reason

- The store keeps the events in memory now, because that is the step that can
  ship before the database. The database ticket removes the limit.
- A caller that retries `append` after a failure can store an event twice
  unless it brings a key. Nothing retries yet, so the key waits for the first
  caller, which brings its own tests.
- The weight calls already keep a request key, as
  [A late weight call is refused by its key and version, and both last until a restart](0407-a-late-weight-call-is-refused-by-its-key-and-version-and-both-last-until-a-restart.md)
  records. The event store keeps none until a caller needs one.

## Consequences

- Until the database ticket lands, a restart drops every event. A client that
  resumes with an id from before the restart gets only the events after the
  restart. The flag `lanes-weights` stays off until that ticket lands.
- The stream route and the store read the flag `lanes-weights`. With the flag
  off, the route answers 404 and the store stores nothing.
