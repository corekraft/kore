---
summary: Implements ADR 0186 behind factory-orchestrator: a step no rule decides goes from the orchestrator role to the advisor with a fixed handoff, in place of a judgment pane.
hypothesis: Routing a stalled step through the orchestrator role's fixed handoff to the advisor removes guessed recovery routes and keeps the sequencer deterministic.
expected-outcome: Every stalled step in the window reaches the advisor with criteria, stop reason, branch, diff and done, unverified and remaining work, and no judgment pane is spawned.
measurement: Read the ledger's stall, handoff and decision events for 14 days after factory-orchestrator turns on in local.
safety-pattern: feature-flagged
date: 2026-11-24
issue: https://github.com/corekraft/kore/issues/2020
outcome: inconclusive
---

# Idea 0091: The sequencer hands a stalled step to the orchestrator and the advisor

## Outcome

- Result: inconclusive
- Kind: verification
- Source: owner-waiver
- Evidence: https://github.com/corekraft/kore/issues/2020#issuecomment-7330791359
- Recorded: 2026-12-01

RETIRED BY THE OWNER, NEVER MEASURED: the orchestrator tick and the orchestrator role are retired for good (#1921; removal in #2668), so factory-orchestrator never turns on and the 14-day window never ran. Written by hand on the owner's instruction, with no follow-up idea.
