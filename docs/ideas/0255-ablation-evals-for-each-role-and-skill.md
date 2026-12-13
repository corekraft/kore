---
summary: Run each role and skill with and without each section to find the sections that change nothing
hypothesis: Each role in .claude/agents and each skill runs with and without each section. Then we can remove the sections that do not change behaviour.
expected-outcome: Some sections change no tool call, no error and no time, and their removal saves start context.
measurement: For each section, count the tool calls, the errors and the time per task, with the section and without it.
safety-pattern: no-behaviour-change
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5463
---

# Idea 0255: Ablation evals for each role and skill

## Context

Lane: harness-lead. It pairs with [Measure the unused start context of each role](https://github.com/corekraft/kore/issues/5420).
