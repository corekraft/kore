---
status: accepted
scope: platform
summary: At commit, a staged source file runs its own specs; only a file with no own spec keeps the vitest related run, and CI full gives the wider check before merge.
date: 2026-12-08
last-verified: 2026-12-08
---

# ADR 0236: The commit hook runs a changed file's own specs, not every spec that imports it

Source: [`infra/plans/14-test-tiers.md` § Step 3](../../infra/plans/14-test-tiers.md#step-3-convert-everything-else)

Refines: [Unit tests mock everything outside the unit and integration tests gate only a release](0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md)

Refined by: [The commit hook typechecks, lints and formats, and CI check runs the related tests and type-aware lint](0253-the-commit-hook-typechecks-lints-and-formats-and-ci-check-runs-the-related-tests-and-type-aware-lint.md)

## Context

Under [Unit tests mock everything outside the unit and integration tests gate only a release](0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md), each unit spec mocks every dependency of its unit. A spec that only imports a changed file does not run that code. The mock replaces it.

The commit hook ran `vitest related` on the staged files. That selects each spec that imports a changed file, directly or through other files. A change to three harness files (`registry.ts`, `report.ts` and `deps-support.ts` in `tools/harness/src/session`) ran 294 of the 1,757 harness spec files. On kore-agents these runs used about 1.5 to 2 of its 7 vCPUs, the largest CPU cost on the host.

CI `full` runs every unit suite for the head, and the judge merges no head without a green full run.

## Decision

At commit, in `related` mode, each staged source file `dir/name.ts` selects its own specs: each spec in `dir` named `name.spec.ts` or starting with `name-`. A staged spec file selects itself. A staged live spec selects nothing.

A staged source file with no own spec keeps the `vitest related` run for that file only.

A test-support file (`*-support.ts`) is code that specs import as a fixture, not code under test. The repository already leaves it out of coverage. It selects its own specs, if any, and never the specs that import it. Typecheck still covers it at commit, and CI `full` covers its behavior. Without this rule, `deps-support.ts` would select the 64 specs that import it, and the commit would miss its target of fewer than 20 spec files.

The `full` mode for config files and the selection of specs that name an `infra/` or `apps/` path do not change.

This refines the rule that the unit tests related to the change pass before each commit: "related" now means the changed file's own specs. CI `full` gives the wider check before merge, and a break that only another spec finds still stops the merge.

## Consequences

For the same three staged files, the commit hook runs 10 spec files, not 294.

A commit can now pass while a spec that imports the changed file, or a changed support file, fails. The first CI `full` run finds it, so the break reaches the author after the push, not at the commit.

A writer who wants the wider check by hand runs `npm run test:unit` in the package, or `npm run test:related` with the importing specs named.
