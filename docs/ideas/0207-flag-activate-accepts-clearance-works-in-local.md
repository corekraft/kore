---
summary: flag-activate-accepts-clearance works in local
hypothesis: With flag-activate-accepts-clearance on in local, flag activate accepts a release-gate clearance of local proof for a non-local environment, and with it off the same clearance is refused.
expected-outcome: flag activate exits 0 and turns autoscaling-defaults on in managed-example with the flag on, and exits 1 and changes nothing with the flag off.
measurement: Replay in throwaway clones with no cluster: read the exit code, the managed-example overlay and the flag.activated ledger event of each flag activate run.
safety-pattern: dark-launched
date: 2026-12-10
issue: 4636
outcome: confirmed
---

# Idea 0207: flag-activate-accepts-clearance works in local

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: flag-activate-accepts-clearance
- Environment: local
- Build: 21a9bbe117d25a2af4716071e15cd7b7571818ab
- Wiring: flag-activate-accepts-clearance on; features sha256:cdede76c4f5a3fa3ca4d4427c4a33be46443f00e37eaca37463d4fd03fd3993a
- Path: tools/harness/src/flag/clearance.ts
- Evidence: Replay on files by the evidence-activation lead on kore-agents, no cluster and no stub, at commit 8bd1d312c5e9140c2045214080e55c019aa28b8c (later commits change only docs). Two throwaway clones under .kore/replay, each with its own bundle built by tools/harness/build.mjs, KORE_ROOT set to the clone and KORE_HARNESS_BUNDLE unset. Inputs made by hand: fixture idea 9001-clearance-replay-fixture, a release-gate-clearance record of autoscaling-defaults in local (not a real release gate record), and the flag-activate-accepts-clearance false line in the flag-off clone. Command: flag activate autoscaling-defaults --environment managed-example. Flag on without the fixture: exit 1, overlay unchanged, no event. Flag on with the fixture: exit 0, overlay true, one flag.activated event in the clone ledger. Flag off with the fixture: exit 1, overlay unchanged, no event. The shared ledger had no line for that label before or after.
- Recorded: 2026-12-10

With flag-activate-accepts-clearance on, flag activate accepts a release-gate clearance of local proof and turns autoscaling-defaults on in managed-example in a throwaway clone; with it off, the same clearance is refused. This proves the harness decision on a hand-made clearance record, not that a release gate produces one.
