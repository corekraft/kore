---
status: accepted
scope: domain
summary: Lanes loads rule files from the rules folder of the app and checks each against the schema. The rules engine reads events from the event port, finds the rules of the event kind and tests the guard of each rule. Each firing writes one line on the timeline of the request through addLine. While the flag lanes-rules is off, a matching rule writes a dry-run line and changes no state. The engine ships in this step with no bean, no event port subscription and no state source, behind the flag lanes-rules, which is off.
date: 2027-01-01
last-verified: 2027-01-01
---

# The rules engine writes one timeline line for each rule that fires and a dry-run line while the flag lanes-rules is off

Source: [Lanes charter](../CHARTER.md#what-it-offers)

Ticket: [feat(lanes): the rules engine with dry-run lines and one firing for each event](https://github.com/corekraft/kore/issues/7507)

## Context

Lanes loads rule files from the rules folder of the app and checks each against
the schema. The engine skips a file that fails the schema and writes one log
line naming the file and the reason. The rules engine reads events from the
event port, finds the rules of the event kind and tests the guard of each rule.

## Decision

- Each firing writes one line on the timeline of the request through `addLine`.
- While the flag `lanes-rules` is off, a matching rule writes a `dry-run` line and changes no state.
- While the flag `lanes-rules` is on, a rule that names an action not in the action list writes a `refused` line with `action-not-registered: register the action in ActionList or remove it from the rule`.
- An event id and rule name that already have a line write nothing.
- The engine ships in this step with no bean, no event port subscription and no state source, behind the flag `lanes-rules`, which is off.

## Reason

- This step ships and tests the engine before its wiring.
- The dry-run stage lets the rules run with no change to state while the flag is off.

## Consequences

- The wiring ticket is [feat(lanes): the Lanes service runs the rules engine on the event port with a state source, behind lanes-rules](https://github.com/corekraft/kore/issues/9957).
- That ticket decides three open points:
  - when a line says `fired` or `failed`,
  - the dry-run line that blocks the same event for ever,
  - the unique pair of event id and rule name in the durable store.
