---
summary: judge-pattern-none works in local
hypothesis: The built none rule matches only fixes when it runs over merged pull requests.
expected-outcome: At least 3 matches, with no match labelled new behaviour and no match undone by a revert.
measurement: A replay of the built rule over at least the last 300 merged pull requests, with a label for each match from a challenger on another model.
safety-pattern: feature-flagged
date: 2026-12-08
parent: #3461
issue: https://github.com/corekraft/kore/issues/3915
---

# Idea 0150: judge-pattern-none works in local
