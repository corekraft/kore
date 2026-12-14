---
status: accepted
summary: A diff confined to one chart's templates/ matches no-behaviour-change while helm renders every fixture of that chart to the same bytes at both commits; this refines "The judge precheck treats developer tooling as no behaviour change" and "The judge precheck treats an image's manifest and lockfile as no behaviour change while nothing is cluster-facing" and names the fixtures and their limits.
date: 2026-12-02
last-verified: 2026-12-02
---

# ADR 0208: The judge precheck treats a chart template change with identical renders as no behaviour change

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: [The judge precheck treats developer tooling as no behaviour change](0099-the-judge-precheck-treats-developer-tooling-as-no-behaviour-change.md) and [The judge precheck treats an image's manifest and lockfile as no behaviour change while nothing is cluster-facing](0203-the-judge-precheck-treats-an-image-s-manifest-and-lockfile-as-no-behaviour-change-while-nothing-is-cluster-facing.md); the proof is the helm identity that [Code and config carry no comments](../../../decisions/0204-code-and-config-carry-no-comments.md) accepts in place of a live run for a change whose rendered output is identical to its base.

## Context

A chart template split or move, such as moving a Certificate out of `ingress.yaml`
into its own file, renders the same objects. The identity check compares a file
only with its own old side, so a template that moved to a new file was "different",
and no safety pattern could truthfully declare it: `no-behaviour-change` read the
templates as behavioural, and the other patterns have no flag or expand step to
declare. The change needed a whole-chart proof, not a per-file one.

## Decision

For `no-behaviour-change` only, the precheck leaves every changed path of a diff
out of the behavioural paths, and the identity check proves it identical, when all
of the following hold.

1. **One chart's templates/.** Every changed path, on both sides of a rename, sits
   under the same `templates/` directory, its chart root being the text before the
   first `templates/` segment. A path outside it, or a second chart, is behavioural.
2. **Regular files only.** Each changed entry is a regular file on each side it
   exists on. A link or a submodule is behavioural.
3. **Named fixtures.** The chart has an entry in the harness fixture table, the
   values arguments of each render the judge compares. A chart with no entry is
   unplaceable and behavioural.
4. **Byte identity.** For every fixture, `helm template` at the base and at the head
   prints the same bytes, once helm's `# Source:` header lines are removed. Any
   difference, a missing chart on one side, or a helm error is behavioural.
5. **Fail closed.** A values file, `Chart.yaml`, or any other non-template path in
   the same diff makes the whole diff behavioural. Only a proven identity lifts the
   live run, as [Code and config carry no comments](../../../decisions/0204-code-and-config-carry-no-comments.md) already does for a change whose rendered output is identical to its base.

The fixture table is a list in the harness, not a set of files in the chart: a
chart has no values fixtures directory, and a fixture is a render the judge
compares, not a file a chart author edits.

## Limits

- **Coverage is the fixtures.** A template branch that no fixture sets is not
  proven: a moved block under an unset branch can render identically for every
  fixture and still differ for another values set. The fixtures for
  `golden-path-workload` cover both gateway shapes, with and without sign-in,
  safety defaults, autoscaling and service identity on. Adding a branch to a chart
  means adding a fixture that sets it.
- **No merge permission and no live-run waiver beyond the identity.** The proof
  grants no merge; a change that is not identical keeps its live run.
- **No other pattern moves.** `expand-contract`, `feature-flagged`,
  `dark-launched` and `branch-by-abstraction` are unchanged, and so are the cluster
  paths in `verdict.ts` and the lockfile line-loss check.

## Consequences

- A split or move of a chart's templates that keeps every fixture's render byte
  identical matches `no-behaviour-change` with its live run lifted, as #2553 needs.
- A template edit that changes any fixture's render, a values change, or a chart
  with no fixture keeps its live run and the behavioural reading.
- The fixture table is the place to widen the proof: a new fixture makes more
  branches checked, and it never makes a diff quieter on its own.
