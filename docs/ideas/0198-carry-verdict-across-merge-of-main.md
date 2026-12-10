---
summary: A judge verdict carries to the new head when a merge of main alone left the branch change the same, so no re-review follows.
hypothesis: Carrying a judge verdict across a clean merge of main, behind the verdict-carry flag, removes the delta re-reviews that follow a merge of main alone.
expected-outcome: Delta re-reviews that follow a merge of main alone stop on branches where the flag is on, with the merge-stage lead time reported beside them.
measurement: The reReviews.delta.reviews count of the flow report over 28 days after the flag goes on, with leadTimePerMergedChange.current beside it; the flow report does not split out a merge of main alone, so that split is read from the git history of each delta review until it does.
safety-pattern: feature-flagged
date: 2026-12-10
kind: harness
hypothesis-metric: reReviews.delta.reviews
hypothesis-direction: down
hypothesis-window: 28d
guard-metric: leadTimePerMergedChange.current
---

# Idea 0198: Carry a judge verdict across a merge of main alone
