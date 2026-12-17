---
summary: After publish, a test agent keeps running the paths in the spec.md of an app on kore-nonprod and files each regression
hypothesis: After an app publishes, a test agent keeps running the paths in its spec.md on kore-nonprod, and also stress paths. It files each regression as a ticket. Then the platform finds regressions after publish before users report them.
expected-outcome: The test agent finds regressions after publish that the check before publish did not find.
measurement: Count the regressions that the test agent found after publish and that the check before publish did not find.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5485
---

# Idea 0261: Agents use each app like a person, all the time

## Context

Lane: app-delivery-lead. It extends [A tenant app passes a check before it publishes](0246-tenant-apps-pass-a-check-before-they-publish.md). That check runs once before publish. This idea runs the same paths again and again after publish.
