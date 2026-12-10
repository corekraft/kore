---
summary: pr open runs its evidence in the workflow while evidence-in-ci is on in local
hypothesis: With evidence-in-ci on in local, pr open starts the evidence workflow and makes no checkout under .kore/evidence for its pull request
expected-outcome: The evidence workflow run starts, the kore/evidence status and the Evidence section appear on the head, and no .kore/evidence checkout is made
measurement: Run pr open on a proof pull request with the flag on in the worktree, then list .kore/evidence and read the workflow run and the head's status
safety-pattern: dark-launched
date: 2026-12-10
issue: https://github.com/corekraft/kore/issues/4614
---

# Idea 0208: evidence-in-ci works in local (live run)
