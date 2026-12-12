---
summary: Send known GitHub reads to the read-only kore-reader App to relieve the owner login limit
hypothesis: When agents poll GitHub through kore-reader, the owner login keeps more of its API limit
expected-outcome: The owner login shows more remaining calls after the flag gh-reader-wrapper turns on than before
measurement: The remaining API limit of the owner login on one lane, read with gh api rate_limit before and after the flag gh-reader-wrapper turns on
safety-pattern: feature-flagged
date: 2026-12-12
issue: https://github.com/corekraft/kore/issues/5131
outcome: confirmed
---

# Idea 0225: Send known GitHub reads to the read-only kore-reader App to relieve the owner login limit

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: gh-reader-wrapper
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/5131#issuecomment-7659641297
- Recorded: 2026-12-12

Owner waiver: turn gh-reader-wrapper on in local without a live run.
