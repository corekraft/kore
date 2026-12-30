---
status: accepted
scope: platform
summary: A package's whole unit run must finish under 120 s instead of 20 s (240 s for tools/harness), a ceiling against regression on the owner's decision of 2026-11-14.
date: 2026-11-14
last-verified: 2026-12-27
---

# ADR 0106: The package unit-run budget is 2 minutes

Source: [`infra/plans/14-test-tiers.md` § Step 3](../../infra/plans/14-test-tiers.md#step-3-convert-everything-else)

Refines: [Unit tests mock everything outside the unit and integration tests gate only a release](0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md)

> Refined by [The spec file budget scales with the vitest worker count](0200-the-spec-file-budget-scales-with-the-vitest-worker-count.md): the spec file budget scales with the worker count; this package budget does not.

> Refined for tools/harness (issue #2238, owner approval 2026-12-01): the harness package's whole unit run has 200 s, not 120 s. Every other package keeps 120 s. The reason: on kore-agents (6 cores) the harness unit run takes 144 to 167 s when `tools/harness/vitest.config.ts` changes, because that change runs the whole suite, so the 120 s limit fails it on that change alone.

> Refined for tools/harness, 2026-12-16, until the unit run has two shards: the limit is 240 s, not 200 s. The reason: [run 49801337619](https://github.com/corekraft/kore/actions/runs/49801337619) passed all 19692 tests and failed at 203.8 s on a slow runner. The [shard ticket](https://github.com/corekraft/kore/issues/5872) splits the run, and [its follow-up](https://github.com/corekraft/kore/issues/5873) sets the final limit for each shard.

> Refined 2026-12-16 for tools/harness, by [Run the tools/harness unit specs as two shards with a budget report per shard and one merged coverage check](https://github.com/corekraft/kore/issues/5872): when the tools/harness unit run is sharded in CI, the harness budget applies to each shard's own run, not to the sum of the shards. The shard count is two, and the CI workflow sets it. No other package is sharded. The limit is the one the refinement above sets.

> Refined 2026-12-27 for tools/harness, by [Split unit-harness into two shard jobs and one coverage merge job](https://github.com/corekraft/kore/issues/5873). The limit of each shard is 150000 ms, not 240000 ms. The limit of an unsharded run stays 240000 ms. The reason: [Make the tools/harness unit run fit its package time budget with a margin](https://github.com/corekraft/kore/issues/5060) needs each shard under 150 s. The budget check reads the shard that wrote each report.

> Refined 2026-12-28 for tools/kore, by [The unit time budget of tools/kore fails green commits on a loaded host](https://github.com/corekraft/kore/issues/9579): when the tools/kore unit run is sharded in CI, the budget applies to each shard's own run, and each shard must finish under 75000 ms, not 120000 ms. The limit of an unsharded run stays 120000 ms. The reason: the whole run took 120 to 131 s at a load of 22 to 28, so one commit with green tests failed on the budget.

## Context

[Unit tests mock everything outside the unit and integration tests gate only a release](0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md) set a package's whole unit run under 20 s. With every unconverted
list empty, CI measured 20.5 s for tools/kore on main and 26 s on a pull
request, startup and global setup included. The limit failed main and PRs on
runner noise, not on a regression.

## Decision

On the owner's decision of 2026-11-14, a package's whole unit run must finish
under 120 s (the `PACKAGE_MS` limit of the test-budget hook), except tools/harness,
which must finish under 240 s (`HARNESS_PACKAGE_MS`, the refinements above). The
100 ms per test and 1 s per spec file rules, the slowest-file reporting and the
coverage thresholds are unchanged. No exemptions are added for any other package.

## Consequences

The budget is a ceiling against regression, not a target; the hook still prints
the slowest specs on every run. A run that takes 26 s now passes. A package
other than tools/harness that runs over 120 s fails with the same message;
tools/harness fails only over 240 s.
