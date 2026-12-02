---
summary: Follow up on idea 0042 after a inconclusive outcome
hypothesis: After a inconclusive outcome on idea 0042, revisit: A one-line contributor-guide note about reading the flow report lowers metrics.sessionsPerIdea. This claim is deliberately wrong: a docs note cannot lower sessions per idea, and the proof on issue 225 expects it to be refuted and reverted.
expected-outcome: metrics.sessionsPerIdea falls over a 1 day window. The proof expects it not to, so the evaluation reads refuted and the change is reverted.
measurement: metrics.sessionsPerIdea from harness flow report, the 1 day after the change against the 1 day before. Proof idea for issue 225; it changes only a line of documentation.
safety-pattern: no-behaviour-change
date: 2026-11-20
parent: 0042
outcome: inconclusive
---

# Idea 0050: Follow up: Proof for 225: a deliberately wrong claim about sessions per idea

## Outcome

- Result: inconclusive
- Kind: verification
- Source: owner-waiver
- Evidence: https://github.com/corekraft/kore/issues/225#issuecomment-7330600290
- Recorded: 2026-12-01

RETIRED BY THE OWNER, NEVER MEASURED: issue 225, the closed-loop proof this idea served, was closed as not planned because the orchestrator tick it proved is retired for good (#1921; removal in #2668). Written by hand on the owner's instruction, with no follow-up idea.
