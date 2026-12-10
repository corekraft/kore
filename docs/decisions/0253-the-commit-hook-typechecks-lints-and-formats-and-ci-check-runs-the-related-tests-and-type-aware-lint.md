---
status: accepted
scope: platform
summary: With the related-tests and type-aware lint flags on, the commit hook typechecks, lints and formats, and CI check runs the related unit tests and the type-aware lint; the evidence flag moves the checks that pr open starts to the evidence workflow.
date: 2026-12-10
last-verified: 2026-12-10
---

# ADR 0253: The commit hook typechecks, lints and formats, and CI check runs the related tests and type-aware lint

Source: [Run the CPU-heavy checks on CI, not on the agent host](https://github.com/corekraft/kore/issues/4298), and the staged split in [Decision: Should the factory move typecheck, type-aware lint and related unit tests from the host to CI `check`?](https://github.com/corekraft/kore/issues/4307). The owner approved the stage that changes the AGENTS.md rule on 2026-12-09.

Refines: [The commit hook runs a changed file's own specs, not every spec that imports it](0236-the-commit-hook-runs-a-changed-file-s-own-specs-not-every-spec-that-imports-it.md). Its sentence "This refines the rule that the unit tests related to the change pass before each commit" is refined here: with the flag on, the related unit tests move to CI check. Its statement "Typecheck still covers it at commit" stands.

## Context

On kore-agents the CPU goes to checks that run on the host in each worktree, not to the agent sessions. The first CPU sample, on the split ticket, counted 5928 CPU seconds for `vitest` under `test-related` in one hour, the largest single cost.

Before this decision, the commit hook ran typecheck, lint, format and the related unit tests on the host at every commit. CI check ran the typecheck, the lint and the related unit tests again on each pull request. It never ran format.

## Decision

With the four flags on in the local overlay (`related-tests-in-ci`, `type-aware-lint-in-ci`, `evidence-in-ci` and `evidence-on-actions`), the checks run as follows.

1. **Typecheck stays at commit.** The commit hook typechecks `tools/kore` when a commit changes it, and `tools/harness` when a commit changes it. A commit that changes `apps/` or the `infra/` folders `apis`, `catalog`, `charts`, `environments`, `observability`, `policies` or `tofu` typechecks `tools/kore`.
2. **Plain lint and format stay at commit.** The commit hook runs oxlint without type-aware rules on the staged TypeScript under `tools/kore/src`, `tools/harness/src` and `tools/harness/tests`, then runs prettier on it, which writes the formatted file into the commit. The post-edit hook runs the same plain oxlint, and a prettier format check, on each TypeScript file an agent edits under `tools/kore/src`, `tools/harness/src` or `tools/harness/tests`. No CI job checks format.
3. **Type-aware lint moves to CI check.** The commit hook runs no type-aware lint. CI check runs the type-aware lint of each changed package.
4. **Related unit tests move to CI check.** The commit hook runs no related unit tests, except in two cases that stay in the hook. A commit that deletes a file runs the related unit tests, because CI check sees no deleted file. A commit that changes a package's config file (`package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.ts`, or kore's `src/test-setup-support.ts`) runs that package's whole unit suite, because such a file can change every spec.
5. **CI check runs each source file's related tests.** For each changed source file, CI check runs its own specs, or, for a file with none, the specs that import it. A test-support file (`*-support.ts`) runs only its own specs, if any, and never the specs that import it, because it is a fixture and not code under test. A failing related test fails CI check. CI check sets `KORE_CI_CHECK`, so it keeps every related spec even with the flag on. CI check reads only the files a change adds, copies, modifies or renames. A change that only deletes files therefore runs no typecheck, lint or test in CI check. The commit hook runs the related tests of a deleted file, and CI full runs the full suites.
6. **The writer's local run names its specs.** With the flag on, `mise run test-related <files>` runs only the spec files among the files it is given, so a writer sees a new test fail before it pushes. The exception is a named package config file (`package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.ts`, or kore's `src/test-setup-support.ts`), which runs that package's whole unit suite, as it does in the commit hook.
7. **The evidence checks run in the workflow.** With `evidence-in-ci` and `evidence-on-actions` on, `pr open` and `pr evidence` start the evidence workflow for their `--run` checks, so those checks run on GitHub, not on the host. `pr evidence --args-json` still runs them on the host. This changes where the checks run, not what they check.
8. **The full suites stay in CI full.** The full unit suites and coverage run once per landing in CI full, and the judge merges no head without a green full run.
9. **Each flag turns on only after its recorded proof.** The four flags are on in local. They were turned on by [feat(harness): turn evidence-on-actions on in local](https://github.com/corekraft/kore/pull/4160), [chore(flags): turn type-aware-lint-in-ci on in local](https://github.com/corekraft/kore/pull/4499), [chore(flags): turn related-tests-in-ci on in local](https://github.com/corekraft/kore/pull/4622) and [chore(flags): turn evidence-in-ci on in local](https://github.com/corekraft/kore/pull/4625).

## One-hour samples

Both samples ran for one hour on kore-agents with the CPU sampler. Each comment that corrects the first one is quoted below.

### related-tests-in-ci

The baseline started at 17:16Z, before the flag. The flag-on sample started at 18:41:33Z, after [chore(flags): turn related-tests-in-ci on in local](https://github.com/corekraft/kore/pull/4622). The results are on [Typecheck stage 3: run no related unit tests in the commit hook behind an off flag](https://github.com/corekraft/kore/issues/4544).

| CPU seconds                             | Baseline | Flag on |
| --------------------------------------- | -------- | ------- |
| Total, without the sampler              | 16859    | 16442   |
| `vitest`                                | 3818     | 4297    |
| `vitest-integration`                    | 96       | 223     |
| `tsc`                                   | 1857     | 1193    |
| `tsgolint`                              | 1691     | 353     |
| `oxlint`                                | 428      | 51      |
| `prettier`                              | 2088     | 1775    |
| Judge precheck                          | 2532     | 2443    |
| Other harness commands                  | 2476     | 3743    |
| All writer sessions with their children | 12859    | 8824    |

The sample for `related-tests-in-ci` measured no saving in `vitest` CPU time. `vitest` CPU rose from 3818 to 4297 seconds. The sample's comment says: "The `vitest` CPU time did not fall. This hour does not show a saving from the flag."

The comment also says: "This flag keeps the typecheck and the lint. Thus it does not cause the lower `tsc`, `tsgolint` and `oxlint` times." It gives a possible cause for those lower times: "more worktrees now have the activation of `type-aware-lint-in-ci`."

The writer CPU time fell by 31%, and the count of new writer sessions fell by 20%. The comment calls that figure rough, because sessions from before each hour also use CPU.

The `check` runs of the repository were 54 baseline and 55 flag on. Failures fell from 7 to 0. The comment says the other 9 runs in the flag-on hour were release-please runs that waited for approval.

The comment also says: "A later sample, when each branch contains the activation, can measure the saving."

**Correction.** This comment first said that `pr evidence` runs on the host. The correction on this ticket reads:

> A correction to the one-hour comment above. It said that `pr evidence` runs on the host. That is wrong. With `evidence-on-actions` on in local, `pr evidence` already started the workflow. Only the checks of `pr open` ran on the host. The [one-hour result on the evidence-in-ci ticket](https://github.com/corekraft/kore/issues/4414) has the later numbers.

The sample therefore does not show where the remaining `vitest` time comes from.

**Limits.** One hour is one reading. A worktree reads its own overlay, so a branch from before the activation still runs all its related tests. The second hour had 14 other new sessions on kore-agents, and no host load was recorded in either hour.

### evidence-in-ci

The flag-off sample ran from 18:41:33Z. The flag-on sample started at 20:06Z, after [chore(flags): turn evidence-in-ci on in local](https://github.com/corekraft/kore/pull/4625). The results are on [Run pr evidence in the evidence workflow, not on the agent host](https://github.com/corekraft/kore/issues/4414).

| CPU seconds                             | Flag off | Flag on |
| --------------------------------------- | -------- | ------- |
| Total, without the sampler              | 16442    | 14998   |
| `vitest`                                | 4297     | 2028    |
| `vitest-integration`                    | 223      | 178     |
| `tsc`                                   | 1193     | 1575    |
| `tsgolint`                              | 353      | 971     |
| `oxlint`                                | 51       | 158     |
| `prettier`                              | 1775     | 1702    |
| Judge precheck                          | 2443     | 2165    |
| Other harness commands                  | 3743     | 3857    |
| All writer sessions with their children | 8824     | 7507    |

| Evidence runs                                  | Flag off | Flag on |
| ---------------------------------------------- | -------- | ------- |
| `pr open` commands with `--run` on kore-agents | 11       | 14      |
| Of those, commands that show a workflow run    | 0        | 6       |

The total CPU time fell by 9%, from 16442 to 14998 seconds. **This flag does not explain all of that fall.** It changes only the checks that `pr open` starts. More branches now contain the activation of `related-tests-in-ci`, which the comment gives as a likely second cause. `tsc` and `tsgolint` rose, and the sample does not show why.

In the flag-on hour, 8 `pr open` commands show no workflow run. Some stopped at a pattern mismatch before any run. For the others, the output does not show the route.

**Correction.** The correction on this ticket reads:

> A correction to the other ticket. My [comment on the related-tests-in-ci ticket](https://github.com/corekraft/kore/issues/4544) said that `pr evidence` runs on the host. That is wrong. With `evidence-on-actions` on in local, `pr evidence` already started the workflow before this flag. This flag changes only the checks that `pr open` starts.

**Limits.** The two samples are single hours with different tickets. The 5-minute load was 9.55 at the start of the second hour and 23.78 at its end.

## Consequences

- With the flag on, a commit does not run the related unit tests. A break that only a related spec finds reaches the author after the push. CI check stops the merge before it lands for a change that adds, copies, modifies or renames a file. A change that only deletes files gets no typecheck, lint or test in CI check, so the commit hook's related tests and CI full catch what remains, and `judge merge` refuses a head with no green full run.
- Typecheck still runs at commit. A type-aware lint error is found in CI check, after the push.
- The saving from `related-tests-in-ci` is not yet measured. The sample that can measure it needs each branch to contain the activation.
- Neither flag's share of the 9% fall in total CPU time is known, because the samples were taken in different hours with different branches.
