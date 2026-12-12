---
summary: The judge precheck refuses a full run that did not merge main
hypothesis: A full run that never merged main is refused by the judge precheck before it counts as a green run
expected-outcome: In enforce mode the merged-result item refuses a full run with no merge step and names the job, the step and the fix
measurement: The merged-result item on the real full runs of [judge checks that a full run merged main, audit first](https://github.com/corekraft/kore/pull/5107) and [refuse a merge while a push run of main is red](https://github.com/corekraft/kore/pull/5109), read in audit mode
safety-pattern: feature-flagged
date: 2026-12-12
issue: 5101
outcome: confirmed
---

# Idea 0226: The judge precheck refuses a full run with no merge step

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: judge-merged-result
- Environment: local
- Build: 52d686d097ad1ad0593a0d8859f9ee9979c1a29d
- Wiring: judge-merged-result off; features sha256:7ca776e18ccc34fac5da7608af673641e3f3e12a2bd603a3f07b0d33f060166b
- Path: tools/harness/src/judge/full-run-merge.ts
- Evidence: Judge precheck, read-only, on kore-agents against GitHub on 2026-12-12. [judge checks that a full run merged main, audit first](https://github.com/corekraft/kore/pull/5107), head 6d4577a2, full run with no merge step: the merged-result item failed in audit mode and named the unit-kore job and the fix. [refuse a merge while a push run of main is red](https://github.com/corekraft/kore/pull/5109), head 318bca7d, full run with the merge step: the merged-result item passed in audit mode. Audit mode refused nothing.
- Recorded: 2026-12-12

The merged-result check read the steps of the real full runs on GitHub. It failed in audit mode on a run with no merge step and passed on a run with the step. It refused nothing.
