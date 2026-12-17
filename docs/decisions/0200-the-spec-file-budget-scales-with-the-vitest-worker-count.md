---
status: accepted
scope: platform
summary: The per-file spec budget is one second at two workers and grows in proportion above that, so four workers get two seconds; the package budget stays as "The package unit-run budget is 2 minutes" sets it.
date: 2026-11-30
last-verified: 2026-12-16
---

# ADR 0200: The spec file budget scales with the vitest worker count

Source: [`infra/plans/14-test-tiers.md` § Step 1](../../infra/plans/14-test-tiers.md#step-1-foundations)

Refines: [Unit tests mock everything outside the unit and integration tests gate only a release](0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md), [The package unit-run budget is 2 minutes](0106-the-package-unit-run-budget-is-2-minutes.md)

## Context

[Unit tests mock everything outside the unit and integration tests gate only a release](0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md) set a unit spec file's budget at one second and [The package unit-run budget is 2 minutes](0106-the-package-unit-run-budget-is-2-minutes.md) set the
package run's at two minutes, both stated for two vitest workers. CI runs four
workers on four-core runners (#2584). With more workers, each spec file's
import and collection takes longer, so a file that passes at two workers
failed the one-second budget at four, though its tests were unchanged.

## Decision

A unit spec file's budget is one second at two workers or fewer, and in
proportion to the worker count above that: the base budget times the workers
divided by two, floored at the base. Four workers give two seconds. The hook
reads the worker count from the run's report and names the budget it applied,
with this ADR.

The 100 ms per-test budget and the package's two-minute run budget ([The package unit-run budget is 2 minutes](0106-the-package-unit-run-budget-is-2-minutes.md))
do not scale with the worker count.

## Consequences

- A spec file's budget depends on the worker count its run used, so the same
  file can pass at four workers and fail at two. A report with no worker count
  is judged at two.
- The per-test budget stays at 100 ms, so a slow test still fails at any
  worker count.
- The package run budget does not grow with workers. A runner whose package
  run exceeds two minutes fails the check and must speed up or split its specs.

## Refinement, 2026-12-11: a margin over the spec file budget

Source: [Unit test-budget check fails CI on 14-100 ms overruns under load](https://github.com/corekraft/kore/issues/2053)

The spec file budget above is a hard line, so a spec file that overran it by a
few milliseconds on a loaded runner failed the `check` job and needed a rerun.
Two pull requests failed this way without touching the file: a 14 ms overrun
of one second, and a 102 ms overrun of one second. A third failed at two
seconds, 28 ms over, and a fourth at 114 ms over.

A spec file over its budget by no more than a fifth of that budget, at the
worker count its run used, passes and prints a warning on stdout, which names
the overrun and the margin. A spec file over that margin fails, as the decision
above says. The margin does not apply to the 100 ms per-test budget, which
still fails a slow test at once, nor to the package run budget, nor to a spec
file on an unconverted list.

## Refinement, 2026-12-16: the margin is two fifths of the budget

Source: [bring src/cli/judge-shared.spec.ts under its spec file budget](https://github.com/corekraft/kore/issues/5887)

The margin above is now two fifths of the spec file budget, not one fifth. Four
workers give a margin of 800 ms, and two workers give 400 ms. The reason: in
[run 49801337619](https://github.com/corekraft/kore/actions/runs/49801337619)
one spec file took 2527 ms on a slow runner, and every test passed. The same
file also failed a full run of main. The warning on stdout, the 100 ms per-test
budget and the rule for unconverted lists do not change. The
[shard follow-up](https://github.com/corekraft/kore/issues/5873) sets the final
limits.
