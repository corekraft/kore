---
summary: One platform change rewrites each app in one run, with proof and a revert for each app
hypothesis: One platform change rewrites each app in one run, with proof and a revert for each app. Then a platform upgrade does not need one change for each app.
expected-outcome: A test rewrite on three apps gives one change, with a proof and a revert for each app.
measurement: Run one rewrite on three test apps. Count the apps that pass their proof, and the time to revert one app.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5466
---

# Idea 0258: One platform change rewrites every app in one run

## Context

Lane: kore-api-lead. The Kore API holds tenant state as data, so one change can update many apps.
