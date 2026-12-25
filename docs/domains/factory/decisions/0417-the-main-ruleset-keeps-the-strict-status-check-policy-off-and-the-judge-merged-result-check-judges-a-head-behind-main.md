---
status: accepted
summary: The declared main ruleset keeps the strict status check policy off, as the live ruleset does, so a head behind main is checked only by the judge's merge path.
date: 2026-12-25
last-verified: 2026-12-25
---

# ADR 0417: The main ruleset keeps the strict status check policy off, and the judge's merged-result check judges a head behind main

Source: [The declared main ruleset says strict true, live is false](https://github.com/corekraft/kore/issues/6047)

Corrects: [The judge approves a pull request through its own tool before it merges](0109-the-judge-approves-a-pull-request-through-its-own-tool-before-it-merges.md), in its consequence about the ruleset's up-to-date rule.

## Context

The declared main ruleset in `.github/rulesets/main.json` had the strict status check policy on. The live ruleset had it off. With the policy off, an open pull request does not run its checks again after each merge to main.

## Decision

The declared main ruleset keeps `strict_required_status_checks_policy` off, as the live ruleset does. owner-main decided this on 2026-12-23. The owner approved it on 2026-12-25. A person made the edit.

## What covers a head behind main

With the policy off, the ruleset does not refuse a head that is behind main. The judge's merge path checks it. As the code reads on this head:

- The merged-result check. Its flag is `judge-merged-result`, on in `infra/environments/local/environment.yaml` line 159. With the flag off, the checklist item is audit (`tools/harness/src/cli/judge-modes.ts` lines 26-31). The check reads the full run whose head commit equals the pull request's head (`tools/harness/src/judge/full-run.ts` line 68). The step "Merge origin/main into the branch" must conclude success in `unit-kore`, `unit-harness` and `static-checks` (`tools/harness/src/judge/full-run-merge.ts` lines 7-13 and 69-86). Every precheck of a pull request of this repository sets this check (`tools/harness/src/judge/precheck-checks.ts` line 49, `mergedResult: true`). The precheck of an app repository does not set it.
- The main-red gate. Its flag is `main-red-gate`, on in `infra/environments/local/environment.yaml` line 158. Its rule is `main-red`, mode `enforce` in `.claude/guardrails.yaml` line 47. It refuses a merge while a push run of main has failed, unless the head is named as a repair and its full run passed (`tools/harness/src/judge/main-red-gate.ts` lines 78-101).

Both run in `harness judge merge` (`tools/harness/src/cli/judge-merge-commands.ts` lines 221-233). `harness queue merge` lands through the same command (`tools/harness/src/cli/queue-merge-land.ts` line 46).

## What they do not cover

- The merged-result check tests main as it was when the full run merged it. It does not compare that main commit with the current main. A push to main after the full run is not seen.
- The judge reads `mergeStateStatus` only to word a refusal after `gh pr merge` fails (`tools/harness/src/cli/judge-merge-commands.ts` lines 149-165 and 205). It does not refuse a behind head before the merge.
- A pull request that touches hostnames is refused while it is behind main (`tools/harness/src/judge/hostname-claims.ts` lines 155-171). That refusal covers only such pull requests.
- A merge made outside the judge. The harness does not check the merge button on GitHub. It does not check a merge from a shell with no role. In a pane with a role, the role guard refuses a raw merge call: `gh pr merge`, `gh api` calls to a merge or review endpoint, and merge or review GraphQL mutations (`tools/harness/src/hook/guard-role-merge.ts` lines 99-137). Its refusal names the role (`tools/harness/src/hook/guard-role-delivery.ts` lines 16-21 and 168-170). It applies only when a role is bound to the shell; with no role it returns no finding (`tools/harness/src/hook/guard-role.ts` lines 38-45 and 168-171).

## Consequences

- A merge made through the judge carries the checks above. A merge made outside the judge carries none of them.
- The ruleset's stale-review rule and the merge's `--match-head-commit` still refuse a head nobody verified.
