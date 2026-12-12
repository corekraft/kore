---
summary: Send known GitHub reads to the read-only kore-reader App to relieve the owner login limit
hypothesis: When agents poll GitHub through kore-reader, the owner login keeps more of its API limit
expected-outcome: The owner login shows more remaining calls after the flag gh-reader-wrapper turns on than before
measurement: The remaining API limit of the owner login on one lane, read with gh api rate_limit before and after the flag gh-reader-wrapper turns on
safety-pattern: feature-flagged
date: 2026-12-12
issue: https://github.com/corekraft/kore/issues/5131
---

# Idea 0225: Send known GitHub reads to the read-only kore-reader App to relieve the owner login limit
