---
summary: Behind the light-path flag, a no-behaviour-change or feature-flagged pull request that passes the light route merges with one writer and one judge, and no principles-review session runs in its path
hypothesis: Once light-path is on in local, a light pull request needs fewer sessions per idea than the full path, and its send-backs per idea do not rise
expected-outcome: Sessions per idea fall, with no rise in send-backs per idea
measurement: The flow report's sessions per idea and send-backs per idea over 14 days from the first light merge after light-path turns on in local
safety-pattern: feature-flagged
date: 2026-12-10
kind: harness
hypothesis-metric: metrics.sessionsPerIdea
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: rework.sendBacksPerIdea
issue: https://github.com/corekraft/kore/issues/4469
---

# Idea 0197: A light pull request merges with one writer and one judge
