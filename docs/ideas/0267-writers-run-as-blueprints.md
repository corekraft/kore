---
summary: A writer run is a fixed sequence: code does the fixed steps, the agent does only the judgment steps
hypothesis: A writer run is a fixed sequence. Code does the fixed steps, for example lint, format and push, and the agent does only the judgment steps. CI runs at most two times, then the change goes back for a decision. Then writers use fewer tokens and loop less.
expected-outcome: A blueprint run uses fewer tokens on fixed steps than a writer run now.
measurement: First measure the tokens that writers use on fixed steps now. Then compare them with a blueprint run.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5491
---

# Idea 0267: Writers run as blueprints

## Context

Lane: harness-lead. It pairs with [Measure the cost of a merged change by writer model and ticket shape](https://github.com/corekraft/kore/issues/5416).
