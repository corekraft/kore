---
summary: Each app gets a score from platform checks, and a fleet run fixes each failing app by a fixed script or by an agent
hypothesis: Each app gets a score from checks: a pinned digest, a spec.md, signals and private by default. A fleet run fixes each failing app by a fixed script or by an agent. Then the platform standard holds across all apps without one change for each app.
expected-outcome: The share of apps that pass goes up after one fleet run.
measurement: Record the share of apps that pass, before and after one fleet run.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5487
---

# Idea 0263: Each app has a standards score, and a fleet run fixes the apps that fail

## Context

Lane: kore-api-lead. It extends [One platform change rewrites every app in one run](0258-one-platform-change-rewrites-every-app.md) with a score that selects the apps to fix.
