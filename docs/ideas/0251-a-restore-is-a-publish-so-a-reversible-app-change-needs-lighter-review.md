---
summary: If a rollback publishes an older version as a new version, a reversible tenant app change can skip full review
hypothesis: A rollback of a tenant app publishes an older version as a new version. Then a reversible app change can skip full review with no increase in harm.
expected-outcome: Owners revert tenant app changes with no full review no more often than changes with full review, and restore them in the same time.
measurement: Count the tenant app changes that owners reverted later, and the time to restore, for changes with full review and with light review.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5459
---

# Idea 0251: A restore is a publish, so a reversible app change needs lighter review

## Context

Lane: harness-lead. It gives data to [Measure what a light review path would save and risk](https://github.com/corekraft/kore/issues/5417). It needs the restore call from [An unused app turns itself off and can come back](0249-an-unused-app-turns-itself-off-and-can-come-back.md) or a rollback that publishes.
