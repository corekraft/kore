---
summary: One writer session lands up to three tickets, with a context clear between them, so the host starts fewer sessions per merged pull request
hypothesis: A writer that clears its context between tickets, and keeps only its process and its worktree, lands up to three tickets with no more send-backs than a writer that lands one ticket
expected-outcome: Sessions per idea fall, send-backs on the second and third ticket of a session are not higher than on the first, and the context at the start of each later ticket is within 10% of the first
measurement: Over the window, compare rework.sendBacksPerIdea by ticket position (1, 2, 3) and against one-ticket writers, and record the context tokens at the start of each ticket; stop the arm if a later ticket starts with more than 110% of the first ticket's context
safety-pattern: feature-flagged
date: 2026-12-10
kind: harness
hypothesis-metric: metrics.sessionsPerIdea
hypothesis-direction: down
hypothesis-window: 3d
guard-metric: rework.sendBacksPerIdea
issue: https://github.com/corekraft/kore/issues/4417
---

# Idea 0199: A writer clears its context between tickets and lands three in a row
