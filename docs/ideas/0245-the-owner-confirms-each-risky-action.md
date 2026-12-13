---
summary: An agent can only record a request to delete or transfer something. The owner confirms or cancels it, and it runs only when confirmed in time
hypothesis: A delete or a transfer through the Kore API makes a pending request. It runs only after the owner confirms it in a time window. Then no agent can delete or transfer a resource alone.
expected-outcome: An agent call to delete a resource gives a pending request; the resource stays until the owner confirms; an unconfirmed request expires and deletes nothing.
measurement: Run three cases on kore-nonprod: confirm, cancel and expire; check the resource after each case.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5438
---

# Idea 0245: The owner confirms each risky action that an agent asks for

## Context

Kore already asks for a second opt-in before it destroys retained data. This idea puts the same gate into the task layer of the Kore API, for each call from an agent. Lane: kore-api-lead.

Addition: each operation in the operation catalog declares itself read-only or destructive. Only a destructive operation needs the confirmation of the owner.
