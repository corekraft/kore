---
status: active
summary: Redrafted 2026-12-16 after the owner asked for an API and database tables. Kore builds a flag service, one app in each environment, that holds app flag state, stages, holds and history and answers through an API and OFREP. Fourteen steps, Step 0 to Step 13, build it, prove it in local and on kore-nonprod, and move the present flag files over by expand then contract. Items that need an owner answer stay off.
last-verified: 2026-12-19
---

# Flag Service Plan

## Purpose

Feature flagging is an actual service. An app flag turns a feature on for one named user, then a named group, then a percentage of users, then all users. The flag service holds the state of each flag, its stages, its holds and its history in database tables. An API creates, reads, changes and stages a flag, for agents and for people. Each stage records its proof, and the service refuses the next stage without that proof.

Owner-main read the owner's words as this target on the first pull request, which proposed state in a git file. The owner's words are:

> it should be api driven.. maybe even db tables like an actual service

The owner fixed the API. The tables are the starting design, and the build tests them. [Feature flagging is a service with an API and database tables](../../docs/domains/app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md) holds the decision.

Two issues set the earlier decisions. The first is [Decide how a feature activates for one user, a group, a percentage and all users, each stage on proof](https://github.com/corekraft/kore/issues/5698). The second is [Decide how Kore compares the users who have a change with the control group at each rollout stage](https://github.com/corekraft/kore/issues/5910). [The Owner Statements](#the-owner-statements) lists what each says and who said it.

The grilling ran twice. The first round used six domain answerers, three researchers, three advisor rounds and challenger rounds. The second round used seven answerers, two researchers, three advisors and one challenger. [How The Decisions Settled](#how-the-decisions-settled) lists each answer.

The plan delivers less than the target in four places. The owner sees them here.

- In version 1 the runtime proof decides stages 1 and 2. The hard rules and a manual check of platform traces record information. These stages have no comparison with the control group. The statistical comparison waits for a per-user platform source, which does not exist today. No step builds it, and What Stays Open lists it. Each stage advances on its runtime proof ([A runtime proof from an agent sandbox proves each change and each activation stage, and a stage advances on it with no wait and no comparison](../../docs/decisions/0319-a-runtime-proof-from-an-agent-sandbox-proves-each-change-and-each-activation-stage-and-a-stage-advances-on-it-with-no-wait-and-no-comparison.md)).
- Kore's own platform flags keep their overlay booleans and `harness flag activate`. No step moves them. The target names Kore itself, so the owner decides whether this deferral stands.
- No real flag lives on kore-nonprod before a restorable backup of the flag database exists. `database-backups` is off today.
- The service has no standby. One Postgres instance holds the tables, as the golden path gives it.

## Words

The terms are in the [App flags glossary](../../docs/domains/app-flags/GLOSSARY.md) and the [Evidence and activation glossary](../../docs/domains/evidence-activation/GLOSSARY.md). These are App flags terms:

- flag service, flag state, flag revision
- staged flag, activation stage, audience, named user, named group, percentage bucket, targeting key
- hold, hold ceiling, return, restore, undo, change row, open notice, stage clock
- test user and source marker

Stage record, treated users and control group are Evidence and activation terms.

"Flag owner role" means the lane or role that the `owner` field of `flags.yaml` names. "The owner" means the human who keeps money and the charter. "The owner-items issue" means the GitHub issue [Lane run: owner items](https://github.com/corekraft/kore/issues/1923). "Platform evidence" means the series, logs and traces that the platform collects. An app never reports them.

These terms have one place each. Other text points to that place and does not copy it.

- **The return rule** is in the ADR [A staged flag advances only on a stage record and a return needs a return record](../../docs/domains/evidence-activation/decisions/0288-a-staged-flag-advances-only-on-a-stage-record-and-a-return-needs-a-return-record.md#the-return-rule).
- **`hold all` and Part B** are in [the hold ADR](../../docs/domains/factory/decisions/0289-a-hold-stops-a-staged-flag-s-advance-and-hold-all-lets-an-agent-turn-a-feature-off-and-back-on-up-to-its-start-stage.md#part-b-of-hold-all).
- **The service shape, the roles and the tables** are in the ADR [Feature flagging is a service with an API and database tables](../../docs/domains/app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md).
- **The owner statements** are in [The Owner Statements](#the-owner-statements).
- **owner-main** is the session of the owner's main work. **owner-relay** is the session that relays the owner's answers. Each speaks for the owner. Neither is the owner.

## Who Uses It

- **An app owner** is the flag owner role of an app. They declare a flag in `flags.yaml`. They hold or resume the rollout of their own app, and they return it. They do not advance a stage.
- **A platform agent** is the only caller that advances a flag. It declares each flag after a release verifies the manifest. It posts the stage record and names the audience. It starts the next stage on its own after a confirmed record of the stage before, while no hold stands.
- **A lane agent** holds, returns, retries and restores a flag as the flag owner role. It never advances.
- **An operator** is a person, and the owner is one. An operator reads, returns, holds, resumes and restores through the `flag app` commands of the harness or a plain HTTP client.
- **An app** asks the service for one flag and one user through OFREP. It never changes a flag.
- **A person who signs in to an app** sees the feature only when the audience of the stage includes them. They take no action.
- **The owner** keeps money and the charter. The owner stops every stage advance with an untagged `hold all` comment on the owner-items issue. The code `standingHoldOf` reads that comment.

## Build Or Run

One brief compared building the service with running an open-source flag server. The proof gate is a build in every path. No server holds stage order, a proof gate, history and a hold ceiling in one place.

| Choice                 | What it gives                                      | Why it does not fit                                                                               |
| ---------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Unleash                | API, tables, change requests                       | The approval gate and role-based access sit in a paid tier. That is money.                        |
| Flagsmith, GrowthBook  | API, tables                                        | The audit log, roles and single sign-on sit in a paid tier. That is money.                        |
| Flipt v2               | An API over a git store                            | The state is a git store again. It has no proof gate.                                             |
| Flipt v1               | API, tables                                        | It has no stage, no hold and no history of why.                                                   |
| flagd, Go Feature Flag | OFREP or flagd evaluation                          | They only read. They have no write API.                                                           |
| Build                  | One Kotlin app with its own CloudNativePG Postgres | It costs engineering time. It serves OFREP, so a later swap of the evaluator needs no app change. |

A plug-in, a fork or a proxy counts as a build. A choice that costs money or opens an account is money, and the owner decides it. The brief found none that costs nothing and holds the gate. The challenger tested the difference between build and run, and [How The Decisions Settled](#how-the-decisions-settled) records the route.

The build exception is a sentence of [Feature flagging is a service with an API and database tables](../../docs/domains/app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md#build-not-run). It is not a principles sentence, so this plan edits no principles file.

## Rules For Every Step

- Nothing in git names a person. Nothing in a table, log, trace or URL holds a raw user identifier. The service keeps a keyed hash of it.
- A caller with no targeting key reads off for stages 1 to 3.
- An app keeps the last good answer for 15 minutes at most. After that, and before its first good answer, a flag reads off. Every flag defaults to off in code.
- No app holds a git credential or a cluster credential for flag state. A call to the service changes state.
- Each write takes an `Idempotency-Key` and a `reason`. A write with no reason gives `REASON_REQUIRED`. A stage change takes a `base_revision`. Each refusal has a code and never gives status 200.
- Proof comes from platform evidence. A series that an app reports about itself is diagnostic. It can stop a stage. It never advances one.
- A comparison never makes a stage wait. It records information.
- No code that turns an app flag on ships before the decision package of Step 0 merges.
- The service ships behind the platform flag `flag-service`, which requires `app-delivery`. The flag stays off until a live run proves the step. The service evaluates no flag for itself.
- No step creates a standing account. No step copies the keycloak-admin Secret, hands an agent a kubeconfig or changes a cluster by hand. The test user rules in [The Test User](#the-test-user) apply.
- Tests come first. Each step names the tests that show it works.
- These items stay off until the owner answers:
  - A production named user.
  - Any production step.
  - Kore's own flags.
  - Step 11, the live check on kore-nonprod.

## The Test User

The owner's words are "yes agents can use a temp user". Owner-main read the words as these rules for a live proof of one named user, and the owner can still correct the reading:

- It exists on kore-nonprod only. Production has none.
- It serves one proof and has the least role that the proof needs.
- Its password is random. Nobody prints, logs or commits it.
- It has an end time of one hour at most.
- The proof deletes it, also when the proof fails.
- A check finds a leftover user and removes it.
- The proof names the user by the first 12 characters of its `subject_ref`. It never names the raw `sub`.
- Git and Argo CD make the user. No agent copies the keycloak-admin Secret or holds a kubeconfig.

`undercurrent-lead` owns the ticket and the writer that build this mechanism. This plan builds none of it. Step 11 uses the user for the live proof. The service refuses a test-user audience entry in production with `TEST_USER_IN_PROD`.

## Steps

### Step 0: Decide And Prove The Stack

After this step the decisions are on `main`. A later writer can build from them. No open choice that only the owner can settle blocks that writer.

The grilling settled these decisions. They land as one documentation pull request. The pull request body carries the verdict of a challenger on a different model. It names the model and the date.

The proof of concept code stays in a scratch folder that git ignores. This repository holds only its results.

- [x] Proof of concept A: one flag is on for one named user and off for every other user.
- [x] Proof of concept B: the same flag when the source is missing, broken, or deleted after a good load.
- [x] Proof of concept C: the Java OFREP provider 0.0.2 with the Java SDK 1.23.0. The provider keeps no last good answer. A cold start and a stopped service both give off. A wrapper of about 45 lines keeps the last good answer.
- [x] Record the glossary terms in App flags and Evidence and activation.
- [ ] Merge the ADR package. It has one new ADR, [Feature flagging is a service with an API and database tables](../../docs/domains/app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md). It also has the rewritten ADRs 0284 to 0290. Dated refinements point the accepted ADRs 0077, 0169, 0173, 0174, 0188, 0213, 0268 and 0242 to the new ADR.
- [x] Record the two principles questions in the principles review, and edit no principles file:
  - The 15 minute last good answer is an exception. The rule is in [Fail closed](../../docs/principles/platform/fail-closed.md): "The feature stays off for a user when Kore cannot read its activation state". The new ADR names it, as that principle allows. If the review refuses the reading, the sentence changes through the review. That needs the owner's yes.
  - "Kore coordinates upstream tools and does not build them again" is no principles sentence. It sits in ADR 0002, the CLI ADR and `classification.yaml`, and all speak of the CLI and infrastructure tools.
- [ ] If the judge cannot merge the package as one pull request, split it by this order. Merge the parts on the same day.
- [x] Name one real Undercurrent feature and its flag. Step 7 uses that flag. Write its name in Step 7 of this plan.
- [x] Check the Flyway and Spring licences and the versions and dates of the pins. Record the result in the first issue.

Done when:

- The decision package is on `main`.
- Each open check has a comment with its answer on the first issue.
- The plan has no item that waits for the owner. The exceptions are the items that Rules For Every Step lists as off and the items of What Stays Open.
- Step 7 names the flag that Step 0 chose.

### Step 1: Local Pre-Checks

After this step the lane has checked two facts. A later step relies on them.

- [ ] Check on a local Keycloak that the `sub` of a user equals the identifier that the test-user code reads. The check prints only equal or different. It prints no `sub` and no name of the user.
- [ ] Check that the pinned Java OFREP provider reaches `/ofrep/v1` of a local service stub with a static key header. It must handle a 404, a 401 and a 503.
- [ ] Check that the BFF can send the `sub` as the targeting key and no other field.

Done when: each check has a comment with its command and output on the first issue.

### Step 2: Local Platform Prerequisites

After this step the local cluster can run a BFF, and the service has a record.

The database claim comes in Step 10. See [The flag service claims its database in Step 10, once a restore proof exists](../../docs/domains/app-flags/decisions/0463-the-flag-service-claims-its-database-in-step-10-once-a-restore-proof-exists.md).

- [ ] Turn on `golden-path-databases` and `app-delivery` in local only. Both are off today.
- [ ] Add the service record `infra/environments/local/records/flag-service.yaml` with its owner and its negative test for each field.
- [ ] Add a render test for a BFF with `components: { bff: {} }` and no frontend.
- [ ] Add admission for the Kore repository as the signer of the image.
- [ ] Add the platform flag `flag-service`, which requires `app-delivery`, like `shadow-migration`. It stays off.
- [ ] Add a local realm fixture with the clients `flags-platform-agent`, `flags-lane-agent`, `flags-hold-mirror` and `flags-cli` and the group `platform-operators`. The run makes its user and deletes it in the same run.

Done when: tests show the render, the admission and the flag. The local cluster reaches a BFF that serves `/health`.

### Step 3: The Tables

After this step the six tables exist with their rules.

- [ ] Write the Flyway migration for `flags`, `audiences`, `stage_records`, `holds`, `hold_ceilings` and `changes`. One schema, owned by the service alone.
- [ ] Add the trigger that refuses UPDATE, DELETE and TRUNCATE on `changes` and `stage_records`.
- [ ] Add the global hash chain over `changes` with `pg_advisory_xact_lock`.
- [ ] Store `subject_ref` as a full HMAC-SHA-256 (bytea) in `audiences` only. `changes` and `stage_records` hold no `subject_ref`.
- [ ] Record the exception in the ADR: until `database-role-split` is on, the owner role can drop the trigger.

Done when:

- A test shows that an UPDATE, a DELETE and a TRUNCATE on `changes` fail.
- A test breaks the chain by a direct write and shows that the chain check finds it.
- A test shows that two writers in parallel keep one chain.
- A test shows that no table other than `audiences` holds a subject.

### Step 4: The Service Core

After this step the service declares, reads, changes and refuses, and it writes who, when, why and the proof.

- [ ] Build the service as one Kotlin BFF at `apps/flagger`. The routes are under `/api/v1`.
- [ ] Add the calls `PUT /apps/{app}/flags/{flag}`, the two reads, `POST .../stage-records`, `PUT .../audience`, `POST .../advance`, `POST .../return` and `GET .../history`.
- [ ] Add `roles.yaml` and the role check. The service refuses a call with no row. A header never grants a role.
- [ ] Add the idempotency key with the stored `request_hash`, the `Idempotent-Replayed` header and `IDEMPOTENCY_CONFLICT`.
- [ ] Add `base_revision` and `REVISION_MISMATCH`.
- [ ] Add the `advance` refusals in the order of the ADR, with the codes of the ADR.
- [ ] Add `RETURN_NOT_BACK` for a `return` whose `to_stage` or percentage is not lower.
- [ ] Add the role table of the ADR to `roles.yaml`. It is the only role list.
- [ ] Refuse a record whose verdict differs from its cited runtime proof. Add the shared vectors file that tests the recorded information of the three hard rules. The vectors decide no verdict. The service and the harness both run it.
- [ ] Return `clock_starts_at` and `read_lag_seconds` (30) on each read.
- [ ] Store a flag with `source: file` as a copy that does not serve and answers no OFREP call.
- [ ] Keep two app keys valid during a rotation. Remove an app key and an agent client when the app or the role retires. A test shows the removal.

Done when:

- A test shows each refusal code of `advance`, one by one, in order.
- A test shows that `return` with a `to_stage` at or above the current stage gives `RETURN_NOT_BACK`.
- A test shows that no log, trace or access log of the service holds a raw subject.
- A test shows that the same key and body replay the stored result and that another body gives 409.
- A test shows that `return` to 0 turns a flag off and writes a row with a reason.
- A test shows that a refusal never gives status 200.
- A test shows that the service stores no raw `sub`.
- An agent, told to "read the flag, then count from `clock_starts_at`", does so in a test.

### Step 5: The Hold Mirror

After this step the owner's `hold all` reaches the service.

- [ ] Add the harness command `flag app hold-sync`. It calls `standingHoldOf` in `tools/harness/src/decision/owner-stop.ts` and never `ownerStopOf`. It writes `PUT /api/v1/hold-all` at most once each minute.
- [ ] Add `PUT /hold-all` for the role `hold-mirror` only.
- [ ] Run `flag app hold-sync` every minute on the host as a loop of the harness. It uses the client `flags-hold-mirror`. A test shows that `checked_at` stays under 5 minutes during a run, and that a stopped loop gives `HOLD_UNKNOWN` after 5 minutes.
- [ ] Refuse every change that raises a stage when `checked_at` is older than 5 minutes or no row exists. The code is `HOLD_UNKNOWN`. `return` stays allowed.
- [ ] Write the `hold_ceilings` rows in the transaction that first accepts a standing row with a new `since`.

Done when:

- A test shows that `hold all` refuses `advance` with `loop-owner-stop` off.
- A test shows that a stale row gives `HOLD_UNKNOWN` and that `return` still works.
- A test shows that `flag app resume <flag>` never changes the owner-items issue.
- A test shows the ceiling for a flag at stage 2 and for a flag that was off.

### Step 6: OFREP And The App Wrapper

After this step an app reads a flag through OFREP and survives a stopped service for 15 minutes.

- [ ] Add `POST /ofrep/v1/evaluate/flags/{key}` for the role `app`, own flags only, in-cluster only. The chart routes only `/api`.
- [ ] Evaluate the user rule: a named user, a named group, a percentage bucket and all users.
- [ ] Add the wrapper to the golden-path BFF template with exact pins `dev.openfeature:sdk` 1.23.0 and the `ofrep` provider 0.0.2.
- [ ] Build the wrapper to [the 15 minute ADR](../../docs/domains/app-flags/decisions/0285-an-app-keeps-the-last-good-flag-answer-for-15-minutes-and-reads-off-before-its-first-answer.md). It uses memory only and refreshes every 10 seconds. The timeouts are 300 and 500 milliseconds. A breaker opens after 3 failures. The map holds 10 000 entries, and the wrapper has its own health state.
- [ ] Log `trace_id` only. No log, trace or metric holds the targeting key.

Done when:

- A test shows the answer for a stopped service, a slow service, a wrong key, a cold start, an unknown flag and a type mismatch.
- A test shows that a 400, 401, 403 and 404 answer read off at once and drop the stored answer.
- A test shows that a last good answer ends after 15 minutes.
- A test shows that a read of a known pair makes no network call on the request path. A test shows that the first read of a new pair makes one call, as ADR 0285 says.
- A test shows that no log line holds the targeting key.

### Step 7: One Flag On For One Named User, In Local

After this step an agent sets the local state of one new Undercurrent flag through the API. One named user then sees the feature in the local cluster. Every other user and every anonymous caller still sees it off. Step 0 chooses the flag, and this step names it here when Step 0 ends. It is not `undercurrent.cockpit-screen`.

The flag is `undercurrent.cockpit-look-first-title`. It is new and defaults off. The feature is [feat(undercurrent): set the title apart from the sentence in the look-first line](https://github.com/corekraft/kore/issues/5901). A signed-in user sees the title of an idea or step in its own style, apart from the state word in the look-first line. The text of that ticket must name this flag when the ticket starts.

The interim route of the comment of owner-main of 2026-12-16 stays as it is. This plan changes nothing in that route. The decider turns on the boolean flag of the issue below in kore-nonprod through a pull request that a judge merges:

- [test(undercurrent): show the own plan of Undercurrent on the screen from a real snapshot](https://github.com/corekraft/kore/issues/5789)

- [ ] Add the `staged` rollout kind to the flags manifest, and the field `source`. The kind `canary` stays refused.
- [ ] Make the Undercurrent feature that Step 0 names read the flag through the BFF wrapper. Undercurrent is another repository, so the feature needs a template change and a lock bump.
- [ ] Before the live run, decide how the local service gets its database. See [The flag service claims its database in Step 10, once a restore proof exists](../../docs/domains/app-flags/decisions/0463-the-flag-service-claims-its-database-in-step-10-once-a-restore-proof-exists.md).
- [ ] Follow this order:
  1. Post the stage 0 record.
  2. Put the named user in the audience.
  3. Run the live proof in local with the in-memory provider.
  4. Post the live-run record. It is a stage 0 record with the source live-run. Post it after the baseline record, so that it is the newest.
  5. Call `advance` to stage 1.
  6. Run the live proof in local again, now with the service.
- [ ] At stage 0 the service answers off for every user, the named user included. The live run before stage 1 therefore does not read the flag from the service. It starts the app in local with the OpenFeature in-memory provider, with the flag on for the first user and off for the second user. After the advance to stage 1, a second run reads the service. It shows the flag on for the named user and off for the other user.
- [ ] Run the live proof in local with two users that the run makes in a throwaway realm. The run deletes both in the same run.

Done when:

- A local run shows the flag on for the named user, off for a second user and off for an anonymous caller.
- A test shows that stopping the service keeps the feature on for the named user for the time of the wrapper, then off.
- A test shows that the service refuses `advance` from stage 0 to stage 1 with no live-run record.
- A test shows that a named user in the audience reads off at stage 0, also after a return to 0.

A local proof clears this step for local only. It does not clear kore-nonprod or kore-prod.

### Step 8: Hold, Resume, Retry, Undo And Restore

After this step an app owner can hold the rollout of their own app. An agent can undo a change and restore a feature during `hold all`. The owner can stop all stage advances.

- [ ] Add `POST /holds`, `DELETE /holds/{id}`, `retry`, `undo` and `restore`.
- [ ] Add `POST /apps/{app}/flags/{flag}/import` and `DELETE /subjects/{subject_ref}`, the purge of one subject. Step 12 uses `import`.
- [ ] Add the harness commands `flag app hold`, `resume`, `retry`, `return`, `undo`, `restore` and `status`. Each calls the service.
- [ ] Add the harness commands `flag app declare`, `flag app stage-record`, `flag app audience` and `flag app advance`. Each is a thin client of one API call and decides nothing. The service enforces the role, the order, the proof and the hold, never the command. Each command takes a reason and an `Idempotency-Key`, and a stage change also takes `base_revision`. `audience` reads the user reference from stdin, never from an argument, and prints only the keyed reference. A refusal prints the service code and exits non-zero.
- [ ] Follow the role table of [the flag service decision](../../docs/domains/app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md#who-may-call) for the release of a hold. A lane agent releases only a hold that a lane agent placed. Only an operator releases the hold of an operator. Only the owner's comment ends `hold all`.
- [ ] Build the `restore` refusals with the codes of [Refusal codes](../../docs/domains/app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md#refusal-codes) in ADR 0291, with the ceiling check and the digest check.
- [ ] Build `undo` with its five refusals in [Refusal codes](../../docs/domains/app-flags/decisions/0291-feature-flagging-is-a-service-with-an-api-and-database-tables.md#refusal-codes) in ADR 0291. An undo that raises exposure works only while `hold all` stands, and then it gets the `restore` checks.
- [ ] Add the view of open notices and a notify-only alert for a notice open longer than 1 hour.
- [ ] Add the "would return" line and write the later brief for an enforcing return, as the return rule says.
- [ ] Do not count time under `hold all` toward the 7 day limit.

Done when:

- A test shows that each hold code stops `advance`.
- A test shows that, under `hold all`, an agent turns a flag off, steps it back and restores it up to its ceiling.
- A test shows that a restore past the ceiling gives `HOLD_ALL_ABOVE_CEILING`.
- A test shows that `hold all` refuses `declare`, `advance`, `retry`, `import` and each audience change that raises exposure, a larger percentage included.
- A test shows that `restore` stops at the stored stage and the stored percentage.
- A test shows that an agent cannot turn on a flag that was off when the hold began.
- A test shows that each change writes who, when and why.
- A test shows that `undo` adds a row and deletes nothing.
- A test covers each part of the return rule, including `return --to 0`.

### Step 9: Group And Percentage Stages, Stage Records And The Comparison

After this step the service supports all four stages, and each stage advances on its runtime proof.

[A runtime proof from an agent sandbox proves each change and each activation stage, and a stage advances on it with no wait and no comparison](../../docs/decisions/0319-a-runtime-proof-from-an-agent-sandbox-proves-each-change-and-each-activation-stage-and-a-stage-advances-on-it-with-no-wait-and-no-comparison.md) refines this step. The verdict of a stage comes from its runtime proof. The hard rules, the sample ratio check, the manual check and the statistical test record information and do not decide the verdict. The 24-hour minimum ends, and stage 4 does not wait for a per-user platform source. A ticket rewrites the open items of this step.

- [ ] Add the audience kinds group and percentage. A named group member lasts 30 days at most.
- [ ] Hash the bucket from the flag key and the raw targeting key in memory only. Add the shared vectors file for the bucket hash. A change of the hash runs the old and the new hash on the vectors. A moved bucket fails the change unless an ADR accepts it.
- [ ] Add the list of stages and the maximum percentage to the flags manifest and its parser. A test refuses a manifest with fewer than four stages for a staged flag.
- [ ] Write the stage record as in the stage-record ADR. It holds the stage, the digest, the verdict, the source, the reference and the counts. The source of the verdict is the runtime proof, and the counts are information only. The counts are of treated and control users, and of bad users in each. The reference names the evidence, for example a run name or an issue, and it holds counts and no identity. A new digest makes the earlier records of the flag invalid.
- [ ] Write the stage 0 record in the same form. Step 7 posts the first one by hand.
- [ ] The read call lists no audience and no percentage. The platform agent gives the four counts of a stage record from its own platform evidence. The service keeps no per-user evaluation log.
- [ ] Apply the three hard rules at any size. Each rule records its result as information. A failed first or third rule records the failure. The second rule, no data, records no data. It does not wait.
- [ ] From the percentage stage on, check the sample ratio with an exact binomial test at alpha 0.001. The test is two-sided. It records a p value at or below alpha as information and decides no verdict. It needs at least 8 expected users in each group.
- [ ] Record the manual check of stages 1 and 2 as information. The verdict of these stages comes from their runtime proof. An agent reads the platform traces of every treated user and writes "0 bad of n" in the record.
- [ ] The statistical test for the percentage stage records information only. It runs once a per-user platform source exists. It decides no verdict and holds no stage. The starting values are alpha 0.05 and these tests:
  - A one-sided sequential test from 30 treated and 30 control users.
  - A Fisher exact test from 5 treated users.
  - The manual check below 5 treated users.
- [ ] A stage lasts at most 7 days ([A runtime proof from an agent sandbox proves each change and each activation stage, and a stage advances on it with no wait and no comparison](../../docs/decisions/0319-a-runtime-proof-from-an-agent-sandbox-proves-each-change-and-each-activation-stage-and-a-stage-advances-on-it-with-no-wait-and-no-comparison.md) ends the 24-hour minimum). At 7 days or more of counted time, advance refuses with `STAGE_TOO_LONG`, and the platform agent opens a ticket for the flag owner role.
- [ ] The platform agent comments the verdict and the record id on the rollout ticket. A ledger event `flag.stage-changed` points to the change row and holds nothing else.
  - The harness command writes this event, and the service does not. No code reads the event to decide anything. The changes table is the one record of a stage.
  - The event id derives from the change row id. `return`, `undo` and `restore` write the event the same way.
  - When the command stops after the service call and before the write, the event is lost. A later write from the history can restore it. A test shows this.
  - A change made by a plain HTTP client writes no event.
- [ ] An agent of Evidence and activation files one capability request against Telemetry for the per-user platform source, as What Stays Open says.
  - [Capability request: a per-user platform source of measures for the treated and control comparison of staged app flags](https://github.com/corekraft/kore/issues/6155)

Done when:

- A test runs the vectors for each stage.
- A test shows that raising the percentage from 1 to 10, 50 and 100 drops no user.
- A test shows that a stage with one runtime proof record advances at once.
- A test shows that a stage with no runtime proof record does not advance.
- A test shows that a stage advances on its runtime proof, and that no comparison holds it.
- A test shows that a refuted runtime proof opens one open notice and writes no return record.
- Step 9 holds a link to the capability request against Telemetry. The link text is the title of the request.
- A test shows that the sequential rule and the Fisher rule record information and hold no stage.

### Step 10: The Service On kore-nonprod, With Backup And A Restore Proof

After this step the service runs on kore-nonprod and its tables survive a loss.

- [ ] Declare the Keycloak clients and the API key of the service for kore-nonprod through Identity in git. Argo CD applies them. No agent creates them by hand.
- [ ] Point the loop of `flag app hold-sync` at the service on kore-nonprod. The loop runs on the host `kore-agent-runner`.
- [ ] Turn on the platform flag `flag-service` on kore-nonprod only through `harness flag activate`, after a recorded live-run outcome.
- [ ] Move the service record to `infra/services/flag-service.yaml`. Before the move, a read-back shows the hold on kore-nonprod and on kore-prod. A running environment holds a new record back only after its next platform update.
- [ ] Add the claim `flag-service-db` to the service record `infra/services/flag-service.yaml`, with `Retain` and `backup: true`. The ticket is [feat(flag-service): the service record claims its database with backup on, with a restore proof](https://github.com/corekraft/kore/issues/9565).
- [ ] Turn on `database-backups` for the flag database and point it at a real target. The present target is the placeholder `https://s3.example.com`.
- [ ] Run one restore drill on kore-nonprod right after the backup turns on, through git and a Job. The drill needs no kubeconfig and no hand step. The row counts and the last `row_hash` must be equal before and after. A drill in local does not cover nonprod.
- [ ] Keep the dump within the free 10 GB of the account and the owner's ceiling of 1 US dollar each month for the bucket. Ask the owner only if the dump passes either.
- [ ] Do not wait for `database-role-split`.

Done when: a restore proof on kore-nonprod shows equal row counts and an equal last `row_hash`. No real flag lives on kore-nonprod before this proof. The flag service holds no data that a person needs in nonprod until the operator records this outcome.

### Step 11: Nonprod Live Proof With A Test User

After this step a signed-in test user sees a feature on kore-nonprod that the service turned on for that user. No other user sees it.

- [ ] Wait for the test user mechanism of `undercurrent-lead`. This plan builds none of it.
- [ ] Run the live proof with a test user, under [The Test User](#the-test-user). It is a live check on kore-nonprod. It goes through owner-relay, and the run takes the lease in `~/lanes/SPLIT.md` first. The proof names the user by the first 12 characters of its `subject_ref`.
- [ ] Record the proof as a stage record with the source `live-run`. The service accepts it for stage 1 on kore-nonprod only.

Done when:

- The live proof shows the flag on for the test user and off for a second user.
- The proof deletes the test user, also after a failed proof, and the leftover check finds none.
- A test shows that the service refuses a test-user audience entry in production.
- A live run on kore-nonprod alone does not clear any production stage.

### Step 12: Move The Present Files, Expand Then Contract

After this step each flag that lives in a file moves to the service, one flag at a time. No outage follows. The cockpit-availability release does not change.

The one real file is `infra/environments/nonprod/flags/undercurrent.json`, which holds `undercurrent.cockpit-screen`. The present files work until the contract step. The cockpit-availability release does not wait for this step.

- [ ] Expand: declare the flag with `source: file`. The service stores a copy that does not serve.
- [ ] Call `import` to copy the present value into the copy. Only the platform agent calls it, only for a flag with no history, and no hold stands. Compare the copy with the file for one stage.
- [ ] In one release, set `source: service` in `flags.yaml` and remove the key from the state file. The bump checklist refuses a release when a `service` flag still has a key in the state file. A revert of the release brings the file back.
- [ ] Contract: after the last flag moves, remove the mount and the file reader.
- [ ] Keep the overlay booleans and `harness flag activate` for platform flags. Kore's own flags stay off.

Done when:

- A test shows that a flag with `source: file` keeps working with no change.
- A test shows that a `file` flag stored in the service answers no OFREP call.
- A test shows that the service refuses `import` under a hold and for a flag with history.
- A test shows that the bump checklist refuses a release for a `service` flag with a key in the state file.
- Undercurrent reads one flag from the file and one from the service in the same pod, with no restart.
- A restorable backup exists before the contract step.

### Step 13: The Cockpit Reads The Service

After this step Undercurrent shows each stage and its proof, and no second source of truth exists.

- [ ] Add the activation source that reads the service read call and the history call. It sits behind the activation interface of the [Undercurrent Cockpit Plan](24-undercurrent-cockpit.md).
- [ ] Wait for the decision [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../../docs/decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md) to merge. This step needs it.

Done when: the cockpit shows the stage of the first staged flag, and the screen reads the same calls as the platform agent.

### Follow-ups for other charters

These lines still say that the platform holds app flag state in git or that a mount delivers it. They stay true for a flag with `source: file` until its contract step. Each owner domain changes its line after Step 12. A ticket follows after the merge.

- `docs/domains/evidence-activation/CHARTER.md`, the line that App flags holds an app's flag state in git.
- `docs/domains/app-release/CHARTER.md`, the lines on the flag mount.
- `docs/domains/golden-path/CHARTER.md` and `CAPABILITIES.md`, the lines on the flag mount.
- `docs/domains/app-flags/CAPABILITIES.md`, the `decided-by` list of `app-flag-staging`, which still omits ADRs 0287 to 0290.

### Not Planned

These items have no step. Each needs the owner.

- Kore's own flags. No agent builds anything before the owner decides the deferral in Purpose.
- Any production account, any production step and the production named user.
- The context-map row. A separate pull request through the principles review carries it.

## What Stays Open

Each item below says what version 1 does until someone answers it, or which step settles it. An item that holds back part of a step names that part. Step 0 waits for no item.

- **The charter text.** The charter drops the line "No network flag service". The owner accepted the earlier text, so the owner decides again. Owner-main asks for the yes.
- **The proof gate checks form only.** The service checks that a confirmed record exists, its form and its verdict. It cannot check that the counts are true. The platform agent owns that.
- **A return reaches an app late.** A return can take up to 15 minutes to reach an app that cannot reach the service. The stage clock does not cover that case.
- **Bad or missing data.** The rule of owner-main says that bad or missing data keeps the last good state. A rejected read reads off at once. This covers a 400, 401, 403 or 404 answer, a type mismatch and a missing key. A failed read keeps the last good state for 15 minutes. The owner decides whether this stays.
- **The reading of Part B.** Owner-main read "yes agents can turn feature back on and off" as the rule in the hold ADR. The ADR also says that `restore` needs no new proof and no new clock while the digest stays the same. The owner can correct the reading.
- **The fail-closed sentence.** If the principles review refuses the named exception, the sentence of [Fail closed](../../docs/principles/platform/fail-closed.md) changes through that review.
- **A Keycloak client.** A client in our own realm is not an account in the sense of [The owner keeps only money](../../docs/decisions/0222-the-owner-keeps-only-money.md). This is the reading of an advisor, and the lead and the owner can still correct it.
- **Backup money.** Step 10 asks only if the dump passes the free 10 GB or the ceiling.
- **The live check on kore-nonprod.** Step 11 stays off until the owner answers, as Rules For Every Step says.
- **The production named user.** A production sign-in account is money or an account. The owner decides. This item holds back Step 11 for production and nothing else.
- **Kore itself.** Does the deferral of Kore's own flags satisfy the target? The owner decides.
- **The return time.** What follows when the platform agent does not return a refuted stage within the time that the return rule sets? A refuted runtime proof opens one open notice and writes no return record. The owner decides whether a stronger action follows. This item holds back no step.
- **The comparison anomaly.** A comparison anomaly records information, decides no verdict and holds no stage. Does an anomaly of the statistical test open a return notice? Version 1 gives it no path. The owner decides. This item holds back no step.
- **The ticket for the answers.** Which ticket holds the answers to the questions of the second issue: that issue or the rollout ticket of the flag? Version 1 comments each verdict on the rollout ticket. The owner decides. This item holds back no step.
- **The per-user platform source.** The lane proposes Telemetry as the build domain, because its charter owns the log and trace pipeline. The Telemetry request stays dormant, as a separate pull request through the principles review.
  - An agent of Evidence and activation files one capability request against Telemetry in Step 9. That request blocks the statistical test of Step 9.
  - Telemetry is dormant, so the request has no lane until the owner ranks Telemetry or the request. The owner also decides any cost or paid service.
  - Version 1 default: no step builds the source. Each stage rests on its runtime proof.
- **The hold mirror limit.** The mirror could clear the `hold all` row. Version 1 accepts the limit and the service answers `HOLD_UNKNOWN` when the mirror is silent.
- **A stage that nobody advances.** A stage that nobody tries to advance gives no refusal, so it opens no ticket.
- **The trigger until the role split.** Until `database-role-split` is on, the owner role can drop the trigger on `changes`. The hash chain shows it.
- **The lane proof.** The service proves the client and its role, from the token. The caller only states the lane or session name, and the service stores it as stated.
- **The flag owner role of a hosted app.** The brief of the app names it.
- **Cost.** A stage takes the time of its runtime proof. No minimum time applies.
- **Subject identifiers.** Anyone with realm access can map a subject identifier to a person. A named user leaves the service at the end time or at once by an explicit purge.
- **Versions.** OFREP is before 1.0. The Java provider is 0.0.2. The pins and the contract tests in Step 6 limit the risk.

## How The Decisions Settled

The domain answerers answered each question, and an advisor on Sonnet 5.5 decided each choice that the evidence did not settle. A challenger on Haiku 5.5 tested the decision that is hard to reverse. The answers and the proof of concept commands with their output sit in the notes of the lane, outside git. The advisors decided the starting values that this plan marks. The owner did not.

### The Owner Statements

Each comment of the first issue starts with a sender line. The lists below name the sender of each statement. A statement of owner-main or owner-relay is not a statement that the owner wrote.

Statements in the issues:

- The first issue, comments with the intent of 2026-12-14 and 2026-12-15, sender principles review session of the owner's Mac. They set the target. The second comment says that `hold all` does not cover the hold of an app owner.
- The first issue, comment of 2026-12-16, sender owner-main. It sets the interim route for the cockpit proof.
- The first issue, body of 2026-12-14. It names the flag activation service as the next app to build.
- The second issue, body of 2026-12-16, sender principles review session of the owner's Mac. It sets the target for the comparison.

Statements through sessions. [A comment on the first issue](https://github.com/corekraft/kore/issues/5698#issuecomment-7785090779) records the first group:

- owner-main, 2026-12-16: it confirmed `hold all` Part A.
- owner-relay, 2026-12-16: a user that one local run makes in a throwaway realm and deletes in the same run is not a standing account.

Statements on the pull request, relayed by owner-relay on 2026-12-16 after the first design:

- The owner's feedback on the first pull request: "it should be api driven.. maybe even db tables like an actual service". The owner did not say yes to that pull request.
- The owner's later answers: "yes agents can turn feature back on and off" and "yes agents can use a temp user". Owner-main read them as the Part B rule and the test user rules above. The owner can still correct the reading.

No session answered another question for the owner. The advisor decisions are not decisions of the owner.

| Question                                         | Settled                                                                                                                                                                                             |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who uses the service                             | The app owner, the platform agent, the lane agent, the operator, the app, the signed-in user and the owner. See Who Uses It.                                                                        |
| New app or part of App flags                     | A new app, `flag-service`, in the Kore repository. App flags owns it, Data services its claim, Database change safety its migrations, Data protection its backup and Golden-path app kit the shape. |
| Build or run                                     | Build. See Build Or Run.                                                                                                                                                                            |
| Where the state lives and who writes it          | In six tables of the service. The platform agent advances. The roles are in the ADR.                                                                                                                |
| How an app knows the user, group and bucket      | The sign-in subject is the targeting key. The service keeps a keyed hash and uses the raw key in memory only.                                                                                       |
| How an app reads a flag                          | OpenFeature with OFREP and a wrapper that keeps the last good answer for 15 minutes.                                                                                                                |
| What each stage records and who reads it         | The stage record holds counts and sits in a table. The service reads it and refuses an advance without it.                                                                                          |
| How treated users compare with the control group | By user, on platform evidence, once a per-user source exists. The comparison records information. Each stage advances on its runtime proof.                                                         |
| How an app owner stops a rollout                 | Anyone may place a hold. A lane agent releases only a hold that a lane agent placed. Only an operator releases the hold of an operator. Only the owner's comment ends `hold all`. See Step 8.       |
| What `hold all` allows                           | No advance. An agent may turn a feature off and back on up to its start stage. See the hold ADR.                                                                                                    |
| What a flag answers when the service is down     | The last good answer for 15 minutes, then off. Off before the first good answer.                                                                                                                    |
| How an agent undoes a change                     | One `undo` call. It adds a row and deletes nothing.                                                                                                                                                 |
| Migration of the present files                   | Expand then contract, one flag at a time. See Step 12.                                                                                                                                              |
| The smallest first version                       | Step 7.                                                                                                                                                                                             |

The proof of concept found these facts:

- A syntax-broken file after a good load keeps the last good state in the file design. That design fell.
- The Java OFREP provider 0.0.2 keeps no cache. A stopped service gives off at once for a user that had the feature on.
- A cold start with the service down gives off. A wrapper of about 45 lines keeps the last good answer and the cold start stays off.
- The Kotlin OFREP provider is for the Kotlin SDK and not for the Java SDK.
- The Java provider takes a static header map, so one API key for each app and environment fits it.

The challenger on Haiku 5.5 first called the whole design irreversible, because it counted the owner's decisions. These were the service, the tables and the ADR change. The lane told it to test only the difference between build and run.

It then found the build reversible and gave the route CHALLENGER-DECIDES for build or run. The shared parts stay with the owner.

The challenger named three facts against running flagd:

- Its OFREP port has no authentication.
- It exits at cold start when its source is down.
- Its percentage hash moves with its version.

Its answer sits in the notes of the lane.

The challenger made eleven side findings. The ADR and this plan answer them:

- A 400, a 404 and a type-mismatch answer read off at once. The ADR names this change to "bad or missing data keeps the last good state".
- Part B needs no new proof while the digest stays the same. This stays an owner question.
- The service stores a keyed hash and never a raw subject. The service alone sees the raw key in memory.
- The test user is nonprod only. Local uses a user that the run makes and deletes.
- Backups expire after 14 days under the backup ADR. The history is the only proof of past stages, so a restorable backup is a start condition for any real flag.
- The service turns an app flag on without the judge, so the service holds the gate.
- The roles are one list in the ADR. The fail-closed reading is one named exception.
- The advisor read a Keycloak client in our own realm as no new account. The challenger counted the client secrets and the app keys as issued credentials. The lead decides, and the owner may correct it.
- The proposed ADRs that the advisors cited as patterns stay named as proposed.
- The lane checked the Flyway and Spring licences and the version dates. All pins use open source licences. The result is in [the licence comment on the first decision ticket](https://github.com/corekraft/kore/issues/5698#issuecomment-7795240316).
