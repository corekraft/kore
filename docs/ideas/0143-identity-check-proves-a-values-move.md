---
summary: The identity check proves a platform values-file move by comparing the values that Helm gives the templates, so the move needs no live run
hypothesis: With the identity check proving a values-file move by comparing the template inputs, a values-only move of the one allowed chart merges without a live run.
expected-outcome: Each pull request that moves values of the allowed chart has its values-move paths proved identical by the judge, and the main-red rate does not rise.
measurement: Count the pull requests whose values-move paths the judge proved identical, over the window after the merge of the change. Live runs cannot move while only one chart is allowed, so outcomes.liveRuns.runs is no measure. Guard: outcomes.mainRed.rate, which must not rise. Baseline is the window before the merge.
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

# Idea 0143: The identity check proves a values-file move by rendering

## Source

The advisor decision on [split the alert thresholds into a Signals-owned values file](https://github.com/corekraft/kore/issues/2737#issuecomment-7492664981) chose this route. The check is the one that [Code and config carry no comments](../decisions/0204-code-and-config-carry-no-comments.md) names as the proof for identical output.

## Change

The identity check compares the inputs that Helm gives the templates, and not the outputs. The chart bytes, the release facts and the cluster stay the same. Helm reports the same `.Values`. Then no template can print a different byte.

The check allows one entry: the component `kore-observability-config`, its chart `infra/observability/config`, and the layer `infra/observability/alerts/values.yaml`. All of these rules must hold. If one fails, the check proves nothing and the judge falls back as before.

1. The catalog gains `"values": ["<layer>"]` on that one component and nothing else. At base the component has no `values`, `valuesFlags`, `patches` or `owner`.
2. The chart tree is the same at base and head, except `values.yaml`, which is a regular file at both.
3. The layer is absent at base. At head it is a regular JSON object with no `features` key, and no `Chart.yaml` is in an ancestor directory.
4. No overlay gives the component `componentValues` or names the layer path.
5. A throwaway chart prints every value with its Go type through `mustToJson`. The base render, and the head render with the layer, are byte-equal and not empty.
6. The check claims the changed paths among the catalog, the chart `values.yaml` and the layer.

A guard spec in `tools/kore` keeps the allow-list entry true. For this chart, kore gives Helm the catalog layers and the `features` set. It gives no other argument.

## Out of scope

The template comparer renders with no flags, so it reports identical for a change inside the `prometheus-disk-alerts` block of the alert rules. That has its own ticket.

## Loop change

This change alters a merge gate, so it takes the loop-change route of [The delivery loop improves itself inside an owner charter](../decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md). The pull request records its author session and model. A challenger on another model reads the diff and gives its verdict on the head before the change merges. The change adds no flag.
