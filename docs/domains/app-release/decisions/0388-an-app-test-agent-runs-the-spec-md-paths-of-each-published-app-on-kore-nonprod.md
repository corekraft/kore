---
status: accepted
summary: An app test agent runs the spec.md paths of each published app on kore-nonprod after each publish and once a day, files each regression once, uses its own temporary test identity, and runs nothing until its cost limit is set.
date: 2026-12-23
last-verified: 2026-12-23
---

# ADR 0388: An app test agent runs the spec.md paths of each published app on kore-nonprod

Source: [`docs/ideas/0261-agents-use-each-app-like-a-person-all-the-time.md` § Context](../../../ideas/0261-agents-use-each-app-like-a-person-all-the-time.md#context)

## Context

The idea [A tenant app passes a check before it publishes](../../../ideas/0246-tenant-apps-pass-a-check-before-they-publish.md) runs one check, before the publish. [Agents use each app like a person, all the time](https://github.com/corekraft/kore/issues/5485) asks for the same paths to run again after the publish, and for stress paths too.

[Decide how a test agent keeps running the spec.md paths of each published app on kore-nonprod](https://github.com/corekraft/kore/issues/5494) asked for the rules. An advisor decided the rules on that ticket, in its [decision comment](https://github.com/corekraft/kore/issues/5494#issuecomment-8008421865). A later advisor decision on the same ticket, in its [decision comment](https://github.com/corekraft/kore/issues/5494#issuecomment-8008685842), decided the identity. This record writes both decisions down. The cost limit is not decided here. The Not decided section names where it stays open.

## Decision

1. **Term.** `spec.md` is the behaviour spec of an app. It is a file at the root of the app repository that states the expected behaviour of the app. It holds named paths. A path is one user journey with a name, a kind of user, steps and an expected result. This is not the [Spec file](../GLOSSARY.md#app-repository-and-spec-file) of the App release pipeline glossary, which is half of an app record. The exact layout stays open for [Research: a spec.md, staging slots and an agent-run browser test as the publish gate of a tenant app](https://github.com/corekraft/kore/issues/5445).

2. **Role.** The app test agent. It runs on kore-nonprod only. It uses each app as a person in a browser, or as an agent through the API or the CLI.

3. **Paths.** It runs each path of the `spec.md` of the deployed version. For each browser path, it also runs these stress paths:
   - **fast navigation**: no wait between pages, with back and forward;
   - **repeated loads**: ten reloads of each page;
   - **repeated submit**: the same action sent twice at once;
   - **mid-path reload**: a reload in the middle of the path.

   One run is one user, with test data only. It is not a load test.

4. **Cadence.** One run after each publish, when the new version is Healthy. One run each day for each published app. At most one run of an app at a time. This is a ceiling: the cost limit always wins.

5. **Cost limit.** Zero until the cost limit is set. The unit is US dollars for each calendar month, as one total for all app test agents on all apps, with model and sandbox cost. A run does not start when its estimate is more than what is left, or when it has no estimate. At zero, no run starts.

6. **Flag.** The implementation declares its own flag, off in each overlay.

7. **Regression.** A path or stress path that does not give its expected result twice in the same run has failed that run. Only a path that passed on an earlier version counts as a regression. The filed ticket states whether it did. A path that never passed is filed as a failed path. A run that cannot reach the app, or cannot start its sandbox, files nothing as a regression.

8. **Filing.** The agent files a ticket in the Kore tracker, with the app, the path, the stress kind, the version and the steps. The ticket holds test data only, and no secret. Filing in the app repository is not decided here.

9. **Duplicate rule.** The key is the app, the path name and the stress kind, or plain for a path with no stress kind. The version and the error text are not in the key. The ticket carries the key as a marker, and the agent searches for the marker before it files.
   - An open ticket with the key gets one comment for each new version, and no new ticket.
   - If only closed tickets have the key, the agent files a new ticket that links the latest one.
   - A renamed path is a new key.

10. **Identity.** The factory decides the identity of the app test agent, under rule 2 of [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md). A test identity inside kore-nonprod is not a money account. The app test agent uses its own temporary test identity on kore-nonprod only, under four conditions:
    - it has the least role that its paths need;
    - its credential is never printed, and stays outside the sandbox;
    - it is deleted after each run;
    - its creation and deletion are recorded.

    It uses test data only. It may use the same mechanism as [feat(agent-runtime): the test agent, made and deleted like the test user](https://github.com/corekraft/kore/issues/7611) once that is built. It does not use the identity or the approval that [Request: slice the runtime proof follow-up work into tickets for Haiku writers](https://github.com/corekraft/kore/issues/7579) gave for runtime proofs, which [A runtime proof from an agent sandbox proves each change and each activation stage, and a stage advances on it with no wait and no comparison](../../../decisions/0319-a-runtime-proof-from-an-agent-sandbox-proves-each-change-and-each-activation-stage-and-a-stage-advances-on-it-with-no-wait-and-no-comparison.md) covers. The ticket that makes the test agent stays held; this decision does not release it. This decision grants no permission and creates no identity. The guards, deny rules and consent gates apply as before.

## Not decided

- **Cost limit.** The number is not set here. Money stays with the owner under [The owner keeps only money](../../../decisions/0222-the-owner-keeps-only-money.md). The question is open in [Decision: What is the cost limit of a test agent? The test agent runs the spec.md paths of each published app on kore-nonprod. Under which identity does it run? The owner decides both. The advisor writes the rest of the ADR after this answer.](https://github.com/corekraft/kore/issues/8857)

## Consequences

- No run starts. The flag stays off in each overlay, and the cost limit stays at zero.
- No run starts before the cost limit is set, the identity is built and the flag is turned on through its normal gate.
- The record changes no code and turns on no flag. A git revert undoes it. It supersedes no ADR.
