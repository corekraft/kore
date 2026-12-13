---
summary: An app declares a scheduled job in its spec, and the golden path runs it
hypothesis: An app declares a scheduled job in its spec, and the golden path runs it. Then an app needs no external cron.
expected-outcome: A test app with a declared job runs it on time on kore-nonprod, with its logs and an alert on failure.
measurement: Declare a job that runs each five minutes in a test app. Count the runs, the failures and the alerts in one hour.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5465
---

# Idea 0257: An app declares a scheduled job

## Context

Lane: app-delivery-lead. The golden path has no scheduled job now.
