---
status: active
summary: The build of five-minute merges, the first goal of the product Agent Factory. 96 small slices in 11 streams take a change from its push to main in less than five minutes, at 200 merges in one hour and at no cost.
last-verified: 2027-01-02
---

# Build five-minute merges

Status: the build starts when the user says start. The user accepted the prototype and the plan on 2027-01-02, and asked for slices with a limit of 600 lines. The product is [Agent Factory](../../docs/products/agent-factory/PRODUCT.md), and the domain is [Factory](../../docs/domains/factory/CHARTER.md). The goal completes the capability `five-minute-merges`. The behavior is in the spec [9 of 10 pull requests merge in less than five minutes, at 200 merges an hour](https://github.com/corekraft/kore/issues/10181).

## 1. What we build

- **Goal.** 9 of 10 pull requests merge in less than five minutes after their last push. The limit for a sensitive change is 10 minutes. This holds at 200 merges in one hour, with the 20 free GitHub jobs.
- **Before the push.** The agent runs the application and attaches the proof. It also runs the related tests when the machine has room, and attaches the result.
- **After the push.** GitHub runs the fixed checks. It runs the tests only when no attached result covers them. A sensitive change always runs its tests there.
- **The merge.** The Haiku review reads the change. Then the fixed merge check decides from facts.
- **On main.** A group run tests the newest commit after 20 merges or 10 minutes. Merges continue for 15 minutes when main fails. After that time, only a repair or a revert merges.
- **A bad change.** The tool reverts a change that is not live. For a live change, it opens the revert and tells the user.
- **A release.** It needs a green group run on its exact commit.
- **Two judges.** The fixed merge check decides merges. The judge on nonprod watches a feature before its activation, and this plan does not change it.

Evidence: the [research note](../../docs/research/five-minute-merges.md) and one prototype on the local branch `prototype-five-minute-merges`.

## 2. What is not proven

- The simulation gives 91.5 percent in time with one machine and 100 percent with two. It uses planned job times, which nobody measured.
- An agent can write a false result, because it has the account of the user. The group run can find this after the merge and before a release. It finds a false result only when a test fails.
- The simulation assumes that 2 of 100 changes break main. Main then fails for about 27 minutes in each hour.
- On 2027-01-02, nine jobs waited for one shared test lock. The load of the machine was 5 of 32 processors, and 28 GB of memory was free. The simulation does not include this lock.

## 3. Accepted decisions that this plan changes

- [A merge waits while main is red, and only a rerun or a repair pull request clears the red state](../../docs/domains/factory/decisions/0267-a-merge-waits-while-main-is-red-and-only-a-rerun-or-a-repair-pull-request-clears-the-red-state.md). Merges now continue for 15 minutes, and a group run sets the state.
- [A release waits for the push runs of its own commit](../../docs/domains/platform-releases/decisions/0493-a-release-waits-for-the-push-runs-of-its-own-commit-not-for-a-second-run-of-the-integration-tests.md). The group run on that commit replaces the push runs.
- [Every pull request carries evidence tied to its head commit](../../docs/decisions/0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md). An attached result can replace a test job.
- [The Docker Compose proof run is a recorded exception to the workstation build rule](../../docs/decisions/0519-the-docker-compose-proof-run-is-a-recorded-exception-to-the-workstation-build-rule.md). The exception now covers each app and not Lanes only.
- [The judge runs on its own virtual machine that no agent pane can reach](../../docs/domains/factory/decisions/0246-the-judge-runs-on-its-own-virtual-machine-that-no-agent-pane-can-reach.md). Its host kore-vps expired, so the machine moves to kore-epyc. The rule that no agent can reach it stays. This machine must hold the merge key before `factory-merge` goes on.

- The principle [Merging is safe](../../docs/principles/changes/merging-is-safe.md): main can fail for a short time while merges continue. A release still needs a green run.
- The principle [Fail closed](../../docs/principles/platform/fail-closed.md): a test job can rest on a result that an agent attached. The record names this exception, and a group run must pass before a release.
- The principle [Agents have full autonomy, except for money](../../docs/principles/safety/agents-have-autonomy-except-for-money.md): some steps without cost wait for the user. They are a weaker rule, a new right, a new secret, the stop or the start of the merges, and the skip of one gate. A record names them and gives the reason.

New records also hold the Haiku review, the findings that block, the automatic reverts and the product Agent Factory.

One decision stays as it is. The [merge tool](../../docs/domains/factory/decisions/0187-a-deterministic-merge-tool-merges-on-the-principles-review-verdict.md) already merges with no model.

## 4. Rules for each slice

- **Size.** One behavior, and one new source file with its test. The aim is 450 changed lines or fewer, and the limit is 600. Tests and saved lists count.
- **End.** The pull request is on main with its runtime proof. The same agent then closes the ticket.
- **Start.** The lane lead starts a new agent for each slice that has no open blocker. The lane lead does not choose, change or explain the work. The relay replaces this step when the flag of Wayfinder is on.
- **Files.** A slice changes only its named files and their tests. A slice that adds a document also adds its line in `docs/index.md`. If it needs another file, the agent gives the slice back with the reason.
- **Main always has tests.** The runs for each push stay until the group runs are on.
- **Too large.** If a change goes over 600 lines, the agent stops and gives the slice back with a proposed cut.

## 5. The streams

20 slices need nothing and can start at once. The longest chain has 15 slices, and 5 of them are live steps.

### Records: decisions

1. **Record the rules for main and for releases.** The records hold the group run, the 15-minute rule and the release rule. The principle about a green main changes with them.
   - Files: `docs/domains/factory/decisions`, `docs/domains/platform-releases/decisions`, `docs/principles/changes/merging-is-safe.md`, `docs/principles/changes/README.md`.
   - Size: about 350 lines.
   - Proof: the document checks pass.
   - Needs: nothing.
2. **Record the rules for a merge.** The records hold the Haiku review with its measured misses, the findings that block, and the automatic reverts. One record names attached results as an exception to Fail closed, with its reason and its limit. One record names the steps that wait for the user, with their reason. Only the user accepts a weaker rule, a new right or a new secret. Only the user stops the merges, starts them, or skips one gate.
   - Files: `docs/domains/factory/decisions`, `docs/decisions`.
   - Size: about 350 lines.
   - Proof: the document checks pass.
   - Needs: Record the rules for main and for releases.
3. **Record the product and the proof of each app.** One record moves the domain Factory to Agent Factory. One record allows the Docker Compose proof of each app.
   - Files: `docs/decisions`, `docs/domains/context-map.md`.
   - Size: about 250 lines.
   - Proof: the document checks pass.
   - Needs: Record the rules for a merge.

### Measure: measure each merge

1. **Print the time from push to merge.** `harness merge-time report` prints the middle value and the slowest of 9 in 10.
   - Files: `tools/harness/src/merge-time/report.ts`.
   - Size: about 350 lines.
   - Proof: the report agrees with GitHub for three real merges.
   - Needs: nothing.
2. **Print the GitHub requests of each merge.** The report reads the call log of the `gh` wrapper.
   - Files: `tools/harness/src/merge-time/requests.ts`.
   - Size: about 250 lines.
   - Proof: the sum agrees with the log of one hour.
   - Needs: Print the time from push to merge.
3. **Show the merge times in Undercurrent.** The report posts its numbers to the cockpit data of Agent Factory.
   - Files: `tools/harness/src/merge-time/post.ts`.
   - Size: about 300 lines.
   - Proof: Undercurrent shows the same numbers as the report.
   - Needs: Print the GitHub requests of each merge.

### Checks: shorter checks of a pull request

1. **Name the tests that a change needs.** A pure function takes the changed paths and returns the jobs, with one Kotlin job for each app.
   - Files: `tools/harness/src/ci-plan/plan.ts`.
   - Size: about 400 lines.
   - Proof: the plan of ten merged changes lists each app that they touched.
   - Needs: nothing.
2. **Put static-checks and barrel-rule in one job.** The two jobs share one start and one install.
   - Files: `.github/workflows/check.yml`.
   - Size: about 250 lines.
   - Proof: one pull request shows one job for the two checks.
   - Needs: Name the tests that a change needs.
3. **Put fast and changes in the same job.** One fixed job replaces the four jobs.
   - Files: `.github/workflows/check.yml`.
   - Size: about 300 lines.
   - Proof: the fixed job takes 1.5 minutes or less.
   - Needs: Put static-checks and barrel-rule in one job.
4. **Run Lanes and Grants in two jobs.** The plan picks each job from the changed paths.
   - Files: `.github/workflows/check.yml`.
   - Size: about 300 lines.
   - Proof: a change of Grants starts no Lanes job.
   - Needs: Put fast and changes in the same job.
5. **Run the other Kotlin apps in their own jobs.** Flagger, credential-provider and agent-runtime each get one job.
   - Files: `.github/workflows/check.yml`.
   - Size: about 350 lines.
   - Proof: a change of Flagger starts the Flagger job only.
   - Needs: Run Lanes and Grants in two jobs.
6. **Split the tests of agent-runtime.** Two parts run at the same time.
   - Files: `apps/agent-runtime/build.gradle.kts`.
   - Size: about 150 lines.
   - Proof: the two parts run each test one time, and each takes 2.5 minutes or less.
   - Needs: nothing.
7. **Check only the changed domain of a documents change.** `kb-check --domain` reads one domain and the links into it.
   - Files: `tools/harness/src/kb/domain-scope.ts`.
   - Size: about 400 lines.
   - Proof: a wrong link in another domain does not show, and a wrong link in this domain does.
   - Needs: nothing.
8. **Stop the conflicts between new decision records.** A tool makes the index and the classification from the records, so two records change no shared line.
   - Files: `tools/harness/src/kb/record-index.ts`.
   - Size: about 400 lines.
   - Proof: two branches with one new record each merge with no conflict.
   - Needs: nothing.
9. **Skip the tests for a documents change.** The workflow runs only the document checks.
   - Files: `.github/workflows/check.yml`.
   - Size: about 200 lines.
   - Proof: a documents change merges with no test job.
   - Needs these slices:
     - Run the other Kotlin apps in their own jobs.
     - Check only the changed domain of a documents change.
10. **Run only the related integration tests on a pull request.** The plan picks the files, and the whole set stays for main.
   - Files: `.github/workflows/integration.yml`.
   - Size: about 350 lines.
   - Proof: a change of one command starts only the tests that use it.
   - Needs these slices:
     - Name the tests that a change needs.
     - Add the integration tests and one result.

### Main: group runs on main

1. **Declare the flag of the group run.** The flag `main-group-run` is off. The new rules for main and for releases read it.
   - Files: `infra/catalog/flags.yaml`, `tools/harness/src/main-run/flag.ts`.
   - Size: about 200 lines.
   - Proof: with the flag off, each command answers as before.
   - Needs: Record the rules for main and for releases.
2. **Pick the commit for the next group run.** A pure function picks the newest commit after 20 merges or 10 minutes.
   - Files: `tools/harness/src/main-run/pick.ts`.
   - Size: about 300 lines.
   - Proof: 19 merges wait, and the merge after that starts a run.
   - Needs: Record the rules for main and for releases.
3. **Read a group run as the state of main.** With the flag on, the red state accepts the run of a group for each commit in it.
   - Files: `tools/harness/src/judge/main-red.ts`.
   - Size: about 400 lines.
   - Proof: a real red group run shows as red for its first commit.
   - Needs: Declare the flag of the group run.
4. **Let a release accept a group run.** With the flag on, the gate needs a green whole run on the exact commit of the release.
   - Files: `.github/scripts/wait-release-gate.sh`.
   - Size: about 350 lines.
   - Proof: the gate refuses a commit that has only a later green run.
   - Needs: Declare the flag of the group run.
5. **Run the check jobs on one commit of main.** A new workflow takes the commit and runs the whole check set.
   - Files: `.github/workflows/main-suite.yml`.
   - Size: about 400 lines.
   - Proof: one started run tests the named commit.
   - Needs: Pick the commit for the next group run.
6. **Add the integration tests and one result.** One last job gives the result of the group run.
   - Files: `.github/workflows/main-suite.yml`.
   - Size: about 300 lines.
   - Proof: a failed integration test makes the result red.
   - Needs: Run the check jobs on one commit of main.
7. **Start the group runs beside the runs of today.** The picker starts the workflow and only reports. The runs for each push stay.
   - Files: `tools/harness/src/main-run/start.ts`.
   - Size: about 300 lines.
   - Proof: 20 merges start one group run, and its result agrees with the runs of today.
   - Needs these slices:
     - Declare the flag of the group run.
     - Pick the commit for the next group run.
     - Add the integration tests and one result.
8. **Stop the runs for each push to main.** The push triggers of check and integration end. This happens only after the group runs are on.
   - Files: `.github/workflows/check.yml`, `.github/workflows/integration.yml`.
   - Size: about 250 lines.
   - Proof: 20 merges start one run.
   - Needs these slices:
     - Turn on the group runs.
     - Skip the tests for a documents change.
     - Run only the related integration tests on a pull request.
9. **Let merges continue for 15 minutes on a red main.** With the flag on, merges continue. After that time only a repair or a revert merges.
   - Files: `tools/harness/src/judge/main-red-gate.ts`.
   - Size: about 200 lines.
   - Proof: minute 14 merges, and minute 16 waits.
   - Needs: Read a group run as the state of main.
10. **List the changes that can be the cause.** A pure function takes the group and the failed test, and orders the changes.
   - Files: `tools/harness/src/main-run/suspects.ts`.
   - Size: about 300 lines.
   - Proof: the order of a real red run puts the true cause in the first three.
   - Needs: Pick the commit for the next group run.
11. **Find the change that broke main.** The tool runs the failed test on each suspect in its own worktree.
   - Files: `tools/harness/src/main-run/find-change.ts`.
   - Size: about 400 lines.
   - Proof: a planted failure in a group of five names the right change.
   - Needs: List the changes that can be the cause.

### Results: attached test results

1. **Write a result for one commit.** The record holds the commit, the commands, the counts and the end code.
   - Files: `tools/harness/src/attached-results/record.ts`.
   - Size: about 250 lines.
   - Proof: a failed run cannot give a passed record.
   - Needs: Record the rules for a merge.
2. **Run the related tests and write the result.** `harness pr test` runs the tests that the plan names.
   - Files: `tools/harness/src/attached-results/run.ts`.
   - Size: about 400 lines.
   - Proof: a real branch has a record for its commit.
   - Needs these slices:
     - Write a result for one commit.
     - Name the tests that a change needs.
3. **Attach the result to the pull request.** The record reaches GitHub before the commit, and one comment shows it.
   - Files: `tools/harness/src/attached-results/attach.ts`.
   - Size: about 300 lines.
   - Proof: GitHub holds the record before the checks start.
   - Needs: Run the related tests and write the result.
4. **Say when the machine has no room.** The command reads the load and the free memory, and returns at once. It replaces the shared test lock, which lets one job run at a time.
   - Files: `tools/harness/src/attached-results/room.ts`.
   - Size: about 250 lines.
   - Proof: a busy machine gives no record, and the push continues.
   - Needs: nothing.
5. **Skip a test job that has a passed result.** The workflow reads the record for the exact commit. A sensitive change always runs its tests.
   - Files: `.github/workflows/check.yml`.
   - Size: about 350 lines.
   - Proof: an old record does not skip a job.
   - Needs these slices:
     - Attach the result to the pull request.
     - Say when the machine has no room.
     - Stop the runs for each push to main.
     - Name the sensitive paths.

### Merge: fixed merge check

1. **Name the sensitive paths.** One list holds security, secrets, rights, guards and workflows.
   - Files: `tools/harness/src/merge-check/sensitive.ts`.
   - Size: about 250 lines.
   - Proof: the list marks the sensitive changes of the last 120 merges.
   - Needs: Record the rules for a merge.
2. **Sort the review findings.** Bugs, security, broken rules and static findings block. Each other finding is a note.
   - Files: `tools/harness/src/merge-check/findings.ts`.
   - Size: about 300 lines.
   - Proof: the 222 stored findings sort with no unknown kind.
   - Needs: Record the rules for a merge.
3. **Find a weaker rule or a new right.** The check compares workflows and rulesets with main. A stricter rule passes. A weaker rule, a new right or a new secret waits for the user.
   - Files: `tools/harness/src/merge-check/weaker.ts`.
   - Size: about 400 lines.
   - Proof: of two test changes, the new right waits and the stricter rule passes.
   - Needs: Record the rules for a merge.
4. **Read the facts of one pull request.** One read gives the checks, the proof, the review and the state of main.
   - Files: `tools/harness/src/merge-check/facts.ts`.
   - Size: about 400 lines.
   - Proof: the facts of ten merged changes agree with GitHub.
   - Needs these slices:
     - Name the sensitive paths.
     - Sort the review findings.
     - Find a weaker rule or a new right.
5. **Decide a merge from the facts.** A pure function gives yes or the reasons.
   - Files: `tools/harness/src/merge-check/decide.ts`.
   - Size: about 350 lines.
   - Proof: the decisions of 20 merged changes print each reason.
   - Needs: Read the facts of one pull request.
6. **Start the review at the push.** The Haiku review starts for each new commit, one time.
   - Files: `tools/harness/src/merge-check/start-review.ts`.
   - Size: about 350 lines.
   - Proof: two pushes give two reviews, and the old one stops.
   - Needs: nothing.
7. **Read the events of one pull request.** One stream gives each change of the checks.
   - Files: `tools/harness/src/merge-check/events.ts`.
   - Size: about 400 lines.
   - Proof: a change of a check arrives with no request in between.
   - Needs: nothing.
8. **Keep one stream for each open pull request.** A lost stream starts again, and a merged pull request frees its stream.
   - Files: `tools/harness/src/merge-check/streams.ts`.
   - Size: about 350 lines.
   - Proof: a stopped stream starts again and misses no state.
   - Needs: Read the events of one pull request.
9. **Name each ready change in audit mode.** The process uses the decision and merges nothing.
   - Files: `tools/harness/src/merge-check/audit.ts`.
   - Size: about 400 lines.
   - Proof: audit mode names the same result as the judge for 20 changes.
   - Needs these slices:
     - Decide a merge from the facts.
     - Start the review at the push.
     - Keep one stream for each open pull request.
     - Let merges continue for 15 minutes on a red main.
10. **Merge each ready change.** The process calls the merge tool. The flag `factory-merge` stays off.
   - Files: `tools/harness/src/merge-check/run.ts`.
   - Size: about 300 lines.
   - Proof: with the flag on in a test, one scratch change merges.
   - Needs: Name each ready change in audit mode.
11. **Let only the user stop and start the merges.** A command stops all merges, starts them, or skips one gate. An agent gets a refusal.
   - Files: `tools/harness/src/merge-check/stop.ts`.
   - Size: about 350 lines.
   - Proof: after a stop no change merges, and an agent cannot start the merges.
   - Needs: Merge each ready change.
12. **Make the PR judge machine on kore-epyc.** The old server of this machine expired. A playbook makes a new one from git, and no agent machine can reach it. A new record changes the host from kore-vps to kore-epyc and gives the reason.
   - Files: `infra/hosts`, `docs/domains/factory/decisions`.
   - Size: about 450 lines.
   - Proof: the playbook makes the machine, and a connection from the agent machine fails.
   - Needs: Record the rules for a merge.
13. **Run the merge process on the PR judge machine.** The role installs the process as a service.
   - Files: `infra/hosts/vps/roles/judge`.
   - Size: about 400 lines.
   - Proof: the service runs, and an agent terminal cannot reach the machine.
   - Needs these slices:
     - Merge each ready change.
     - Make the PR judge machine on kore-epyc.
14. **Run the review on the PR judge machine.** The review and its key move there.
   - Files: `infra/hosts/vps/roles/judge`.
   - Size: about 350 lines.
   - Proof: a review comes from that machine for a new push.
   - Needs: Run the merge process on the PR judge machine.
15. **Remove the merge key from the machine of the agents.** The user gives the word first.
   - Files: `infra/hosts/vps/roles/agents`.
   - Size: about 200 lines.
   - Proof: an agent terminal cannot read the key.
   - Needs: Run the review on the PR judge machine.

### Reverts: automatic reverts

1. **Say if a change is live.** The check reads the paths of the production layer and the flags.
   - Files: `tools/harness/src/auto-revert/live.ts`.
   - Size: about 300 lines.
   - Proof: a change of the prod layer gives live, and an app change with its flag off gives not live.
   - Needs: Record the rules for a merge.
2. **Open the revert of a bad change.** It uses the revert code that exists. Its new flag `main-auto-revert` is off.
   - Files: `tools/harness/src/auto-revert/open.ts`, `infra/catalog/flags.yaml`.
   - Size: about 350 lines.
   - Proof: a test change on a scratch branch gets its revert.
   - Needs these slices:
     - Say if a change is live.
     - Find the change that broke main.
3. **Merge the revert of a change that is not live.** A live change gets an open revert and a message to the user.
   - Files: `tools/harness/src/auto-revert/merge.ts`.
   - Size: about 300 lines.
   - Proof: the live case merges nothing.
   - Needs these slices:
     - Open the revert of a bad change.
     - Merge each ready change.
4. **Revert up to five changes together.** This applies when the bad change is not clear.
   - Files: `tools/harness/src/auto-revert/group.ts`.
   - Size: about 350 lines.
   - Proof: five changes of a red group go away in one revert.
   - Needs: Merge the revert of a change that is not live.
5. **Merge the good changes again.** The tool tests each reverted change alone.
   - Files: `tools/harness/src/auto-revert/return.ts`.
   - Size: about 350 lines.
   - Proof: four of five changes return to main.
   - Needs: Revert up to five changes together.
6. **Give the reverted ticket to a new agent.** The ticket opens again with the failed test.
   - Files: `tools/harness/src/auto-revert/ticket.ts`.
   - Size: about 250 lines.
   - Proof: one real ticket opens one time.
   - Needs: Open the revert of a bad change.
7. **Run a failed test one more time.** A test that passes the second time counts as a chance failure.
   - Files: `tools/harness/src/main-run/chance.ts`.
   - Size: about 300 lines.
   - Proof: a test that fails one time does not make main red.
   - Needs: Pick the commit for the next group run.
8. **Stop a chance failure from blocking.** The third one in a day opens a ticket. A security test always blocks.
   - Files: `tools/harness/src/main-run/chance-limit.ts`.
   - Size: about 350 lines.
   - Proof: the third failure opens one ticket.
   - Needs: Run a failed test one more time.

### Proof: one-command start of each app

1. **Share the start and the stop of an app proof.** The code of `lanes-proof` moves to a part that each app can use.
   - Files: `tools/kore/src/app-proof/shared`, `tools/kore/src/lanes-proof`.
   - Size: about 450 lines.
   - Proof: the Lanes proof still starts and stops as before.
   - Needs: Record the product and the proof of each app.
2. **Start Grants at one commit.** `kore app-proof up grants` starts the app with its database and its mocks, and `down` removes them.
   - Files: `tools/kore/src/app-proof/grants`.
   - Size: about 400 lines.
   - Proof: two runs at the same time use different ports and leave nothing.
   - Needs: Share the start and the stop of an app proof.
3. **Start Flagger at one commit.** `kore app-proof up flagger` starts the app with its database and its mocks, and `down` removes them.
   - Files: `tools/kore/src/app-proof/flagger`.
   - Size: about 400 lines.
   - Proof: two runs at the same time use different ports and leave nothing.
   - Needs: Share the start and the stop of an app proof.
4. **Start credential-provider at one commit.** `kore app-proof up credential-provider` starts the app with its database and its mocks, and `down` removes them.
   - Files: `tools/kore/src/app-proof/credential-provider`.
   - Size: about 400 lines.
   - Proof: two runs at the same time use different ports and leave nothing.
   - Needs: Share the start and the stop of an app proof.
5. **Start agent-runtime at one commit.** `kore app-proof up agent-runtime` starts the app with its database, and `down` removes them.
   - Files: `tools/kore/src/app-proof/agent-runtime`.
   - Size: about 400 lines.
   - Proof: two runs at the same time use different ports and leave nothing.
   - Needs: Share the start and the stop of an app proof.
6. **Sign in to the proof of agent-runtime.** A mock gives one user with the right and one user without it.
   - Files: `tools/kore/src/app-proof/agent-runtime/identity.ts`.
   - Size: about 300 lines.
   - Proof: the first user gets an answer and the second gets a refusal.
   - Needs: Start agent-runtime at one commit.
7. **Start Undercurrent at one commit.** `kore app-proof up undercurrent` starts the app with its database, and `down` removes them.
   - Files: `tools/kore/src/app-proof/undercurrent`.
   - Size: about 400 lines.
   - Proof: two runs at the same time use different ports and leave nothing.
   - Needs: Share the start and the stop of an app proof.
8. **Sign in to the proof of Undercurrent.** A mock gives one user with the right and one user without it.
   - Files: `tools/kore/src/app-proof/undercurrent/identity.ts`.
   - Size: about 300 lines.
   - Proof: the first user gets an answer and the second gets a refusal.
   - Needs: Start Undercurrent at one commit.
9. **Start secrets-api at one commit.** `kore app-proof up secrets-api` starts the app with its database and its mocks, and `down` removes them.
   - Files: `tools/kore/src/app-proof/secrets-api`.
   - Size: about 350 lines.
   - Proof: two runs at the same time use different ports and leave nothing.
   - Needs: Share the start and the stop of an app proof.
10. **Start the reference app at one commit.** `kore app-proof up reference` starts the app with its database and its mocks, and `down` removes them.
   - Files: `tools/kore/src/app-proof/reference`.
   - Size: about 250 lines.
   - Proof: two runs at the same time use different ports and leave nothing.
   - Needs: Share the start and the stop of an app proof.

### Layers: the version of each environment

1. **Read the version from the environment file.** `environment.yaml` can name the version of the two shared folders.
   - Files: `tools/kore/src/platform/shared-version.ts`.
   - Size: about 300 lines.
   - Proof: a wrong version gets a refusal that names the fix.
   - Needs: Record the rules for main and for releases.
2. **Use the version in the render.** An empty value keeps the behavior of today.
   - Files: `infra/charts/golden-path-delivery`, `tools/kore/src/platform/shared-version-args.ts`.
   - Size: about 350 lines.
   - Proof: the render of each environment is the same as before.
   - Needs: Read the version from the environment file.
3. **Refuse a production change outside its layer.** A check names a change that reaches production from another path.
   - Files: `tools/harness/src/merge-check/prod-layer.ts`.
   - Size: about 300 lines.
   - Proof: a change of the shared chart passes, because prod names its version.
   - Needs: Use the version in the render.

### Code rules: linters, migrations and skills

1. **Check Flagger with the Kotlin linters.** detekt, ktlint and ktfmt read only the changed files.
   - Files: `apps/flagger/build.gradle.kts`.
   - Size: about 450 lines.
   - Proof: a wrong format in a changed file fails.
   - Needs: nothing.
2. **Check the main code of Lanes with the Kotlin linters.** The list of old findings has 540 lines at most. If it needs more, this slice turns on fewer rules.
   - Files: `apps/lanes/build.gradle.kts`, `apps/lanes/detekt-baseline-main.xml`.
   - Size: about 600 lines.
   - Proof: a wrong format in a changed file fails.
   - Needs: nothing.
3. **Check the tests of Lanes with the Kotlin linters.** The same limit for the list applies.
   - Files: `apps/lanes/build.gradle.kts`, `apps/lanes/detekt-baseline-test.xml`.
   - Size: about 600 lines.
   - Proof: a swallowed error in a changed test fails.
   - Needs: Check the main code of Lanes with the Kotlin linters.
4. **Check the main code of agent-runtime with the Kotlin linters.** The list of old findings has 540 lines at most. If it needs more, this slice turns on fewer rules.
   - Files: `apps/agent-runtime/build.gradle.kts`, `apps/agent-runtime/detekt-baseline-main.xml`.
   - Size: about 600 lines.
   - Proof: a wrong format in a changed file fails.
   - Needs: Split the tests of agent-runtime.
5. **Check the tests of agent-runtime with the Kotlin linters.** The same limit for the list applies.
   - Files: `apps/agent-runtime/build.gradle.kts`, `apps/agent-runtime/detekt-baseline-test.xml`.
   - Size: about 600 lines.
   - Proof: a swallowed error in a changed test fails.
   - Needs: Check the main code of agent-runtime with the Kotlin linters.
6. **Check credential-provider with the Kotlin linters.** The same rules as Flagger.
   - Files: `apps/credential-provider/build.gradle.kts`.
   - Size: about 250 lines.
   - Proof: a wrong format in a changed file fails.
   - Needs: nothing.
7. **Check the Kotlin template with the linters.** Each new app starts with the same rules as Grants.
   - Files: `templates/kotlin-bff/build.gradle.kts`.
   - Size: about 300 lines.
   - Proof: an app made from the template fails on a wrong format.
   - Needs: nothing.
8. **Let a list of old findings only shrink.** A check compares each list with main. It reads the lists of detekt and Knip.
   - Files: `tools/harness/src/code-rules/baseline.ts`.
   - Size: about 250 lines.
   - Proof: one added line fails, and one removed line passes.
   - Needs: nothing.
9. **Decide if a migration runs in a transaction.** The tool reads the file and its Flyway settings.
   - Files: `tools/harness/src/migration-rules/transaction.ts`.
   - Size: about 250 lines.
   - Proof: a file with CONCURRENTLY gives no transaction.
   - Needs: nothing.
10. **Check each new migration with squawk.** The tool reads only new files.
   - Files: `tools/harness/src/migration-rules/check.ts`.
   - Size: about 350 lines.
   - Proof: a new index with CONCURRENTLY passes, and a dropped column fails.
   - Needs: Decide if a migration runs in a transaction.
11. **Set the time limits of the Grants migration.** A lock limit, a statement limit and a lock outside a transaction.
   - Files: `apps/grants/src/main`.
   - Size: about 150 lines.
   - Proof: an index with CONCURRENTLY builds in a real database.
   - Needs: nothing.
12. **Set the time limits of the Flagger migration.** The same limits as Grants.
   - Files: `apps/flagger/src/main`.
   - Size: about 150 lines.
   - Proof: an index with CONCURRENTLY builds in a real database.
   - Needs: nothing.
13. **Compare the findings of Knip with a saved list.** Knip finds files, exports and packages that nothing uses. Only a new finding fails.
   - Files: `tools/harness/src/unused-code`, `.mise.toml`.
   - Size: about 350 lines.
   - Proof: one new finding fails, and one removed finding passes.
   - Needs: nothing.
14. **Refuse new unused code in the harness.** The settings remove the wrong findings first, and the list holds the others.
   - Files: `tools/harness/knip.json`, `tools/harness/knip-list.json`.
   - Size: about 550 lines.
   - Proof: a new export with no user fails, and the code of main passes.
   - Needs: Compare the findings of Knip with a saved list.
15. **Refuse new unused code in the kore tool.** The same check, with the settings of this package.
   - Files: `tools/kore/knip.json`.
   - Size: about 550 lines.
   - Proof: a new export with no user fails, and the code of main passes.
   - Needs: Refuse new unused code in the harness.
16. **Refuse new unused code in the Undercurrent frontend.** The same check, with the settings of this package.
   - Files: `apps/undercurrent/frontend/knip.json`.
   - Size: about 300 lines.
   - Proof: a component with no user fails, and the code of main passes.
   - Needs: Refuse new unused code in the harness.
17. **Refuse new unused code in the small apps.** The same check covers the reference app, secrets-api and the frontend template.
   - Files: `apps/reference/knip.json`, `apps/secrets-api/knip.json`, `templates/static-frontend/knip.json`.
   - Size: about 300 lines.
   - Proof: a file with no user fails in each of the three.
   - Needs: Refuse new unused code in the harness.
18. **Add the review skill for TypeScript.** The writer and the reviewer load it only for TypeScript.
   - Files: `skills/review-typescript`.
   - Size: about 250 lines.
   - Proof: a documents change loads no skill.
   - Needs: nothing.
19. **Add the review skill for Kotlin.** The writer and the reviewer load it only for Kotlin.
   - Files: `skills/review-kotlin`.
   - Size: about 250 lines.
   - Proof: a TypeScript change does not load it.
   - Needs: nothing.

### Live: live steps

1. **Prove the group runs.** Compare 40 merges of group runs with the runs for each push.
   - Files: `docs/domains/factory/findings/group-runs.md`.
   - Size: about 100 lines.
   - Proof: two group runs cover 40 merges.
   - Needs these slices:
     - Read a group run as the state of main.
     - Let a release accept a group run.
     - Start the group runs beside the runs of today.
     - Let merges continue for 15 minutes on a red main.
     - Print the time from push to merge.
2. **Turn on the group runs.** The flag goes on after the proof.
   - Files: `infra/environments/local/environment.yaml`.
   - Size: about 100 lines.
   - Proof: the next 20 merges start one run.
   - Needs: Prove the group runs.
3. **Prove the merge check.** Compare audit mode with the judge.
   - Files: `docs/domains/factory/findings/merge-check.md`.
   - Size: about 100 lines.
   - Proof: 50 merges have no wrong yes.
   - Needs these slices:
     - Let only the user stop and start the merges.
     - Remove the merge key from the machine of the agents.
     - Skip a test job that has a passed result.
     - Turn on the group runs.
4. **Turn on the merge check.** Start with changes that are not sensitive.
   - Files: `infra/environments/local/environment.yaml`.
   - Size: about 100 lines.
   - Proof: one normal change merges with no person.
   - Needs: Prove the merge check.
5. **Prove the automatic reverts.** Use one planted failure.
   - Files: `docs/domains/factory/findings/automatic-reverts.md`.
   - Size: about 100 lines.
   - Proof: the planted change goes away with no person.
   - Needs these slices:
     - Merge the good changes again.
     - Give the reverted ticket to a new agent.
     - Stop a chance failure from blocking.
     - Turn on the merge check.
6. **Turn on the automatic reverts.** The flag goes on after the proof.
   - Files: `infra/environments/local/environment.yaml`.
   - Size: about 100 lines.
   - Proof: the tool reports that it waits for a red main.
   - Needs: Prove the automatic reverts.
7. **Prove the fixed version on nonprod.** Nonprod names a version for a short test, and then follows main again.
   - Files: `docs/domains/factory/findings/fixed-version.md`.
   - Size: about 100 lines.
   - Proof: a merge of the shared chart changes nothing during the test.
   - Needs: Refuse a production change outside its layer.
8. **Fix the version of production.** Prod names its version, and nonprod still follows main. The user gives the word first.
   - Files: `infra/environments/prod/environment.yaml`.
   - Size: about 100 lines.
   - Proof: a merge of the shared chart changes nonprod only.
   - Needs: Prove the fixed version on nonprod.
9. **Run one hour at 200 merges.** Use scratch changes, and ask the user for the time first.
   - Files: `docs/domains/factory/findings/five-minute-merges.md`.
   - Size: about 100 lines.
   - Proof: 9 of 10 merge in less than 5 minutes.
   - Needs these slices:
     - Turn on the merge check.
     - Turn on the automatic reverts.
     - Split the tests of agent-runtime.
     - Stop the runs for each push to main.
