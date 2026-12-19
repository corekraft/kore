---
status: accepted
summary: A flag service, its own app, holds each app flag's state, stages, holds and history in Postgres tables and answers through an API and OFREP. The state no longer lives in a git file.
date: 2026-12-16
last-verified: 2026-12-19
---

# ADR 0291: Feature flagging is a service with an API and database tables

Source: [Flag Service Plan § Step 0](../../../../infra/plans/25-flag-service.md#step-0-decide-and-prove-the-stack)

Refines: [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md)

Refined 2026-12-17 ([Count the 7 day limit of a stage in the flag service, without the time under hold all](https://github.com/corekraft/kore/issues/6378)): seven tables, thirteen codes.

Refined 2026-12-17 ([Check Keycloak tokens in the flag service and map each client to a role](https://github.com/corekraft/kore/issues/5991)): the refusal codes gain `KEY_SET_UNREACHABLE`, which the service answers with status 503 and `retry` true when it cannot read the key set of the realm.

Refined 2026-12-18 ([Make advance read the confirmed stage record and remove the inline proof](https://github.com/corekraft/kore/issues/6134)): The table stage_records also holds the fields source and reference. The source is live-run, owner-waiver or platform-window. advance reads the newest record of the stage before for the digest of the flag. The service stored that record after the last change of the stage of the flag. advance checks no run. The service compares the order of the rows in changes, not the time. It ignores a proof field in its body. The proof of an advance row in changes holds source, reference, digest and record_id of that record.

Refined 2026-12-18 ([Add the import call for a flag at stage 1 or below to the flag service](https://github.com/corekraft/kore/issues/6102)): the refusal codes gain `SOURCE_IS_SERVICE`, which import answers with status 422 for a flag with `source: service`.

Refined 2026-12-18 ([Refuse import under a hold in the flag service](https://github.com/corekraft/kore/issues/6138), [decision](https://github.com/corekraft/kore/issues/6138#issuecomment-7830885660)): `import` takes a `stage` of 0 or 1 only and refuses any other `stage` with `FIELD_INVALID`. The refusal `NO_CONFIRMED_RECORD` does not apply to `import`. This replaces the sentence in the section Migration: "It refuses an imported stage above 1 without a confirmed stage record, with `NO_CONFIRMED_RECORD`."

Refined 2026-12-18 ([Add the retry call to the flag service](https://github.com/corekraft/kore/issues/6089#issuecomment-7833349789)): the refusal codes gain `RETRY_NOT_REFUTED`, which the service answers with status 422 for a retry whose stage has no refuted stage record. `detail.problem` is `no_record`, `verdict_not_refuted` or `already_retried`.

Refined 2026-12-18 ([Store the `digest` and the `percentage` in `hold_ceilings`](https://github.com/corekraft/kore/issues/6572)): The table `hold_ceilings` also holds the fields `digest` and `percentage`. The service reads the stage from `changes` and the `digest` and the `percentage` from `flags` when it accepts the standing row, up to 5 minutes after the start time, as the stage has the same window. A flag with a change in `changes` newer than the start time gets no `digest` and no `percentage`, so restore counts it as no ceiling. The decision is [Add the restore call to the flag service](https://github.com/corekraft/kore/issues/6090#issuecomment-7834047640).

Refined 2026-12-18 ([Add the restore call to the flag service](https://github.com/corekraft/kore/issues/6090)): The restore call takes the field `to_stage`. A `to_stage` that is not above the current stage gives `FIELD_INVALID`. Until [Restore refusals under hold, with a missing or refuted stage record](https://github.com/corekraft/kore/issues/6197) merges, a stale hold mirror row gives `RESTORE_NO_HOLD` with `problem` `mirror_silent`.

Refined 2026-12-18 ([The flag service is named flagger, and its rules live in Kotlin](0304-the-flag-service-is-named-flagger-and-its-rules-live-in-kotlin.md)): the name of the product is now flagger.

## Context

Owner-main read the owner's words as a rejection of the first design of this pull request. That design kept flag state in a file in git and mounted it into the pod. The owner's words are the source of this ADR:

> it should be api driven.. maybe even db tables like an actual service

Owner-main read the owner's words as this target: feature flagging is an actual service. An API creates, reads, changes and stages a flag, for agents and for people.

The state, the stages, the holds and the history sit in database tables. The word "maybe" belongs to the tables. They are the starting design, and the lane tests it. The API is not open for discussion.

The owner then answered two open questions. The owner's words were "yes agents can turn feature back on and off" and "yes agents can use a temp user". [The Owner Statements](../../../../infra/plans/25-flag-service.md#the-owner-statements) says who relayed them.

Three accepted ADRs say the opposite of the target:

- [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md)
- [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md)
- [An app reads its own flag outcomes from the git record](0213-an-app-reads-its-own-flag-outcomes-from-the-git-record.md)

A fourth ADR keeps state in a git change: [The platform turns an app flag on from evidence it collected itself](../../evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md). This ADR replaces their exact lines. [The lines that this ADR replaces](#the-lines-that-this-adr-replaces) lists them.

## Decision

### The service

- The flag service is its own app. It is not part of Undercurrent. It is not part of the Kore API app.
- Its source sits in the Kore repository at `apps/flag-service`. Its record is `infra/services/flag-service.yaml`.
- App flags owns it. Data services owns its database claim. Golden-path app kit owns the shape that renders it.
- It ships through the golden path as a BFF with no frontend, and it has its own CloudNativePG Postgres.
- It opens no account. It uses one database claim in a cluster that Kore already runs. The money for an off-host backup stays an open question: the Consequences section says when it goes to the owner.
- One service runs in each environment. The service in kore-prod never reads the database of kore-nonprod.

### Build, not run

Kore builds the service. A research brief compared seven open-source flag servers with a build. The brief found that none holds stage order, a proof gate, history and a hold ceiling in one place. Each server needs a proxy, a fork or a plug-in for the proof gate. That counts as a build.

- flagd and Go Feature Flag only read state. They have no write API.
- Flipt v2 keeps its state in git. Flipt v1 has an API and tables, but it has no stage, no hold and no history.
- Unleash, Flagsmith and GrowthBook put the approval gate, role-based access and single sign-on behind a paid tier. A paid tier is money, and the owner decides money.

Apps read through OpenFeature and OFREP, so the evaluator behind the service can change without an app change. The tables export to a flagd document. The choice opens no account. It needs no new licence if the Step 0 check of the Flyway and Spring licences passes. The design can undo it, and a later brief may swap the evaluator for flagd.

This exception covers the idea that Kore coordinates upstream tools and does not build them again. No principle sentence says it. [Give each upstream tool one responsibility](../../../decisions/0002-tool-responsibility-boundaries.md#decision) and the CLI decisions say it about the Kore CLI and infrastructure tools. The flag service is an app that Kore hosts, so no accepted line forbids it.

### The API

The base path is `/api/v1`. OFREP answers at `/ofrep/v1`, inside the cluster only. Agents and people use the same calls. A person uses them through the cockpit, the `flag app` commands of the harness or a plain HTTP client.

Version 1 has ten calls. The two reads count as two:

- `PUT /apps/{app}/flags/{flag}` declares a flag.
- `GET /apps/{app}/flags` and `GET /apps/{app}/flags/{flag}` read state and return the revision and the clock start.
- `POST /apps/{app}/flags/{flag}/stage-records` posts a stage record.
- `PUT /apps/{app}/flags/{flag}/audience` names the user of stage 1.
- `POST /apps/{app}/flags/{flag}/advance` moves a flag to the next stage.
- `POST /apps/{app}/flags/{flag}/return` steps a flag back, and `to_stage` 0 turns it off. The service refuses a `to_stage` that is not below the current stage with `RETURN_NOT_BACK`, and a percentage that is not lower with the same code.
- `GET /apps/{app}/flags/{flag}/history` reads the changes.
- `PUT /hold-all` carries the state of `hold all`.
- `POST /ofrep/v1/evaluate/flags/{key}` evaluates one flag for one user.

The next step adds `hold`, `resume`, `retry`, `undo` and `restore`. It also adds `POST /apps/{app}/flags/{flag}/import` and `DELETE /subjects/{subject_ref}` for the purge of one subject. Then it adds the audience kinds group and percentage.

Every write takes an `Idempotency-Key` and a `reason`, `declare` and the audience calls included. The call `PUT /hold-all` carries the URL of the comment as its reason. A write with no reason or a blank reason gives `REASON_REQUIRED`. A stage change also takes a `base_revision`.

The same key with the same body returns the stored result. The same key with another body gives 409. Every refusal has the shape `{code, message, retry, detail}`.

### Who may call

The service reads the role from a checked token or an app key and from one file, `roles.yaml`, in its repository. A header never grants a role. The service refuses a call with no row in `roles.yaml`.

- An `app` reads its own flags through OFREP. It holds one API key for each app and environment, in the secrets store.
- The `hold-mirror` writes the `hold all` row and nothing else.
- An `operator` is a person, and the owner is one.
- A reader reads the three read calls of every app and writes nothing. The Undercurrent cockpit holds one.
- The `lane-agent` is the flag owner role.
- The `platform-agent` inherits its rights from the evidence ADRs and gains no new one here.

This table is the only role list. Every other file points to it.

| Call | `platform-agent` | `lane-agent` | `operator` | `reader` |
| --- | --- | --- | --- | --- |
| read, list, history | yes | yes | yes | yes |
| `declare`, stage record, audience, `advance`, `import` | yes | no | no | no |
| `return`, `retry` | yes | yes | `return` only | no |
| place a hold | yes | yes | yes | no |
| release a hold, `resume` | a hold that an agent placed | a hold that a `lane-agent` placed | any hold except `hold all` | no |
| `restore`, and an `undo` that raises exposure | no | yes | yes | no |
| `undo` that lowers or keeps exposure | yes | yes | yes | no |

Only the owner's comment ends `hold all`. The service proves the client and not the lane. So in version 1 any `lane-agent` client acts as the flag owner role of any flag. The `owner` field of `flags.yaml` is a record and grants nothing. The ADRs that say "only the flag owner role" read with this limit. A later brief may key the role to the `owner` field.

Each agent role has one Keycloak client in the platform realm. The client uses the client-credentials grant, and its secret sits in the host's sops store. The launch wrapper mints the token. The agent never holds the cluster secret store.

A person signs in with the device-code grant of one public client, `flags-cli`. The service proves the client and its role, from the token. The caller only states the lane or session name, and the service stores it as stated. It never grants a right from the lane name.

A Keycloak client in our own realm commits no money, so it is not an account in the sense of [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md). Identity declares each client in git, and Argo CD applies it. This ADR adds none on kore-prod. A kore-prod client waits for the production steps, which stay off.

### The tables

Seven tables, in one schema that only the service owns:

- `flags` holds the declaration reference, the stage, the percentage, the digest, the revision and the stage clock.
- `audiences` holds the named users and the members of a named group, each as a keyed hash, with an end time and the field `is_test_user`.
- `stage_records` holds each stage proof: counts, checks and the verdict. It only accepts inserts.
- `holds` holds each hold of a flag, an app, or `hold all`.
- `hold_ceilings` holds the stage and the percentage that each flag had at the start time of a `hold all`. The service writes it once.
- `hold_all_periods` holds the start and the end of each `hold all`. The service inserts a row at the start and sets the end once.
- `changes` holds each change with who, when, why, the proof and a hash of the row before. It only accepts inserts.

A trigger refuses UPDATE, DELETE and TRUNCATE on `changes` and `stage_records`. The code holds no such statement. `database-role-split` is off in every environment today. Until it turns on, the owner role can drop the trigger, and the hash chain shows it. When the flag turns on, the service moves to a role that holds only inserts and reads.

`changes` and `stage_records` hold no subject. They hold a count of subjects and a digest of the audience. So a deleted account needs no rewrite of the history.

The idempotency keys, the request hashes and the stored results live in the rows of `changes`, `stage_records` and `holds`. A stored result holds no subject. A test of the service covers its logs, traces and access logs for a raw subject.

The harness command writes the ledger event `flag.stage-changed`. The service does not write it. The event points to the change row and holds nothing else.

The `changes` table is the one record of a stage. No code reads the event to decide anything. The event id derives from the change row id. `return`, `undo` and `restore` write the event the same way.

When the command stops after the service call and before the write, the event is lost. A later write from the history can restore the event. A test shows this. A change made by a plain HTTP client writes no event. That is a limit of this design.

This is an owner-main reading, not the owner's words.

### The subject

The app sends the subject identifier as the targeting key and nothing else. The service keeps only a keyed hash of it, with a key that only the service holds.

That hash is the `subject_ref`, an HMAC-SHA-256 value. A document names a subject only by the first 12 characters of its `subject_ref`, and never by the raw identifier. The service uses the raw key in memory to compute a percentage bucket. No table, log, trace or URL holds a raw subject. A named user leaves `audiences` at the end time, at 30 days at most, or at once by an explicit purge.

### What the service refuses

The service holds the proof gate.

The platform agent still computes the verdict from platform evidence and posts the stage record. The service checks the poster, the form, the digest and the hard rules. It recomputes the verdict and refuses a record whose verdict differs.

The harness and the service each implement the three hard rules, and one shared vectors file tests both. The service checks only the form of the fields `source`, `Confirmed by` and the hash of the nonprod record. The service checks that a confirmed record exists, its form and its verdict. It cannot check that the counts are true, that an owner waiver exists or that a confirmer is a real login. The platform agent owns that. The plan lists the limit in What Stays Open.

`advance` refuses with a code when any of these holds:

- The caller is not the platform agent.
- The `base_revision` is old.
- The flag is past its expiry.
- The stage is not the next one.
- A flag hold, an app hold or `hold all` stands.
- The `hold all` row is older than 5 minutes, or it does not exist.
- No confirmed stage record exists for the stage before, the run and the digest.
- The record for stage 1 has a source other than `live-run` or `owner-waiver`.
- The stage lasted less than 24 hours.
- The stage counted 7 days or more, without the time while `hold all` stood.
- The audience, the percentage or the statistical check is missing.

The codes of `advance` are in the order of the list: `ROLE_REFUSED`, `REVISION_MISMATCH`, `FLAG_EXPIRED`, `STAGE_NOT_NEXT`, `HOLD_FLAG`, `HOLD_APP`, `HOLD_ALL`, `HOLD_UNKNOWN`, `NO_CONFIRMED_RECORD`, `SOURCE_REFUSED`, `STAGE_TOO_SHORT`, `STAGE_TOO_LONG` and `AUDIENCE_INCOMPLETE`. The section [Refusal codes](#refusal-codes) holds the codes of the other calls.

A `return` needs a reason and no proof. A hold never blocks a `return`, and an unreadable hold never blocks it. The service never makes a `return` by itself.

### Refusal codes

This list is complete for version 1. Every other file links to it.

- Every call:
  - `ROLE_REFUSED`, as the sections above say.
  - `KEY_MISSING` when the call carries no API key.
  - `KEY_UNKNOWN` when the service does not know the API key.
  - `KEY_SET_UNREACHABLE` when the service cannot read the key set of the realm. It answers 503 with `retry` true.
  - `IDEMPOTENCY_KEY_REQUIRED` when a write has no `Idempotency-Key`.
  - `IDEMPOTENCY_CONFLICT` when the same `Idempotency-Key` comes with a different body.
  - `BODY_INVALID` when the body is not valid JSON.
  - `FIELD_MISSING` when a required field is absent.
  - `FIELD_INVALID` when a field has a wrong type or value.
  - `REASON_REQUIRED` when a write has a missing or blank `reason`.
- A stage change: `REVISION_MISMATCH` when the `base_revision` is not the current revision.
- `declare` and the flag calls:
  - `FLAG_NOT_FOUND` when the flag does not exist.
  - `FLAG_EXISTS` when `declare` names a flag that is already declared.
  - `SOURCE_IS_FILE` when a call changes a copy with `source: file`, which does not serve.
- Audience calls:
  - `AUDIENCE_END_INVALID` when an end time is past or more than 30 days away.
  - `KIND_NOT_BUILT` when the audience kind is not built in version 1.
- `advance`: the thirteen codes in the list above.
- `return`: `RETURN_NOT_BACK` when the `to_stage` or the percentage is not lower.
- `undo`:
  - `UNDO_NOT_LATEST` when the change is not the latest change of the flag.
  - `UNDO_KIND_REFUSED` when the latest change is not an `advance`, a `return`, a `retry` or an audience change.
  - `UNDO_OF_UNDO` when the latest change is an `undo`.
  - `UNDO_REFUTED` when the restored stage has a refuted record for this digest.
  - `UNDO_RAISES_EXPOSURE` when the undo raises exposure and no `hold all` stands.
- `restore`:
  - `RESTORE_NO_HOLD` when no `hold all` stands.
  - `HOLD_UNKNOWN`, `HOLD_FLAG` and `HOLD_APP` when the hold state is unknown or a hold stands.
  - `HOLD_ALL_NO_CEILING`, `HOLD_ALL_ABOVE_CEILING` and `HOLD_ALL_DIGEST` for the ceiling and the digest.
  - `NO_CONFIRMED_RECORD` when no confirmed record exists for the target stage.
  - `RESTORE_REFUTED` when the target stage has a refuted record.
- A test user: `TEST_USER_IN_PROD` for an entry in production, and `TEST_USER_END_TOO_LONG` for an end time over one hour. The field `is_test_user` of the table `audiences` marks a test user.
- During `hold all`: `HOLD_ALL` for `declare`, `retry`, `import` and an audience change that raises exposure.
- `retry` and `import`: `HOLD_FLAG` and `HOLD_APP` when a flag hold or an app hold stands.
- import: IMPORT_HAS_HISTORY when the flag already has history. `SOURCE_IS_SERVICE` when the flag has `source: service`, which serves and so takes no import.

### Undo

`undo` is one call. It reverts the latest change of one flag when that change is an `advance`, a `return`, a `retry` or an audience change. It adds a row of kind `undo` and deletes nothing. The service refuses an undo of an undo.

An undo that lowers or keeps exposure needs a reason and no proof. An undo that raises exposure works only while `hold all` stands, and then it follows the rules of `restore`. Outside `hold all` the service refuses it with `UNDO_RAISES_EXPOSURE`. The caller uses `advance` or `retry`, which carry the proof.

### `hold all` and the return of a feature

`hold all` stays an untagged owner comment on the owner-items issue. The code `standingHoldOf` stays its only reader. The service has no GitHub identity. One command, `flag app hold-sync`, reads the comment and calls `PUT /hold-all` with the time of the comment and the time of the check. It never reads the harness flag `loop-owner-stop`. The refusal of the service does not depend on that flag.

The owner's words "yes agents can turn feature back on and off" give `hold all` a second part. Owner-main read them like this, and the owner can still correct the reading:

- While `hold all` stands, an agent may turn a feature off with `return`, step it back with `return`, and turn it on again with `restore`.
- `restore` goes up to the stage that the flag had when the hold began. It never goes past that stage.
- `restore` never turns on a flag that was off when the hold began.
- Each change records who, when and why.
- `restore` goes up to the stored percentage of the stage and never past it.
- Outside `hold all` nothing changes.

The service writes the ceiling in `hold_ceilings` when it first accepts a standing row with a new start time. The ceiling is the stage and the percentage that the flag had at the start time of the hold. The service reads both from the table `changes`. A flag that was off at that time has ceiling 0.

A second `hold all` inside a standing one never raises a ceiling. The row of `hold all` can be up to 5 minutes old, so an `advance` in that window can pass. Such a flag ends above its ceiling, and a restore cannot reach it. No ceiling rises.

`restore` refuses in these cases:

- The caller lacks the role.
- The revision is old.
- The hold state is unknown.
- A flag hold or an app hold stands.
- The flag has no ceiling.
- The target stage is above the ceiling.
- The digest changed since the hold began.

`restore` needs the confirmed stage records that already let the flag reach that stage. It refuses a stage with a refuted record with `RESTORE_REFUTED`. It needs no new record and no new 24 hour clock. While `hold all` stands, the service refuses `declare`, `advance`, `retry`, `import` and each audience change that raises exposure. A larger percentage raises exposure.

When the service cannot tell whether `hold all` stands, it refuses every change that raises a stage. It still accepts a change that lowers one.

### The stage clock

A stage clock starts when the service commits the stage change, plus the longest time an app keeps an answer without asking the service. That time is 30 seconds. The read call returns it.

 The 24 hour minimum and the 7 day maximum count from that moment. Time while `hold all` stands does not count toward the 7 day limit. The service counts the 7 days minus the time that hold_all_periods records, and it stores no total. A `return` can take up to 15 minutes to reach an app that cannot reach the service. The stage clock does not cover that case. The Argo CD revision, the ConfigMap hash and the 90 second wait no longer apply.

### How an app reads

An app reads through OpenFeature SDK 1.23.0 and the Java OFREP provider 0.0.2, both pinned. The golden-path BFF template owns a thin wrapper around the provider. The provider has no cache, so the wrapper keeps the last good answers in memory.

- The request path reads memory only. A background task asks the service for each known flag and user every 10 seconds.
- A first read of a pair has a 300 millisecond connect timeout and a 500 millisecond read timeout, then answers off. A breaker opens after 3 failures.
- When the app cannot reach the flag service, it keeps each last good answer for 15 minutes at most. After that, the feature reads off. This is the exception to "The feature stays off for a user when Kore cannot read its activation state".
- [Fail closed](../../../principles/platform/fail-closed.md) lets a decision record name an exception. This ADR names it.
- Only a transport error, a timeout and a 5xx answer use the last good answer. A 400, 401, 403 or 404 answer, a type mismatch and a missing key read off at once and drop the stored answer.
- A cold start answers off until the first good reply. A restart during an outage turns every feature off. The app keeps no copy on disk.
- All flags default to off in code. The wrapper has its own health state and a bounded map.

While the service is down, an agent cannot turn a feature off through the API. The feature reads off within 15 minutes, or at once after a pod restart. A revert of the app release restarts the pods. The service has no flag of its own, so a git revert through Argo CD restores it.

### What a flag declaration still holds

`flags.yaml` stays in the app repository. It says what a flag is: its name, kind, default off, owner, safety pattern, expiry, stages and maximum percentage. The service holds the stage state. The platform agent declares each flag with `PUT` after the release verifies the manifest. A `boolean` flag is a flag with the one stage "all users".

### Test users

The owner's words "yes agents can use a temp user" give the proof of one named user a real user on kore-nonprod. Owner-main read the words as these rules, and the owner can still correct the reading:

- One user for one proof, on kore-nonprod only. Production has none.
- The user has the least role that the proof needs.
- The password is random, and nobody prints, logs or commits it.
- The user has an end time.
- The proof deletes the user, also when the proof fails.
- A check finds a leftover user and removes it.
- The proof names the user by the first 12 characters of its `subject_ref` only. It never names the raw `sub`.
- No copy of the keycloak-admin Secret, no agent kubeconfig and no hand change on a cluster exist. Git and Argo CD make the user.

The `undercurrent-lead` lane owns the ticket and the writer that build this mechanism. This lane builds none of it. The service accepts a test-user audience entry only outside production, and only with an end time of one hour at most.

### Migration

A flag declares where it lives with `source: file` or `source: service`. The default is `file`.

A flag that lives in the service has no key in the state file. The service stores a flag whose source says `file` as a copy that does not serve. The copy answers no OFREP call, and the app still reads the file. The bump checklist refuses a release when a flag says `service` and the state file still holds its key. So the chart and the service never both answer.

The move is expand, then contract. The present flag files and the overlay `features:` map keep working until contract. The cockpit-availability release does not wait for the move.

- Expand: deploy the service behind a platform flag, `flag-service`, which requires `app-delivery`. Add the wrapper beside the file reader. New flags start with `source: service`.
- Contract, for each flag, in this order:
  1. Declare the flag with `source: file`. The service stores a copy that does not serve.
  2. Call `import` to copy the present value into the copy. Compare the copy with the file for one stage as a soak.
  3. In one release, change the declaration to `source: service` and remove the key from the state file. The service serves from this release on.
  4. A revert of that release restores the key, and the file answers again. The copy stays unchanged.
- At the end remove the mount and the file reader.
- `import` is a call of the `platform-agent` only. The service accepts it only for a flag with no history and with a copy that does not serve. It refuses it under any hold with `HOLD_FLAG`, `HOLD_APP` or `HOLD_ALL`. It takes a stage of 0 or 1 only, because a file holds an on or off value, and it refuses any other stage with `FIELD_INVALID`.
- Contract needs a restorable backup of the flag database.

A flag that gates the service is a platform flag in an overlay. It never moves into the service. The service evaluates no flag for itself.

The platform's own flags keep their overlay booleans and `harness flag activate`. Kore's own flags wait for the owner's decision. The plan lists it under What Stays Open.

### What stays

The four stages stay: one named user, one named group, a percentage of users, all users.

A stage lasts at least 24 hours and at most 7 days.

Refined 2026-12-19 ([A runtime proof from an agent sandbox proves each change and each activation stage, and a stage advances on it with no wait and no comparison](../../../decisions/0319-a-runtime-proof-from-an-agent-sandbox-proves-each-change-and-each-activation-stage-and-a-stage-advances-on-it-with-no-wait-and-no-comparison.md)): The 24-hour minimum and the refusal `STAGE_TOO_SHORT` end. The 7-day maximum stays.

Each stage needs its proof.

A refuted stage waits for a recorded retry. A failed read keeps the last good state for 15 minutes at most. A rejected read reads off at once. [How an app reads](#how-an-app-reads) says more. No customer identity appears in a public place. A canary that splits traffic stays refused.

## The lines that this ADR replaces

This ADR replaces these lines for app flags. Each ADR keeps its words for the flags it still covers.

- [An app is a service with a two-file record](../../../decisions/0166-an-app-is-a-service-with-a-two-file-record-in-kore-and-its-source-in-its-own-repository.md), a proposed ADR that this change edits in place:
  - The words "digests and flag state" in the cross-file rules and in the line on the revert of a release file.
  - The bullet that says the release file holds the on or off state.
- [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md):
  - The sentence "There is no runtime flag service."
  - The paragraph that says an app flag's state is a map in the app's record in git and that there is "only a file". It also replaces the sharper line that the first design of this pull request added.
  - The overlay `features:` map for platform flags stays.
- [An app declares its flags and the platform holds their state](0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md):
  - The bullet "Held by the platform", which says the state is one file that a pull request writes.
  - The bullet "Read at run time without a flag service".
  - The words "no runtime flag service" in the refines line and in the consequences.
  - The bullet that declares a flag and the bullets on a dark default, turn off first and expiry stay.
- [An app reads its own flag outcomes from the git record](0213-an-app-reads-its-own-flag-outcomes-from-the-git-record.md):
  - The lines "v1 has no run-time file" and "No outcome query service in v1".
  - The line "The record in git is the view" stays for boolean and platform flags until contract. The stage record of a staged flag lives in `stage_records`.
- [The platform turns an app flag on from evidence it collected itself](../../evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md):
  - The bullet "The delivery loop judges", for a staged flag. The service holds the state, and the platform agent posts the stage record.
  - The bullet "No flag service".
- [A live proof on kore-nonprod clears the same flag for kore-prod](../../evidence-activation/decisions/0268-a-live-proof-on-kore-nonprod-clears-the-same-flag-for-kore-prod.md) keeps its line that Argo CD carries every update. That line covers deployments and platform flags. It does not cover the state of a staged app flag.

The first design of this pull request proposed ADR 0283 and ADR 0286. This ADR withdraws both. They never reached `main`. The sharper line of ADR 0283 and the second ConfigMap key of ADR 0286 fall.

## Consequences

- A flag change is an API call that a person or an agent makes. It is no longer a git commit. A git revert no longer rolls a staged flag back. An undo or a `return` does.
- The history of a staged flag sits in tables. The tables are the only proof of past stages. So no real flag lives on kore-nonprod or kore-prod before the database has a restorable backup. It also needs one restore proof with equal row counts and an equal last row hash. The backups of the off-host target expire after 14 days, so the tables must be restorable before any real flag exists. `database-backups` is off today, and the nonprod target is a placeholder.
- The owner decides money only if the dump passes the free 10 GB or the 1 US dollar ceiling of [the off-host backup target decision](../../data-protection/decisions/0237-the-off-host-backup-target-is-a-cloudflare-r2-bucket-locked-for-13-days-and-expired-at-14.md).
- One more service runs in each cluster. It adds a JVM and a Postgres to a single node.
- Apps depend on the service for a change, and never for a read. An app that cannot reach the service keeps its answers for 15 minutes. Then the feature reads off.
- The judge no longer reads flag state files for staged flags. The judge still reads the declaration and the safety pattern.
- The decision to build costs engineering time and no money. A swap of the evaluator later needs no app change.
- The owner decides the charter text again. The charter of App flags changes in the same pull request. The context map and the principles files change only through their own review, in separate pull requests.
