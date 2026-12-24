---
status: accepted
summary: The service agent-runtime can take flag states from an optional file that its chart writes from the value flags, and each change that turns a flag on in an environment needs its own pull request with the yes of owner-main on the exact head.
date: 2026-12-24
last-verified: 2026-12-24
---

# ADR 0404: agent-runtime can take flag states from an optional file

Source: [`docs/domains/agent-runtime/CHARTER.md` § What it offers](../CHARTER.md#what-it-offers).
The ticket is
[feat(agent-runtime): register the service in kore-nonprod with the flag off](https://github.com/corekraft/kore/issues/7369).

This record refines two decisions for the service `agent-runtime` only:

- [An app declares its flags and the platform holds their state](../../app-flags/decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md)
- [Feature flagging is a service with an API and database tables](../../app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md)

## Context

The flag service holds the state of each app flag. No environment runs it.
Without it, the service reads only the defaults of its `flags.yaml`, and each
default is off. So no environment can turn on a flag of the service.

## Decision

The service can take a flag state from an optional file.

- The chart writes the file from its value `flags`.
- The service reads the file one time, at its start. A flag that the file does
  not name keeps its default.
- The value `true` turns the flag on for all callers. The file has no stage,
  and the service checks no proof.
- A bad file stops the start. A file together with a Flagger address also stops
  the start.

Each change of values that turns a flag on in an environment has these limits:

- It goes through its own pull request.
- It needs the yes of owner-main on the exact head of that pull request.
- It names the recorded run that proves the flag on in the environment before: kore-local for kore-nonprod.
- kore-nonprod is first.
- No change sets `flags` for `prod` until a later decision permits it.

A change that only turns flags off, or that removes the value `flags`, needs no yes. It can go at once.

The file
[`infra/environments/nonprod/flags/agent-runtime.json`](../../../../infra/environments/nonprod/flags/agent-runtime.json)
already states these flags for kore-nonprod, all off. No environment gives this
file to the chart now. The limits apply to a change that gives it to the chart
with a flag on. They also apply to each later change of the file that turns a
flag on.

## Consequences

- A changed value restarts the pod.
- Git history is the only record of a change. The flag service does not get it.
- An environment removes `flags` before it gives the service a Flagger address.
