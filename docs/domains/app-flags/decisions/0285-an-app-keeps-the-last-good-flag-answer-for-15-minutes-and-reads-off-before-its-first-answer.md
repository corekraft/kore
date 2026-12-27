---
status: accepted
summary: An app keeps each last good answer of the flag service in memory for 15 minutes at most. After that, and before the first good answer, a flag reads off.
date: 2026-12-16
last-verified: 2026-12-16
---

# ADR 0285: An app keeps the last good flag answer for 15 minutes and reads off before its first answer

Source: [Flag Service Plan § Step 6](../../../../infra/plans/25-flag-service.md#step-6-ofrep-and-the-app-wrapper)

Refines: [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md) and [Feature flagging is a service with an API and database tables](0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md)

## Context

[An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md) has one sentence on a bad flag:

> A flag that is unknown, malformed or whose state file is missing reads as off.

The flag service now answers each flag. The rule of owner-main stays in part: bad or missing data keeps the last good state. A rejected read reads off at once, as the Decision says. The proof of concept ran the Java OFREP provider 0.0.2 with the Java SDK 1.23.0 against a service that stops. It shows three facts:

- The provider has no cache. With the service stopped, a user who had the feature on reads off at once.
- The app does not crash. Every read returns the code default.
- A restart with the service stopped loses all memory. No server provider keeps a copy on disk.

A rule that turns a live feature off at the first failed call would end a feature for a short outage. A rule with no age limit would keep a feature on for a user that the owner turned off.

## Decision

The golden-path app kit owns a thin wrapper around the OFREP provider. The wrapper keeps the last good answer for each flag and each user in memory.

- The request path reads memory only. A background task asks the service for each pair that an app read in the last 15 minutes. It asks every 10 seconds.
- A first read of a pair makes one call. It has a connect timeout of 300 milliseconds and a read timeout of 500 milliseconds. On a failure it answers off.
- A breaker opens after 3 failures and stays open for 10 seconds.
- A last good answer lives for 15 minutes after its last good reply. After that, the flag reads off.
- Only a transport error, a timeout and a 5xx answer use the last good answer.
- A 400, 401, 403 or 404 answer, a type mismatch and a missing targeting key read off at once. They also drop the stored answer.
- An answer that is not JSON reads off at once and drops the stored answer, also when its status is 5xx. The OFREP provider 0.0.2 reads the body before the status and hides the status. So the wrapper cannot tell a 5xx error page from a refused read, and it fails closed. (Added on 2026-12-23.)
- A cold start answers off until the first good reply. Every flag defaults to off in code.
- The map holds 10,000 entries at most and drops the least recently used one.
- The wrapper has its own health state. It does not use the ready state of the SDK. A metric and the readiness view show the state.
- The wrapper sends the targeting key and nothing else in the context.

The app sends the subject identifier as the targeting key. It sends no name, no email address and no other field. It logs no targeting key.

This ADR replaces one sentence of [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md). That sentence says a flag with an unknown or malformed state reads as off.

The 15 minutes are an exception to [Fail closed](../../../principles/platform/fail-closed.md): "The feature stays off for a user when Kore cannot read its activation state". That principle says a decision record names each other exception and its reason. This ADR names it. The reason is that a short outage must not turn off a feature that a stage proved. The limit keeps the turn-off bounded.

## Consequences

- With the service down, a feature reads off within 15 minutes, or at once after a pod restart. An agent cannot turn a feature off through the API while the service is down.
- A change reaches an app in about 10 seconds when the service is up. The service allows 30 seconds.
- A restart during an outage turns every feature off. The design accepts this, because the design keeps answers in memory only.
- The BFF template owns the wrapper. The service repository holds the contract tests against the OFREP definition and the pinned provider.
- The tests cover a stopped service, a slow service, a wrong key, a cold start, an unknown flag and a type mismatch.
- If the principles review refuses this reading of [Fail closed](../../../principles/platform/fail-closed.md), the fix is a change of that sentence through the principles review. This pull request does not edit it.
