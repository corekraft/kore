---
summary: Each deploy result is a platform fault or an app fault, and the platform tracks the share of deploys with no platform fault
hypothesis: Each deploy result gets a tag: platform fault or app fault. The platform tracks the share of deploys that finish with no platform fault. Then the platform has an honest success rate to improve.
expected-outcome: The platform reports a platform-fault rate, and a manual check of a sample agrees with most tags.
measurement: Tag the deploys of two weeks. Report the platform-fault rate, and check a sample of the tags by hand.
safety-pattern: feature-flagged
date: 2026-12-13
issue: https://github.com/corekraft/kore/issues/5516
---

# Idea 0276: Kore measures its own deploy reliability

## Context

Lane: evidence-lead. Now no record says if a failed deploy was a platform fault or an app fault.
