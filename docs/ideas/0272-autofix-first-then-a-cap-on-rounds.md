---
summary: On a CI failure, code runs the format and lint fixes first, and a writer gets at most two fix rounds
hypothesis: On a CI failure, code runs the format and lint fixes before the writer sees the failure. A writer gets at most two fix rounds, then its lead decides. Then fewer tokens go to mechanical fixes, and no writer loops.
expected-outcome: The rounds for each merged change and the tokens on format and lint failures go down.
measurement: Record the rounds for each merged change and the tokens on format or lint failures, before and after.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5506
---

# Idea 0272: Autofix first, then a cap on rounds

## Context

Lane: harness-lead. It is near [Writers run as blueprints](0267-writers-run-as-blueprints.md).
