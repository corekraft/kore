---
status: accepted
summary: Anyone may hold a staged flag. The flag service refuses an advance while a hold or hold all stands. While hold all stands, an agent may turn a feature off and back on up to the stage it had when the hold began.
date: 2026-12-16
last-verified: 2026-12-18
---

# ADR 0289: A hold stops a staged flag's advance, and hold all lets an agent turn a feature off and back on up to its start stage

Source: [Flag Service Plan § Step 8](../../../../infra/plans/25-flag-service.md#step-8-hold-resume-retry-undo-and-restore)

Refines:

- [Feature flagging is a service with an API and database tables](../../app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md)
- [A flag turned on outside local is an activation the judge checks with its proof](0242-a-flag-turned-on-outside-local-is-an-activation-the-judge-checks-with-its-proof.md)

Refined 2026-12-18 ([Store the digest and the percentage in hold_ceilings](https://github.com/corekraft/kore/issues/6572)): `hold_ceilings` also holds the digest and the percentage of each flag. The service reads the stage from `changes`, and it reads the digest and the percentage from `flags` when it accepts the standing row, up to 5 minutes after the start time, as the stage has the same window. A flag with a change in `changes` newer than the start time gets no digest and no percentage, so `restore` counts it as no ceiling and refuses it with `HOLD_ALL_NO_CEILING`. The decision is [Add the restore call to the flag service](https://github.com/corekraft/kore/issues/6090#issuecomment-7834047640).

Refined 2026-12-18 ([Add the restore call to the flag service](https://github.com/corekraft/kore/issues/6090)): The restore call takes `to_stage`. A `to_stage` that is not above the current stage gives `FIELD_INVALID`. Until [Restore refusals under hold, with a missing or refuted stage record](https://github.com/corekraft/kore/issues/6197) merges, a stale hold mirror row gives `RESTORE_NO_HOLD` with `problem` `mirror_silent`.

## Context

[A flag turned on outside local is an activation the judge checks with its proof](0242-a-flag-turned-on-outside-local-is-an-activation-the-judge-checks-with-its-proof.md) lets the judge read only overlay `features:` flips. The flag service now holds the state of a staged flag, and the owner's `hold all` must stop its advance. The judge cannot see an API call, so the service holds the gate.

The owner answered the open part of `hold all` with the words "yes agents can turn feature back on and off". Owner-main read them as the rule in [Part B](#part-b-of-hold-all). The owner can still correct that reading.

## Decision

### The hold of a flag or an app

Anyone may place a hold on a flag or on an app. A hold is a row in the table `holds` with its author, its time and its reason. A hold older than 7 days raises a notify-only alert.

The release rule is in the role table of [Feature flagging is a service with an API and database tables](../../app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md#who-may-call). A lane agent releases only a hold that a lane agent placed. Only an operator releases the hold of an operator. Only the owner's comment ends `hold all`. `resume` never clears `hold all`.

While a hold stands, the service refuses `advance`, `retry` and any audience change that raises exposure. A hold never blocks `return`.

### `hold all`

The owner places `hold all` as an untagged comment on the owner-items issue. The owner-items issue is [Lane run: owner items](https://github.com/corekraft/kore/issues/1923). The code `standingHoldOf` reads it, and only the login of the owner counts. The comment stays the source. The service has no GitHub identity and reads no comment.

The harness command `flag app hold-sync` is the mirror. It calls `standingHoldOf` and never `ownerStopOf`, so the harness flag `loop-owner-stop` does not gate it. It writes the state to the service with `PUT /api/v1/hold-all` at most once each minute. Only the role `hold-mirror` may call it. The row holds the start time, the source URL, the check time and the state.

The service refuses every change that raises a stage in these cases:

- A `hold all` stands.
- The check time is older than 5 minutes, or no row exists. The error code is `HOLD_UNKNOWN`.

A mirror that stops therefore stops every advance. The mirror could also clear the row, and that limit stays. A later brief may add a second reader. Version 1 accepts the limit, because the owner can read the comment and the service answers `HOLD_UNKNOWN` when the mirror is silent.

### Part A

Part A blocks every app-flag stage advance while `hold all` stands. It has the confirmation of owner-main, a session that speaks for the owner. The service refuses `advance`, `retry`, `import`, a new audience member and `declare` with the code `HOLD_ALL`.

### Part B of hold all

Part B has the owner's words "yes agents can turn feature back on and off". While `hold all` stands, an agent may do three things:

- It turns a feature off with `return` and `to_stage` 0.
- It steps a feature back with `return`.
- It turns a feature on again with `restore`, up to the stage that the flag had when the hold began.

An agent may not go past that stage. An agent may not turn on a flag that was off when the hold began, because the hold stops that. Each change records who, when and why. Outside `hold all` nothing changes.

The service enforces Part B:

- When it first accepts a standing row with a new start time, it writes one row per flag in `hold_ceilings`. The ceiling is the stage and the percentage that the flag had at the start time of the hold. The service reads both from the table `changes`. A flag that was off at that time has ceiling 0. A later `hold all` inside a standing one never raises a ceiling.
- `restore` is a separate call from `advance`. The lane agent and an operator may call it. It needs a reason.
- `restore` works only while `hold all` stands. Otherwise it answers `RESTORE_NO_HOLD`.
- `restore` refuses a stage above the ceiling with `HOLD_ALL_ABOVE_CEILING`, a flag with no ceiling with `HOLD_ALL_NO_CEILING`, and a changed digest with `HOLD_ALL_DIGEST`.
- `restore` refuses a flag with no confirmed stage record for the target stage with `NO_CONFIRMED_RECORD`. It refuses a stage with a refuted record with `RESTORE_REFUTED`.
- The complete list of codes is in [Refusal codes](../../app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md#refusal-codes).
- `restore` needs no new stage record and no new 24 hour clock. The records that let the flag reach that stage still stand. A new digest refuses it. Owner-main read the owner's words this way. The owner can still correct it.
- Time while `hold all` stands does not count toward the 7 day limit of a stage.

This ADR replaces the line "No agent returns a stage or turns a flag off under `hold all`". The earlier draft of this pull request held that line.

### The judge

The judge keeps the declaration check, the `feature-flagged` check, the platform activation check and the owner stop. It no longer reads state files of staged flags, because none exist. [A flag turned on outside local is an activation the judge checks with its proof](0242-a-flag-turned-on-outside-local-is-an-activation-the-judge-checks-with-its-proof.md) keeps its meaning for overlay flips.

A staged flag that a service call turns on outside local is an activation without a merge. So the service holds the proof gate for it. The service accepts an `advance` only from the platform agent and only with a confirmed stage record. For stage 1 it also needs a live run or an owner waiver. Each `changes` row keeps the proof. The ledger event `flag.stage-changed` points to that row and holds nothing else.

`hold all` does not cover the hold of an app owner. The hold of a flag stays a separate action.

[The Owner Statements](../../../../infra/plans/25-flag-service.md#the-owner-statements) of the plan record who said each part and when.

## Consequences

- The judge precheck accepts no new class of pull request. The widening of the first draft falls.
- The service, and not the judge, refuses an advance during a hold. A test must show that the service refuses with each hold code.
- The service tests include a stopped mirror, a stale row, a `hold all` that begins after a flag was off, and a restore past its ceiling.
- The rollout ticket still shows holds, and the platform agent mirrors each hold change to it.
