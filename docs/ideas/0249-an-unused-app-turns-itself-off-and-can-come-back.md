---
summary: An app with no traffic for a set number of days goes dark, then the platform archives it. One call restores it
hypothesis: An app with no traffic for N days scales to zero and its flag goes off. Later the platform archives it, and one call restores it. Then an idle app costs nothing and no data is lost.
expected-outcome: An idle test app has no pods after N days, and one restore call makes it serve the same version again with its data.
measurement: On kore-nonprod, leave a test app idle for more than N days. Record its pods and its cost, then restore it and compare the version that it serves.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5456
---

# Idea 0249: An unused app turns itself off and can come back

## Context

Lane: kore-api-lead. The golden path has no scale to zero now. [Autoscale on metrics-server first, then KEDA](../domains/golden-path/decisions/0047-autoscaling-metrics-server-then-keda.md) keeps the minimum replicas of a BFF. This idea refines that decision for an app with no traffic. It is part of the run, observe, turn off loop.
