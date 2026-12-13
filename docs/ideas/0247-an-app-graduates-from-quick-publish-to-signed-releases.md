---
summary: Apps start as quick publishes with simple versions and rollback, then graduate to git-based signed releases from main when they matter
hypothesis: The Kore API accepts a quick publish of an image, with versions and rollback. A graduate task moves the app to signed releases from git. Then an AI-built app goes live with no hand-written Helm chart.
expected-outcome: A new app goes live from one quick publish call and rolls back to its previous version. After graduate, it deploys only signed digests from main.
measurement: Run the three steps on kore-nonprod for one test app; count the hand-written chart files and the unsigned deploys after graduate.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5440
---

# Idea 0247: An app graduates from a quick publish to signed releases from git

## Context

The owner took this idea from the Uber blog post on Vibe, its internal platform for AI-built apps (https://www.uber.com/ca/en/blog/ai-vibe-coding/), on 2026-12-13.

It adds a first tier to [Spec: the Kore API keeps tenant state as data, and app repositories register their own services](https://github.com/corekraft/kore/issues/5190). Lane: kore-api-lead.
