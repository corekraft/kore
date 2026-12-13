---
summary: A writer gets a short root core and the rules of the folders that it changes, not each rule at start
hypothesis: A writer gets a short root core and the rules of the folders that it changes, not each rule at start. Then each writer starts with less context and follows the rules that apply.
expected-outcome: The start context of a writer goes down, and the rule breaks for each merged change do not go up.
measurement: Record the start context size of each writer before and after. Count the rule breaks for each merged change before and after.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5503
---

# Idea 0269: Rules load by directory

## Context

Lane: harness-lead. Now AGENTS.md is 18 KB, and the session start hook adds about 75 KB to each session. It pairs with [Measure the unused start context of each role](https://github.com/corekraft/kore/issues/5420).
