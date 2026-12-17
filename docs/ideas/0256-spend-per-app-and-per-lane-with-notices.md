---
summary: Each app and each lane shows its spend, and the owner gets a notice at 50, 80 and 100 percent of the expected amount
hypothesis: Each app and each lane shows its spend, and the owner gets a notice at 50, 80 and 100 percent of the expected amount. Then the owner keeps control of money and does not need to watch it.
expected-outcome: A lane that goes past each threshold sends exactly one notice for each threshold.
measurement: Set a low expected amount for a test lane. Count the notices at each threshold as its spend increases.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5464
---

# Idea 0256: Spend per app and per lane, with notices

## Context

Lane: harness-lead. It builds on [Measure the cost of a merged change by writer model and ticket shape](https://github.com/corekraft/kore/issues/5416). Money stays with the owner.
