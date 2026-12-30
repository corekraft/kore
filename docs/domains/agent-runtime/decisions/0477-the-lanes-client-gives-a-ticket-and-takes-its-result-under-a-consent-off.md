---
status: accepted
summary: Behind the flag agent-runtime.ticket-work-lanes, which is off, a named client gives a ticket to the one sandbox of a consent, reads its state and reads its result; the consent holds the count, the window and the stop on the volume of the service.
date: 2026-12-30
last-verified: 2026-12-30
---

# ADR 0477: The Lanes client gives a ticket and takes its result under a consent, off

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers)

Refines: [Lanes gives tickets under a consent of the signed-in person](../../identity/decisions/0437-lanes-gives-tickets-under-a-consent-of-the-signed-in-person.md).

The ticket is [feat(agent-runtime): the Lanes client gives a ticket and takes its result under a consent, off](https://github.com/corekraft/kore/issues/9493).

## Context

Today only the person who signed in gives a ticket to a marked agent sandbox. A machine client must give tickets and take results under a consent of the person. The client is `agent-nonprod-lane`, for the runner program.

## Decision

### The flag and the calls

The flag `agent-runtime.ticket-work-lanes` is off. With the flag on, agent-runtime admits three calls of a client that the consent names. The calls act on the one sandbox that the consent names. The calls give a ticket, read the state of that ticket and read its checked result.

With the flag off, the service refuses each call. With no consent configured, the service refuses each work call of a client. The service refuses each other call of the named client.

### The consent

The consent is configuration of the service, outside the source folders. A code ticket cannot change the consent file. The consent holds a number, the person, one sandbox, a start time, an end time, the highest number of tickets and the queue. The consent also holds each client that can give under it, by its exact client id.

The highest number is at most 25. The service refuses the 26th ticket of a consent, also when the configured number is higher and whichever client calls. All clients under one consent number share one count. A change from one client to another makes no new count. A new number needs a new yes of the owner.

The service refuses a client that the consent does not name. The service refuses a sandbox that the consent does not name and a sandbox of another person. The service refuses a ticket before the start time and after the end time. A second give with the same request id does not count twice.

### The count file

The service has no database. It keeps the count of accepted tickets in a file on its volume. One locked step writes the count and the work record. The service writes the count and syncs it to the disk before the give goes to the sandbox.

The service makes the count file of a new consent number only in the first 60 minutes after the start time. After these 60 minutes, a missing count file refuses each give of that number, and no restart changes this. With the count file empty or unreadable, the service refuses each give. The service never starts a count again from 0. A new start needs a new consent number.

### The stop

Only the person who gave the consent can stop it. The stop call only stops. The service keeps the stop on its volume, and a restart keeps it. After the stop, the service refuses each later call of each client that the consent names. A give that already reached the sandbox goes on to its end. The service refuses a give that has not reached the sandbox yet.

The switch in the console of the identity provider does not hold, so it is not the stop.

### One replica

The service starts with one replica only. The count is on the service volume.

## Consequences

The consent is a standing permit for one sandbox and one queue. A later consent needs a new number and a new yes of the owner. The service refuses the calls of the named client outside the three covered calls. The service keeps the stop until a person repairs or replaces the volume.
