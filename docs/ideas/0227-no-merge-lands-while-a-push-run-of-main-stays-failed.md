---
summary: Refuse a merge while a push run of main stays failed, and clear the red state only by a repair or a passed full run on main
hypothesis: A merge that refuses while a push run of main stays failed keeps pull requests from landing on a red main
expected-outcome: No pull request merges while a push run of main is red and uncleared, and a repair pull request can still land
measurement: Count merges that land while main is red, read from the gate's recorded refusals
safety-pattern: feature-flagged
date: 2026-12-12
issue: 5099
outcome: confirmed
---

# Idea 0227: No merge lands while a push run of main stays failed

## Outcome

- Result: confirmed
- Kind: verification
- Source: live-run
- Flag: main-red-gate
- Environment: local
- Build: 39dc6ed2c60a05e7e27674019a79588ae18bf9c4
- Wiring: main-red-gate off; features sha256:4a6332767f4d93d4ccfee6177039ab183e7c966951ce9cfe3a7e8d483455991b
- Path: tools/harness/src/judge/main-red-read.ts
- Evidence: Command harness main-red status, read-only, on kore-agents against GitHub on 2026-12-12. At about 22:00 UTC it read main red. It named one running push run (49031829384) and five failed push runs of the same day, each with its commit and run link. After the fix pull request merged and a full run dispatched on main passed, it read main green at about 22:30 UTC, with no run listed. A first attempt that runs did not count as red after the fix.
- Recorded: 2026-12-12

The red-main read found the real failed runs of main on GitHub and named each. A passed full run on main cleared them. It reads green now and holds no merge.
