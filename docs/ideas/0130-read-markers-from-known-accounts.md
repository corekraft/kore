---
summary: read markers from known accounts behind marker-known-authors
hypothesis: With marker-known-authors on, the decision, verdict and approval readers take a marker only from the configured owner as a user or from one of the four kore app accounts as a bot, so a decision's route and answer depend only on comments from those accounts.
expected-outcome: While the flag is on, a comment from any other account carries no weight in routing, answers or approval dedupe, and a comment whose author cannot be read refuses the command instead of being ignored silently.
measurement: No existing metric can show this change working. rework.sendBacksPerIdea, the hypothesis metric the idea format requires, counts send-back events and cannot move with a read-side filter, so it cannot confirm or refute the hypothesis. Read instead, over 14 days after the flag is on: the refusals that name an unreadable author on GitHub, which should be zero for a healthy fetch, and the decision default and inbox comments that name an unreadable verdict, which should match the window before. metrics.tokensPerIdea is the guard.
safety-pattern: feature-flagged
date: 2026-12-05
kind: harness
hypothesis-metric: rework.sendBacksPerIdea
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: metrics.tokensPerIdea
parent: #3268
---

# Idea 0130: read markers from known accounts behind marker-known-authors

No existing metric can show this change working. The hypothesis metric named above counts send-back events, and a read-side filter writes none. The effect is read from refusals and decision comments, as the measurement field states. The metric is kept only because the idea format requires one. This idea makes no keep or revert call from it: since rework.sendBacksPerIdea cannot show the change, no outcome is decided from it.
