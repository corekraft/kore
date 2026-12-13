---
summary: Before a writer starts, the harness collects the ticket, its linked issues and ADRs, the named files and their tests into one brief
hypothesis: Before a writer starts, the harness collects the ticket, its linked issues and ADRs, the named files and their tests into one brief. Then the writer edits sooner and explores less.
expected-outcome: Writers with the brief use fewer tool calls and fewer tokens before their first edit.
measurement: Over ten tickets, count the tool calls and the tokens before the first edit, with the brief and without it.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5504
---

# Idea 0270: A prefetched brief for each writer

## Context

Lane: harness-lead. Now a writer reads its ticket and finds the linked records and files itself.
