---
status: accepted
scope: domain
summary: Lanes streams the events of one product as server-sent events, each with its id, and resumes a stream by the Last-Event-ID header. It keeps the events in memory until the database of Lanes lands, and append takes an optional request key.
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
- `append` takes an optional request key. A repeated key returns the stored
  event and tells no listener again. The same key with other content is refused
  with an error that names the fix. The stream route takes no key, so the wire
  contract does not change.
- A listener that throws does not stop the other listeners, and does not fail
  the append. The store logs the event id and the cause.
- A feed closes when a send fails with an IOException or an
  IllegalStateException, and that failure does not escape. On an IOException,
  the client went away. On an IllegalStateException, the feed logs that sending the event failed, with the event id, the product and the whole cause. Then it calls a callback with the exception, and the response ends with that error. The caller connects again with Last-Event-ID. If the same event fails again, an operator repairs the cause that the log names. Any
  other exception from a send reaches the store, which logs it, and the feed
  stays open. If the first replay of `start` throws, the feed unsubscribes and
  the exception reaches the caller.

## Reason

- The store keeps the events in memory now, because that is the step that can
  ship before the database. The database ticket removes the limit.
- A caller that retries `append` after a failure can store an event twice
  unless it brings a key, so the key is optional and a caller that retries
  brings one.
- The weight calls already keep a request key, as
  [A late weight call is refused by its key and version, and both last until a restart](0407-a-late-weight-call-is-refused-by-its-key-and-version-and-both-last-until-a-restart.md)
  records. The event store keeps a key only when a caller brings one. It keeps the key until a restart.

## Consequences

- Until the database ticket lands, a restart drops every event. A client that
  resumes with an id from before the restart gets only the events after the
  restart. The flag `lanes-weights` stays off until that ticket lands. A
  measured run in a throwaway namespace of kore-local may give its own pod
  `lanes-weights` on; the log of that run says that a restart drops the events.
- The stream route and the store read the flag `lanes-weights`. With the flag
  off, the route answers 404 and the store stores nothing.
