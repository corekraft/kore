---
summary: A writer whose sandbox cannot reach production, secrets or the internet beyond an allowlist runs with no permission prompts
hypothesis: A writer sandbox cannot reach production, secrets or the internet beyond an allowlist. Then the writer can run with no permission prompts and fewer guard hooks for each call, with no increase in harm.
expected-outcome: Guard hook time and blocked calls for each run go down, and harm does not go up.
measurement: After the sandbox research, compare the guard hook time and the blocked calls for each run.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5507
---

# Idea 0273: An isolated writer needs no permission prompts

## Context

Lane: harness-lead. It waits for [Measure what a writer sandbox can still reach](https://github.com/corekraft/kore/issues/5415).
