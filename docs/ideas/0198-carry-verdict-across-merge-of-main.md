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
issue: https://github.com/corekraft/kore/issues/5125
outcome: confirmed
---

# Idea 0198: Carry a judge verdict across a merge of main alone

## Outcome

- Result: confirmed
- Kind: verification
- Source: owner-waiver
- Flag: verdict-carry
- Environment: local
- Evidence: https://github.com/corekraft/kore/issues/5097#issuecomment-7659020623
- Recorded: 2026-12-12

The owner waived the live run for verdict-carry in local. A replay without a cluster showed one carry (a judge send-back on head d87261b carried to head 9b10284 across a clean merge of main) and one refusal (a hand-fixed conflict fails the diff test and the merge test). A challenger on Sonnet disputed the replay as proof, because the second send-back was a fresh post and the flag-off reads left precheck events in the shared ledger. A repeat send-back, which posts nothing, printed the same carry line.
