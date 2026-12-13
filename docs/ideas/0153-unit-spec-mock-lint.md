---
summary: An ESLint rule flags a unit spec that leaves a behaving dependency real, so the writer fixes it before the judge sees it
hypothesis: An ESLint rule in tools/harness and tools/kore flags a unit spec when the unit or the spec imports a behaving value without vi.mock. The rule also flags a spec that mocks a path that does not resolve, or that starts a real process. It reports only the faults that the merge base does not have. The writer then fixes them before the judge sees them.
expected-outcome: In the replay, the rule catches at least 46 of the 55 unit-spec-not-isolated send-backs. It flags at most 1 of the 60 clean pull requests in error. After it is on, send-backs in that family fall to 2 or fewer in 28 days.
measurement: Replay the rule on the 55 send-back heads and the 60 clean heads from the send-back friction analysis. Then read sendBacksPerMergedChange.current for 28 days and count the send-backs whose reason names a real collaborator or a missing vi.mock.
safety-pattern: feature-flagged
date: 2026-12-08
kind: harness
hypothesis-metric: sendBacksPerMergedChange.current
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
parent: #3956
issue: https://github.com/corekraft/kore/issues/3983
---

# Idea 0153: An ESLint rule makes a unit spec mock each behaving import
