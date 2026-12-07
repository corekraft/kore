---
summary: The identity check proves a platform values-file move by rendering the chart at base and head, so the move needs no live run
hypothesis: With the identity check proving a values-file move by rendering, a values-only move of a locally installed chart merges without a live run. Fewer live runs are queued for those moves than before.
expected-outcome: Live runs over a 14-day window fall for values-only moves, while the main-red rate does not rise.
measurement: outcomes.liveRuns.runs in the harness outcome report, counted over the window after the merge of the change. Guard: outcomes.mainRed.rate, which must not rise. Baseline is the window before the merge.
safety-pattern: no-behaviour-change
date: 2026-12-07
kind: harness
hypothesis-metric: outcomes.liveRuns.runs
hypothesis-direction: down
hypothesis-window: 14d
guard-metric: outcomes.mainRed.rate
issue: https://github.com/corekraft/kore/issues/3820
parent: https://github.com/corekraft/kore/issues/2737
---

# Idea 0141: The identity check proves a values-file move by rendering

## Source

The advisor decision in [split the alert thresholds into a Signals-owned values file](https://github.com/corekraft/kore/issues/2737#issuecomment-7492664981) chose this route for the pull request that moves the disk alert thresholds. The check is the one that [Code and config carry no comments](../decisions/0204-code-and-config-carry-no-comments.md) names as the proof for identical output.

## Change

The identity check renders each chart that a values move touches, at base and at head, for the local and vps overlays. It renders with the overlay's flags, and again with each flag that a template of the chart reads turned on. Only the catalog entry's values key and the values files of that entry are in scope. Any other catalog key, a file outside the chart, a render error or an unreadable file means different.

## Loop change

This change alters a merge gate, so it takes the loop-change route of [The delivery loop improves itself inside an owner charter](../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md). Its author session and model are recorded on its pull request. A challenger on another model reads the diff and gives its verdict on the head before the change merges. The change adds no flag.
