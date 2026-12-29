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

This is an exception to the principle "[A change activates in stages, each on proof](../../../principles/platform/change-activates-in-stages.md)". It also replaces the stages of the decision "[Feature flagging is a service with an API and database tables](../../app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md)". Both count for the flags from this file only. The reason: no environment runs the flag service, so without the file no flag of the service can go on. The proof that these limits name stands in for the proof of each stage.

The exception ends when an environment runs the flag service and gives agent-runtime its address. That environment then removes the value `flags`.

A change that only turns flags off, or that removes the value `flags`, needs no yes. It can go at once, with one exception. A change that turns `agent-runtime.substrate` off, or that removes the value `flags` while it is on, waits until no agent sandbox runs on Substrate. This is the switch rule of that flag. With the flag off, the expiry sweep does not run, so no sandbox there ends or signs out. To stop new agent sandboxes at once, turn `agent-runtime.sandbox-api` off.

Turn `agent-runtime.substrate` or `agent-runtime.caller-tokens` off only together with `agent-runtime.sandbox-api`, or after it. With the API on and one of these flags off, the service does not start, so the expiry sweep does not run either.

The file
[`infra/environments/nonprod/flags/agent-runtime.json`](../../../../infra/environments/nonprod/flags/agent-runtime.json)
already states these flags for kore-nonprod, all off. The render of the platform
gives the flag file of an environment to the chart of kore-agent-runtime. The
ConfigMap of the service then holds its values. An environment with no flag file renders
as before. The limits apply to a change that turns a flag on in the file. They also
apply to each later change of the file that turns a flag on.

## Consequences

- A changed value restarts the pod.
- Git history is the only record of a change. The flag service does not get it.
- An environment removes `flags` before it gives the service a Flagger address.
