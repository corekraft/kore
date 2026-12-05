---
summary: an unreadable challenger verdict comment counts as doubt behind decision-unreadable-verdict
hypothesis: With decision-unreadable-verdict on, a brief whose challenger verdict comment cannot be read goes to the owner instead of taking its default, so fewer defaults stand that the owner later sends back.
expected-outcome: While the unreadable comment stands, its brief takes no default and the owner sees it in the inbox, on the brief or on a brief it supersedes.
measurement: No existing metric can show this change working. rework.sendBacksPerIdea, the hypothesis metric the idea format requires, counts send-back events; this route writes no ledger event, so it cannot move with the change, and the metric cannot confirm or refute the hypothesis. Read instead, over 14 days after the flag is on: on GitHub, the decision default comments that begin "Not defaulted:" or "Not defaulted, unlabelled:" and name the reason "a challenger's verdict comment on this brief or one it supersedes cannot be read, so it counts as doubt", which count the briefs routed to the owner; and the "Defaulted:" comments on briefs that still carry an unreadable verdict marker, which should be zero. metrics.tokensPerIdea is the guard.
safety-pattern: feature-flagged
date: 2026-12-05
kind: harness
hypothesis-metric: rework.sendBacksPerIdea
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: metrics.tokensPerIdea
issue: 3359
parent: #3268
---

# Idea 0128: an unreadable challenger verdict comment counts as doubt behind decision-unreadable-verdict

No existing metric can show this change working. The hypothesis metric named above counts send-back events, and this route writes none. The effect is read from the decision default comments and the inbox, as the measurement field states. The metric is kept only because the idea format requires one. This idea makes no keep or revert call from it: since rework.sendBacksPerIdea cannot show the change, no outcome is decided from it.
