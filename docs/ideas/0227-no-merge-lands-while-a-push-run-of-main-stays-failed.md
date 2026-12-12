---
summary: Refuse a merge while a push run of main stays failed, and clear the red state only by a repair or a passed full run on main
hypothesis: The red-state read names each failed push run of main with its commit and run link, a passed full run dispatched on main clears them, and a first attempt that still runs does not count as red
expected-outcome: The read names each failed push run of main with its commit and run link, and reads green once a passed full run dispatched on main clears them
measurement: Read the main-red status output on a red main and on a green main; the audit records of real merges, read later, show whether any merge lands on a red main
safety-pattern: dark-launched
date: 2026-12-12
issue: 5099
outcome: confirmed
---

# Idea 0227: No merge lands while a push run of main stays failed

The gate runs in audit mode, so it refuses nothing: it records the refusal it would give. The audit records of real merges are the later proof that no merge lands on a red main, and the move of the guardrail main-red to enforce waits for them.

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
