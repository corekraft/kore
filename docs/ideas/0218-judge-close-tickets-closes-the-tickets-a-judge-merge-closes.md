---
summary: With judge-close-tickets on in local, a judge merge closes each ticket its pull request names with Closes and leaves each ticket it names with Refs open.
hypothesis: With the flag judge-close-tickets on in local, a judge merge closes each ticket that the pull request names with Closes and leaves open each ticket it names with Refs.
expected-outcome: After the merge, the Closes ticket is CLOSED and the Refs ticket is still OPEN.
measurement: One live run of judge merge on a real pull request that names one ticket with Closes and one with Refs, then the state of both tickets on GitHub.
safety-pattern: feature-flagged
date: 2026-12-11
issue: https://github.com/corekraft/kore/issues/4912
---

# Idea 0218: judge-close-tickets closes the tickets a judge merge closes
