---
status: accepted
summary: The flag observability-query-data is proven on kore-nonprod by the first platform up after this record merges, for that one flag only, and goes back to false the same day if the proof fails.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0513: The nonprod proof route for observability-query-data is its first platform up, with a same-day revert

## Context

`observability-query-data` is a feature flag. Its manifest entry applies to `vps`, `nonprod` and `prod`, and not to `local`. So no local run clears it. The nonprod overlay turns it on. Nothing in `infra/activations.yaml` records its proof yet. owner-main asked for this record on 2027-01-01.

## Decision

1. `observability-query-data` does not apply to `local`.
2. For this one flag, in kore-nonprod only, the proof run is the first `platform up` after this record merges.
3. The outcome and the line in `infra/activations.yaml` follow in their own pull request within one day.
4. If the proof fails, the flag goes back to `false` the same day.
5. It opens nothing for vps, prod or another flag.

## Consequences

- No tool checks this route yet.
