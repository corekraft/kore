---
summary: A publish makes the default dashboard, error alert and owner notice of an app from its spec, and an agent triages the first alert
hypothesis: A publish makes the default dashboard, the error alert and the owner notice of an app from its spec. An agent triages the first alert. Then each app is observable from its first minute with no manual setup.
expected-outcome: A new app on kore-nonprod has a dashboard and an alert after its first publish, with no manual step. Its first alert gets an agent triage note.
measurement: Publish a new app on kore-nonprod and break it. Record the time from publish to the first useful signal, and count the manual steps.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5461
---

# Idea 0253: Each app gets signals at publish

## Context

Lane: app-delivery-lead. Default notify-only alerts for each registered Service are proven already. This idea adds a default dashboard and an owner notice at publish, from the spec of the app. It also adds an agent triage of the first alert. It is part of the run, observe, turn off loop.
