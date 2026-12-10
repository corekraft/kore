---
summary: flag-activate-accepts-clearance works in local
hypothesis: With flag-activate-accepts-clearance on in local, flag activate accepts a release-gate clearance of local proof for a non-local environment, and with it off the same clearance is refused.
expected-outcome: flag activate exits 0 and turns autoscaling-defaults on in managed-example with the flag on, and exits 1 and changes nothing with the flag off.
measurement: Replay in throwaway clones with no cluster: read the exit code, the managed-example overlay and the flag.activated ledger event of each flag activate run.
safety-pattern: dark-launched
date: 2026-12-10
issue: 4636
---

# Idea 0207: flag-activate-accepts-clearance works in local
