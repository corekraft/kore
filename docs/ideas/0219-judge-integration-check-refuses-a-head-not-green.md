---
summary: With judge-integration-check on in local, the judge refuses a head whose integration check failed or is still pending.
hypothesis: With the flag judge-integration-check on in local, the judge refuses a head whose integration check failed or is still pending.
expected-outcome: With the integration check passed, the precheck reads the CI check as pass. With it pending, the precheck names the integration check and refuses the head.
measurement: One live read of the precheck on a real head, once with the integration check passed and once with it pending.
safety-pattern: feature-flagged
date: 2026-12-11
issue: https://github.com/corekraft/kore/issues/4913
---

# Idea 0219: judge-integration-check refuses a head whose integration check is not green
