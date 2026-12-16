---
status: active
summary: Drafted 2026-12-16 from the feature flag grilling. Thirteen steps, Step 0 to Step 12, give each Kore-hosted app a flag that turns on for one named user, then a named group, then a percentage of users, then all users, each stage on recorded proof. Step 1 turns one real flag on for one named user in local. Three items stay off until the owner answers.
last-verified: 2026-12-16
---

# Staged App Flags Plan

## Purpose

An app flag turns a feature on for one named user, then a named group, then a percentage of users, then all users. Each stage records its proof, and the next stage starts only after that proof. Agents start each stage on their own, for each Kore-hosted app and for Kore itself. The owner set this target on 2026-12-14 in the first issue below, and on 2026-12-16 in the second. The lane goal adds that Kore coordinates upstream tools and does not rebuild them.

Two issues set the decisions. The first is [Decide how a feature activates for one user, a group, a percentage and all users, each stage on proof](https://github.com/corekraft/kore/issues/5698). The second is [Decide how Kore compares the users who have a change with the control group at each rollout stage](https://github.com/corekraft/kore/issues/5910).

The grilling used six domain answerers, three researchers, three advisor rounds and challenger rounds on the decisions and on this plan. [How The Decisions Settled](#how-the-decisions-settled) lists each answer.

The plan delivers less than the target in three places. The owner sees them here.

- In version 1 the hard rules and a manual check of platform traces decide stages 1 and 2. A sign-in check adds to them in local, and on kore-nonprod only after the owner answers the standing-account question. The statistical comparison waits for a per-user platform source, which does not exist today. Until that source exists, no flag advances from stage 3 to stage 4.
- Kore's own platform flags keep their overlay booleans. Step 11 writes a brief for their user stage and builds nothing. The target names Kore itself, so the owner decides whether this deferral stands.
- Step 2 has no live check of a named user on kore-nonprod until the owner answers the standing-account question. Until then, a stage on kore-nonprod has no treated user, so no flag leaves stage 1 there.

## Words

The terms are in the [App flags glossary](../../docs/domains/app-flags/GLOSSARY.md) and the [Evidence and activation glossary](../../docs/domains/evidence-activation/GLOSSARY.md). Staged flag, activation stage, audience, named user, named group, percentage bucket, targeting key, flag state version, hold and return are App flags terms. Stage record, treated users and control group are Evidence and activation terms.

"Flag owner role" means the lane or role that the `owner` field of `flags.yaml` names. "The owner" means the human who keeps money and the charter. "The owner-items issue" means the GitHub issue [Lane run: owner items](https://github.com/corekraft/kore/issues/1923). "Platform evidence" means the series, logs and traces that the platform collects. An app never reports them.

## Who Uses It

- **An app owner** is the flag owner role of an app. They declare a staged flag in `flags.yaml`, and they hold or resume the rollout of their own app. Their first action is to declare the flag. They do not start a stage after stage 1.
- **A platform agent** runs the delivery-loop command. The delivery-loop command is the harness command that reads a recorded request and opens the state pull request. The platform agent is the only writer of flag state. It also reads the stage record and waits for the proof. The platform agent starts the next stage on its own with `flag app request`. It starts it after a confirmed record of the stage before, while no hold stands.
- **A person who signs in to an app** sees the feature only when the audience of the stage includes them. They take no action.
- **The owner** keeps money and the charter. The owner's first action is the `hold all` comment, when the owner wants one. The owner stops every stage advance with an untagged `hold all` comment on the owner-items issue. Words defines that issue. The code `standingHoldOf` already reads that comment.

## Rules For Every Step

- Nothing in git names a person. The state names a user only by the opaque identifier that the sign-in provider issues for a test or operator account. A tenant end user never appears in a public state file. One exception exists. Step 2 names a placeholder identifier that no account holds, for the offline platform check.
- A caller with no targeting key reads off for stages 1 to 3.
- The app rejects a document that is missing, unreadable, syntax-broken or schema-invalid. It keeps the last good state. A flag that the document does not name reads off. Before the first good load every flag reads off.
- A deleted file keeps the last good state with no age limit, because version 1 has no heartbeat.
- No app holds a git credential. The delivery-loop command opens each state pull request, and the judge merges it.
- Proof comes from platform evidence. A series that an app reports about itself is diagnostic. It can stop a stage. It never advances one.
- An inconclusive comparison means wait. It never means advance.
- No code that turns an app flag on ships before the decision package of Step 0 merges.
- A boolean app flag in `flags.json` keeps its pull request route until Step 8 moves it to the `staged` kind. A staged flag uses the `flag app` commands.
- Each step ships behind the flag `app-delivery`. The flag stays off until a live run proves the step.
- No step creates a standing account. The owner named a local run with a throwaway realm as Option 1 of the proof on 2026-12-16. The plan reads that to cover a user that a local run makes and deletes in the same run. The owner's main session and the owner relay confirmed this reading on 2026-12-16, in [a comment on the first issue](https://github.com/corekraft/kore/issues/5698#issuecomment-7785090779). Step 0 and Step 1 use that user. No step creates an account on kore-nonprod or kore-prod.
- Three items stay off until the owner answers. They are the live check in Step 2, the production named user in Step 9 and the pass in Step 10.

## Steps

### Step 0: Decide And Prove The Stack

After this step the decisions are on `main`. A later writer can build from them. No open choice that only the owner can settle blocks that writer.

The grilling settled these decisions. They land as one documentation pull request, with one ADR for each decision. The pull request body carries the verdict of a challenger on a different model for each ADR that is hard to reverse. It names the model and the date. The reviewer reads the whole set as one decision.

The proof of concept code stays in a scratch folder that git ignores. This repository holds only its results.

- [x] Proof of concept A: one flag is on for one named user and off for every other user.
- [x] Proof of concept B: the same flag when the source is missing, broken, or deleted after a good load.
- [x] Record the glossary terms in App flags and Evidence and activation.
- [ ] Merge the ADR package in the order below.
  1. The "no runtime flag service" sentence, replaced by the sharper line, with the charter words.
  2. The "Boolean and per application only" bullet and its canary wording.
  3. The "reads as off" sentence.
  4. The "no run-time file" lines of [An app reads its own flag outcomes from the git record](../../docs/domains/app-flags/decisions/0213-an-app-reads-its-own-flag-outcomes-from-the-git-record.md).
  5. The retry line.
  6. The return line, the app-series rule and the per-environment rule.
  7. The judge precheck.
  8. The scope notes of three ADRs.
     - [Live proof gates activation, not merge](../../docs/decisions/0077-live-proof-gates-activation-not-merge.md)
     - [A live proof on kore-nonprod clears the same flag for kore-prod](../../docs/domains/evidence-activation/decisions/0268-a-live-proof-on-kore-nonprod-clears-the-same-flag-for-kore-prod.md)
     - [Local proof clears a flag for every non-local environment](../../docs/domains/evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)
  9. The charter, capabilities and context map.
- [ ] If the judge cannot merge the package as one pull request, split it by this order. Merge the parts on the same day.
- [ ] Name one real Undercurrent feature and its flag. Step 1 uses that flag. Write its name in Step 1 of this plan.
- [ ] Check on a local Keycloak whether `POST /users` keeps a given user `id`. The check runs only on a local Keycloak, in one run, under the reading of Option 1. It makes and deletes a throwaway user. If Keycloak keeps the `id`, the live check of Step 2 needs no account that outlives its run.
- [ ] Check whether the delivery-loop command can read the Argo CD application status and the ConfigMap hash without a kubeconfig on the agent host.
- [ ] Vendor the flagd JSON schema at the version that matches flagd-core 3.0.0, and pin it.

Done when: the decision package is on `main`. Each open check has a comment with its answer. The comments go on this issue: [Decide how a feature activates for one user, a group, a percentage and all users, each stage on proof](https://github.com/corekraft/kore/issues/5698). The plan has no item that waits for the owner, except the three items marked off and the decisions in Step 11 and Step 12. Step 1 names the flag that Step 0 chose.

### Step 1: One Flag On For One Named User, In Local

After this step an agent sets the local state of one new Undercurrent flag. One named user then sees the feature in the local cluster. Every other user and every anonymous caller still sees it off. Step 0 chooses the flag, and this step names it here when Step 0 ends. It is not `undercurrent.cockpit-screen`.

The interim route of the owner's comment of 2026-12-16 stays as it is. This plan changes nothing in that route. The decider turns the boolean flag of this issue on in kore-nonprod through a pull request that a judge merges:

- [test(undercurrent): show the own plan of Undercurrent on the screen from a real snapshot](https://github.com/corekraft/kore/issues/5789)

- [ ] Add the `staged` rollout kind to the flags manifest. The kind `canary` stays refused.
- [ ] Define the state file for a staged flag. It holds the stage, the audience and nothing else. An agent sets the local state by changing this file in the local environment.
- [ ] Render the flagd document into a second key of the flag ConfigMap, named `flags.flagd.json`, beside the flat `flags.json`. The chart renders the key every time and puts a content hash in the ConfigMap. The chart refuses an object in `flags.json`.
- [ ] Add a shared fixture test. It shows that the chart output and the BFF reader agree.
- [ ] Add the reader to the Kotlin BFF template: OpenFeature SDK 1.23.0, flagd-core 3.0.0 behind a Kore provider, and a re-read every 30 seconds by content. The reader keeps no cache for each caller. The build uses the flagd-core output as the reference and does not write its own evaluator.
- [ ] Reject a whole document that fails the pinned schema, the Kore profile or a trial resolve. Keep the last good state.
- [ ] Add `/api/flags` for the signed-in user. It answers `Cache-Control: no-store` and carries the flag state version.
- [ ] Give the BFF the sign-in subject as the targeting key.
- [ ] Make the Undercurrent feature that Step 0 names read the flag through the BFF. Undercurrent is another repository, so the feature needs a template change and a lock bump.

Done when:

- A local run shows the flag on for the named user, off for a second user and off for an anonymous caller. The run uses a throwaway user that the sign-in check makes and deletes in one run.
- After a good load, the last good state stays in five cases. They are a syntax-broken document, a schema-invalid document, a mixed document, a missing file and an empty file. One test covers each case.
- A test shows that the validator refuses an explicit bucket expression.
- A test shows that the reader sees a swap of the file with equal file times.
- A test shows that every flag reads off before the first good load.
- A test shows that a request makes no network call to a flag service.
- A test shows that the reader takes both keys from one snapshot of the mounted directory.

A local proof clears this step for local only. It does not clear kore-nonprod or kore-prod.

### Step 2: The Same Flag On kore-nonprod, Through A State Pull Request

After this step an agent turns the flag on for one named user on kore-nonprod through a state pull request. A platform check shows the state that the pods serve. The live check of the named user stays off until the owner answers.

- [ ] Add the command `request` to a new `flag app` group of the harness. It records the start of the next stage. It has the option `--user`, which takes a subject identifier only.
  - The platform agent runs it on its own. It runs it after a confirmed record of the stage before, while no hold or `hold all` stands.
  - The flag owner role may run it for stage 1 only.
  - It refuses any other caller.
  - The delivery-loop command reads the request and opens the state pull request. The delivery-loop command is the only writer.
- [ ] Wait until three facts hold. The Argo CD revision equals the merged commit. The application is healthy. The ConfigMap hash equals the hash of the document in git. Then wait 90 seconds, which is three re-read intervals of 30 seconds. Then the stage starts.
- [ ] Put the Argo CD revision and the ConfigMap hash in the description of the state pull request. Step 4 moves them into the stage record.
- [ ] Measure each step of the return budget: the state pull request, the merge, the Argo CD poll, the sync and the re-read. Set the budget from the measurement. A budget of 10 minutes is a placeholder.
- [ ] Name one fixed opaque UUID as the subject identifier in the state pull request. No account holds it. Say so in the pull request description.
- [ ] Add a platform check that evaluates the document that the pods serve. It runs the pinned flagd-core 3.0.0 in the BFF test runtime, offline. It shows `on` for the placeholder identifier and `off` for another identifier and for no identifier. It needs no account.
- [ ] Add the live check of the named user. It stays off until the owner confirms that it makes no standing account. It needs its own ticket, because the sign-in check code belongs to Identity and Golden-path app kit. The named user must not be in the group `platform-operators`.

The live check has two options, and each has a limit.

- **Option 1: a local run.** A local run with a throwaway realm. The sign-in check makes a user and deletes it in the same run. It shows the flag on for the named user and off for another user. It proves the app logic only. It does not prove the state pull request path or the pods on kore-nonprod.
- **Option 2: the existing sign-in check, in two steps.** The first step makes a user and prints the subject identifier. The state pull request names that subject. The second step signs in as that user and as a second user, then deletes both. The user lives for an estimated hour between the steps, so the owner decides whether it is a standing account. If Keycloak keeps a given `id` (Step 0), one run makes, uses and deletes the user and nothing stands between the steps.

Done when:

- A platform check on kore-nonprod shows that the Argo CD revision and the ConfigMap hash match the merged state. The state pull request description holds both.
- The offline platform check shows `on` for the placeholder identifier and `off` for the rest. This proves the served bytes and the reader logic. It does not prove that a signed-in person sees the feature on kore-nonprod.
- The return budget measurement is a comment on this issue:
  - [Decide how a feature activates for one user, a group, a percentage and all users, each stage on proof](https://github.com/corekraft/kore/issues/5698)
- When the owner confirms Option 2, the live check shows the flag on for the named user and off for another user.

### Step 3: Named Group And Percentage Stages

After this step the state and the app support all four stages. The advance from stage 3 to stage 4 waits for the per-user platform source of Step 4. A staged flag has these four stages in this order: one named user, one named group, a percentage of users, all users. The manifest of the flag lists the stages and names the percentage.

- [ ] Render the group stage with the `in` operator on the targeting key. A group is a list of subject identifiers in the state.
- [ ] Render the percentage stage with the default fractional form and the flag key in the hash. The validator refuses an explicit bucket expression.
- [ ] Add the stage list and the percentage to the flags manifest and its parser. A test refuses a manifest with fewer than four stages.
- [ ] Render the last stage as the default variant on, not as a fraction of 100.
- [ ] Keep the variant order with "on" first.
- [ ] Add the shared vectors file for the bucket hash. The BFF test and the harness test both run it. A change of the pinned flagd-core version runs the old and the new version on the same vectors. A moved bucket fails the change unless an ADR accepts it.

Done when: a test runs the vectors for each stage. A test shows that a slow re-read does not delay an answer. A test shows that a stage with no treated user waits. A test shows that raising the percentage from 1 to 10, 50 and 100 drops no user. A test shows that the `in` operator selects a named group. A test shows that a user in the group or in the bucket reads on.

### Step 4: Stage Record And The Comparison

After this step each stage records counts that prove it, and the next stage starts only after that record.

- [ ] Create the folder `infra/app-outcomes/<environment>/<flag>/` for stage records. A stage record has the name `stage-<number>_<start>.json`. A stage record is not an app flag outcome. It sits beside the outcome records, and the outcome ADRs keep their own rules.
- [ ] Write the stage record. It holds the stage, the flag state version, the signed image digest, the Argo CD revision, the ConfigMap hash and the verdict. The verdict has one of three values: confirmed, refuted or inconclusive. It also holds the counts of treated and control users and the counts of bad users in each. The record holds counts and no identity. A new digest makes the earlier records of the flag invalid.
- [ ] Write a stage 0 record before stage 1. It gives the control group a reference. At the all-users stage the control group is the stage 0 record.
- [ ] Compute the treated users on the platform from the flag key, the targeting key and the pinned document. Add the one-function TypeScript port of the fractional hash.
- [ ] Count a user as bad on a 5xx answer in the gateway logs. Stages 1 and 2 rest on the hard rules and the manual check, because no per-user platform series exists. A sign-in check adds to them in local. A flag evaluation error that the app reports is diagnostic and can stop a stage. A front-end error counts later, when the platform collects it.
- [ ] Apply the three hard rules at any size. The first is an evaluation error of the kind `provider_fatal`, `parse_error` or `flag_not_found` on a treated user. It fails the stage.
  - A failed first or third hard rule gives the stage the verdict refuted. The second hard rule never gives refuted.
  - The second hard rule is no data for a stage. It waits, and at 7 days with no data the stage does not advance.
  - The third hard rule is the sample ratio check in the next item.
- [ ] From the percentage stage on, check the sample ratio. A sample ratio mismatch fails the stage. The check is an exact binomial test at alpha 0.001 on the share of treated users against the named percentage. It needs at least 8 expected users in each group. With fewer users the sample ratio check does not apply. The stage record names the check as "not testable", and the other rules decide the verdict.
- [ ] Treat a stage with no treated user as a stage with no data. It waits. On kore-nonprod, stage 1 names the placeholder identifier of Step 2, so no flag leaves stage 1 there until the owner answers the standing-account question.
- [ ] Decide stages 1 and 2 by the hard rules and a manual check. An agent reads the platform traces of every treated user and writes "0 bad of n" in the record. The owner sees this limit in the record.
- [ ] Decide the percentage stage with a statistical test, after a per-user platform source exists. Until that source exists, no flag advances from stage 3 to stage 4. The starting values are alpha 0.05 and these sizes. They are not final decisions.
  - From 30 treated and 30 control users, use a one-sided sequential test.
  - From 5 treated users, when fewer than 30 treated or fewer than 30 control users exist, use a Fisher exact test.
  - Below 5 treated users, use the manual check.
- [ ] A stage lasts at least 24 hours and at most 7 days. An inconclusive result waits. At 7 days with no decision, the stage does not advance, and the delivery-loop command opens a ticket for the flag owner role. A platform agent does the manual check and may run `return` on a request.
- [ ] When a stage gets the verdict refuted, the delivery-loop command opens a return request on the rollout ticket. It notifies the flag owner role in the same run.
  - The request names the stage, the rule and the stage record.
  - The treated users stay on the stage until a return record exists.
  - The delivery-loop command never writes a return record.
- [ ] Treat the merge of the state pull request as the activation. The stage clock starts later, as Step 2 says. A return writes a refuted record and does not delete an earlier record.
- [ ] Let the judge read the state files. The judge accepts a state advance only with a confirmed stage record for the same digest. This is the judge precheck decision of Step 0.
- [ ] Comment the verdict and the path of the stage record on the rollout ticket. The comment is the proof that the ticket holds.
- [ ] Name the comparison capability in the Evidence and activation capabilities.

Done when:

- A test shows that a stage with no confirmed record does not advance.
- A test shows that a stage record adds one comment with its verdict and path to the rollout ticket.
- A test shows that an inconclusive comparison waits.
- A test shows the hard rules and the manual check.
- A test shows that a stage at 7 days with no decision opens a ticket.
- A test shows that a refuted verdict opens one return request and writes no return record.
- The tests of the sequential rule and the Fisher rule wait for the per-user platform source.

### Step 5: Hold, Resume, Retry And The Return Audit

After this step an app owner can hold the rollout of their own app, and the owner can stop all stage advances. A test shows both.

- [ ] Add `hold`, `resume` and `retry` to the `flag app` group. The owner said on 2026-12-15 that `hold all` does not cover the hold of an app owner. So the hold of an app owner stays a separate action. Anyone may place a hold. The hold is an entry with its author on the rollout ticket of the flag. A hold older than 7 days raises a notify-only alert.
- [ ] Add `return <flag> --reason <text> [--to <stage>]` to the `flag app` group. The default is one stage back. Only the flag owner role or the platform agent runs it. It writes a return record on the rollout ticket.
  - The option `--to 0` turns the flag off. The state pull request sets stage 0, where every user and every anonymous caller reads off. The delivery-loop command writes a refuted stage record with the reason.
  - While `hold all` stands, the command refuses. A flag-off under `hold all` stays with the owner by hand, as Part B says.
  - Without `hold all`, the judge merges the state pull request.
- [ ] Let the platform agent run `return` on each return request within 1 hour of the request. The flag owner role may run it sooner.
  - A return request that stays open after 1 hour raises a notify-only alert.
  - While `hold all` stands, the command refuses and the request stays open. The treated users stay on the stage. The owner returns by hand, because Part B stays off.
  - `status` shows each open return request and its age.
  - The advisor chose the 1 hour as a starting value. The return budget of Step 2 may change it.
- [ ] Let the delivery-loop command read each return record. For each one, it opens the state pull request for the earlier stage and writes a refuted stage record.
- [ ] Let only the flag owner role or the platform agent run `resume`, `retry` and `return`. The flag owner role must resolve to a lane or a role.
- [ ] Add no `hold all` command. The owner places `hold all` as an untagged comment on the owner-items issue. The owner removes it with an untagged `resume` comment. The newest comment wins.
  - Only the login of the owner counts.
  - The code `standingHoldOf` in `tools/harness/src/decision/owner-stop.ts` reads it.
  - The command `flag app resume <flag>` is not the bare `resume` of the owner.
- [ ] Refuse an advance in the delivery-loop command and in the judge while a hold or `hold all` stands. Both call `standingHoldOf` on every advance. Both refuse when they cannot read the owner-items issue.
- [ ] Make the refusal under `hold all` independent of the flag `loop-owner-stop`, which is off by default. The owner's main session confirmed Part A, so the refusal must not inherit that default.
- [ ] Write the "would return" line on the rollout ticket when a platform series fails for the treated stage. Nothing returns a stage by itself. An absent series means wait. A return needs a return record. The flag owner role or the platform agent writes it with `return`, only on a request that names the reason.
- [ ] After at least 14 days and 5 stage runs, review the "would return" lines. If the flag owner role marks none of them as false, write a later brief for the enforcing return. That brief needs the owner's approval, because an enforcing return acts without a person. The advisor chose these numbers. The owner did not.

Done when:

- A test shows that a hold stops the advance in the command and in the judge.
- A test shows that a stage never returns without a return record.
- A test shows that `hold all` refuses a state advance and an agent return.
- A test shows that the stage moves back after a return record.
- A test shows that `flag app resume <flag>` never changes the owner-items issue.
- A test shows that `hold all` refuses an advance with `loop-owner-stop` off.
- A test shows that a return request open for more than 1 hour raises a notify-only alert.
- A test shows that `hold all` leaves a refused return request open.
- A test shows that `return --to 0` makes every user read off.
- A test shows that `hold all` refuses `return --to 0`.

### Step 6: An App Owner And A Platform Agent See State, And The Agent Starts Each Stage

After this step an app owner and a platform agent each see the stage of a flag with `status`. The platform agent starts each next stage with `request`.

- [ ] Add `status` to the `flag app` group. It shows the stage, the audience size, the flag state version and the last stage record.
- [ ] Add no write path that bypasses the delivery-loop command.

Done when:

- A test runs `status` as an app owner and as a platform agent. Both get the same state.
- A test shows that `request` for stage 2 or later refuses any caller but the platform agent.
- A test shows that `request` refuses while the stage record before is not confirmed or a hold stands.

### Step 7: The Cockpit Shows The State

After this step Undercurrent shows each stage and its proof, and no second source of truth exists.

- [ ] Add the activation source that reads the state files and the stage records. It sits behind the activation interface of the [Undercurrent Cockpit Plan](24-undercurrent-cockpit.md).
- [ ] Wait for the decision [Undercurrent shows each service as a cockpit of progress, activation and uptime, and a publisher sends it redacted snapshots](../../docs/decisions/0281-undercurrent-shows-each-service-as-a-cockpit-of-progress-activation-and-uptime-and-a-publisher-sends-it-redacted-snapshots.md) to merge. This step needs it.

Done when: the cockpit shows the stage of the first staged flag, and the screen reads the same files as the judge.

### Step 8: Migrate Apps That Use flags.json

After this step an app that uses `flags.json` keeps working with no change, and it can opt in to stages one flag at a time.

- [ ] Test that an app that uses only `flags.json` runs with no change.
- [ ] Move one existing Undercurrent flag, other than the flag of Step 1, to the `staged` kind.
- [ ] Write the migration note for an app owner.

Done when: Undercurrent reads one boolean flag and one staged flag in the same pod, with no restart.

### Step 9: Production Runs The Same Stages

After this step an app flag reaches production through the same stages. Stage 1 in production waits for the owner's answer on the production account. The advance from stage 3 to stage 4 waits for the per-user platform source. Each production stage needs a confirmed stage record on kore-nonprod for the same digest, and its own confirmed record in production.

- [ ] Add the production rule to the delivery-loop command and to the judge precheck. Before the first production stage, a platform agent session records one start decision on the rollout ticket.
  - The decision names the digest.
  - It has a line `Confirmed by:`. The line names the login or the session that approves the start of production for that digest. That confirmer differs from the session that records the decision.
  - For each production stage, the judge reads the confirmed nonprod record of the same stage and the same digest itself.
  - The decision covers all production stages of the flag.
- [ ] Add a test that a live run on kore-nonprod clears stage 1 on kore-nonprod only. It clears no stage in production and no stage after stage 1.
- [ ] Add a test that the judge refuses the first production stage with no start decision. Add a test that the judge refuses a start decision in two cases. In the first case the confirmer equals the recorder. In the second case a nonprod stage record for that digest is missing or unconfirmed.
- [ ] The named user in production needs a production account. This item stays off until the owner answers.

Done when: a test shows that the judge refuses the first production stage with no start decision. The production stages wait for the owner's answer on the production account, and then run in order with no stage skipped. The advance from stage 3 to stage 4 waits for the per-user platform source. A live run on kore-nonprod alone does not clear any production stage. A flag with no treated user on kore-nonprod does not leave stage 1 there.

### Step 10: `hold all` Part B, Off And Unstarted

This step is off and unstarted. The owner keeps the decision on Part B open and did not confirm it on 2026-12-16. Part B would let a return or a flag-off pass while `hold all` stands.

The owner's main session confirmed Part A on 2026-12-16: `hold all` blocks an app-flag stage advance. [The comment on the first issue](https://github.com/corekraft/kore/issues/5698#issuecomment-7785090779) records it. Step 5 builds that block. It also tests that `hold all` refuses an agent return.

- [ ] Build the pass for a return or a flag-off. This item stays off until the owner confirms Part B. The owner can return a stage or turn a flag off by hand.

Done when: the owner confirms Part B and the pass exists. If the owner refuses Part B, this step closes. Until then, nobody works on this step.

### Step 11: Kore's Own Flags

After this step a brief on `main` says how a platform flag gets a user stage. No platform flag uses a user stage yet. The platform flags keep their overlay booleans and `harness flag activate` in version 1.

- [ ] Write the brief. It names how the operator realm account becomes the named user, and who owns each part.

Done when: the brief is on `main` and the owner decides whether the deferral stands.

### Step 12: The Control Plane App, Later

After this step a brief says whether the control plane app is worth building. The owner named the flag activation service as the next app to build. The brief sets its scope and its order. This step starts after both platform checks of Step 2 pass.

- [ ] Write the brief. It states what the app answers that the git record does not. It names the lines that it refines in two ADRs. The first is [An app declares its flags and the platform holds their state](../../docs/domains/app-flags/decisions/0169-an-app-declares-its-flags-and-the-platform-holds-their-state.md). The second is [The platform turns an app flag on from evidence it collected itself](../../docs/domains/evidence-activation/decisions/0174-the-platform-turns-an-app-flag-on-from-evidence-it-collected-itself.md). The app holds no git credential.

Done when: the brief passes a challenger on a different model, and the plan records the owner's decision to build or not.

## What Stays Open

- **The standing account on kore-nonprod.** A user that exists for one local run is not a standing account, and the owner settled that. A user on kore-nonprod that outlives one run is still open. Step 2 has no live user check until then, and Step 9 has no production named user. Until then no flag leaves stage 1 on kore-nonprod, because a stage with no treated user has no data. The advisor also proposed a realm import entry with a fixed user `id` as a standing account, and that stays open.
- **`hold all` Part B.** The owner decides it. The owner kept the decision open on 2026-12-16. Step 10 stays off and unstarted.
- **Kore itself.** The owner decides whether Step 11 satisfies the target for Kore's own flags.
- **The return budget.** Step 2 sets it from the measurement.
- **The Argo CD status read.** Step 0 checks that the loop command can read it. If it cannot, a platform agent reads it and the stage records it.
- **The JVM schema library.** The build picks one and pins it.
- **The retention of a subject identifier in platform logs.** The log retention applies. The build records the number. A subject identifier never becomes a metric label.
- **The flag owner role of a hosted app.** The brief of Step 12 names it.
- **The rollout ticket and the hold field.** The build names the ticket and the field, and the judge reads them.
- **Cost.** The least time for one flag is 8 days: four stages of 24 hours on kore-nonprod, then four on kore-prod.
- **Subject identifiers.** Anyone with realm access can map a subject identifier to a person. A subject identifier leaves the state when someone deletes its account. The placeholder identifier of Step 2 has no account. It leaves the state in the pull request that retires the flag of Step 2.

## How The Decisions Settled

The domain answerers answered each question, and an advisor on Sonnet 5.5 decided each choice that the evidence did not settle. A challenger on Haiku 5.5 tested each decision that is hard to reverse.

The owner wrote these statements in the two issues:

- The target of 2026-12-14 and the later comments of 2026-12-15 and 2026-12-16 in the first issue.
- The target of 2026-12-16 in the second issue.
- The remark that the flag activation service is the next app to build.

The owner's main session and the owner relay made the other statements on 2026-12-16. [A comment on the first issue](https://github.com/corekraft/kore/issues/5698#issuecomment-7785090779) records their words:

- The owner's main session confirmed `hold all` Part A.
- `hold all` Part B is not confirmed. It stays with the owner.
- A user that one local run makes in a throwaway realm and deletes in the same run is not a standing account.
- No step creates an account.
- The plan writes two proof options with their limits (Step 2).

The owner answered no other question. The advisor decisions are not decisions of the owner.

| Question                                                 | Settled                                                                                                                                                  |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who uses the app                                         | The app owner, the platform agent, the signed-in user and the owner. See Who Uses It. Each role has one first action there.                                                                    |
| New app or part of App flags                             | The data plane and the delivery-loop command come first. The `flag app` commands belong to Evidence and activation, the judge precheck to Factory, the reader to Golden-path app kit and the state shape to App flags. The Step 12 brief names the domain of the control plane app.                                                               |
| Which upstream tool                                      | OpenFeature with flagd-core, behind a Kore provider. The domain answerers refused Flipt, Unleash, Flagsmith and GrowthBook for licence, database or fit.                 |
| Where the state lives and who writes it                  | In git, in a second key of the flag ConfigMap. The platform agent is the only writer.                                                                    |
| How an app knows the user, group and bucket              | The sign-in subject is the targeting key. The bucket needs the subject identifier only: no name and no email address. Nothing personal is in git.                                                                                    |
| What each stage records and who reads it                 | The stage record holds counts. The judge reads the state files.                                                                                          |
| How treated users compare with the control group         | By user, on platform evidence, once a per-user source exists. Until then the hard rules and a manual check decide stages 1 and 2, and no flag advances from stage 3 to stage 4. See Step 4.                                                                                           |
| How an app owner stops a rollout                         | A hold that anyone may place and that the flag owner role or the platform agent releases. See Step 5.                                                    |
| What a flag answers when the source is down, slow or wrong | The last good state, and off before the first good load. A slow re-read never delays an answer, because the app evaluates the state in memory.                                                                                                 |
| How an app owner and a platform agent turn a flag on, off and see it | The platform agent turns a flag on one stage at a time with `request`. The flag owner role or the platform agent turns it off with `return --to 0`. `status` shows the state. `hold`, `resume` and `retry` complete the group. Under `hold all`, `request` and `return` refuse, and a flag-off stays with the owner by hand, because Part B stays off. |
| How the cockpit shows state                              | It reads the state files and the stage records. See Step 7.                                                                                              |
| Migration of `flags.json`                                | It stays as flat booleans. See Step 8.                                                                                                                   |
| The smallest first version                               | Step 1.                                                                                                                                                  |

The proof of concept found four facts that changed the design.

- A syntax-broken file after a good load keeps the last good state.
- A deleted file keeps the last good state with no age limit.
- A schema-invalid file turns every flag off in the provider and makes flagd-core throw an error.
- A flag key is part of the hash only in the default fractional form.

The challenger rerun also showed that the file provider does see a ConfigMap swap when the file times differ. So the re-read loop stays for its validation and not for the swap.
