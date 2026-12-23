---
status: accepted
scope: platform
summary: A unit test exercises one class or function with every behaving dependency mocked; integration tests of real domains run only in CI and gate the release tag; cluster suites are renamed live tests.
date: 2026-11-12
last-verified: 2026-11-12
---

# ADR 0098: Unit tests mock everything outside the unit and integration tests gate only a release

Source: [`infra/plans/14-test-tiers.md` § Purpose](../../infra/plans/14-test-tiers.md#purpose)

> Refined by [The package unit-run budget is 2 minutes](0106-the-package-unit-run-budget-is-2-minutes.md): a package's whole unit run has 120 s (200 s for tools/harness, #2238), not 20 s.
>
> Refined by [The spec file budget scales with the vitest worker count](0200-the-spec-file-budget-scales-with-the-vitest-worker-count.md): a spec file's budget scales with the vitest worker count, from 1 s at two workers.
>
> Refined 2026-12-10: the integration gate on a merge now covers the paths that the integration workflow names. See [Refinement, 2026-12-10: the integration jobs run by path](#refinement-2026-12-10-the-integration-jobs-run-by-path).

## Context

Unit runs took 1m26s in `tools/kore` and 1m05s in `tools/harness` on the
owner's host (2026-11-12, two workers). Most spec files finished in under
0.2 s. The time went to a few files that run real `git`, `sh` and `bash`, to
tests that wait on real timers, and to specs that load many real modules to
test one. AGENTS.md asked only that fast tests need no cluster, so all of
these counted as unit tests and ran on every commit.

The owner decided that this wait is toil for people and agents, and paused
feature work until it is gone.

## Decision

- **A unit is one class,** or one function treated as a class with a single
  method. A unit test exercises one unit alone.
- **Everything outside the unit that has behaviour is mocked:** other units in
  the same domain, other domains, pure helpers, the process runner, the clock
  and the filesystem. Only types, error classes and constants are real. A unit
  test starts no process, waits on no real timer and uses no network.
- **Mocks are typed.** A collaborator passed to a constructor is a mock
  object. An imported module is an automock read through `vi.mocked`. A
  hand-written mock is for the cases an automock cannot express.
- **A domain is imported from outside only through its `index.ts`,** enforced
  by lint. Inside a domain, files import each other directly.
- **Each source file has exactly one spec file beside it.**
- **An integration test runs real units from built domains together.** It may
  run local processes and use temporary files, never a cluster or the network.
  The script, hook and bundle tests are integration tests. An integration spec
  may stub its own domain's cluster-facing modules; see
  [Integration specs may stub a domain's own cluster-facing modules](0104-integration-specs-may-stub-a-domain-s-own-cluster-facing-modules.md).
- **The cluster suites are renamed live tests,** which frees the word
  "integration" for the tier above.
- **Gates.** The commit hook runs the unit tests related to the staged files.
  CI `full` (full.yml) runs the full unit suite, once per landing. Integration tests never gate a commit.
  They gate a merge only for a change to `.claude/hooks` or
  `tools/kore/.husky`, because every checkout runs those from the working
  tree. They run nightly while domains convert and after every merge once all
  have, and a failing run stops the release tag. They can be run locally by
  an explicit command.
- **Budget.** A unit test takes under 100 ms, a unit spec file under 1 s, and
  a package's full unit run under 120 s (raised from 20 s by [The package unit-run budget is 2 minutes](0106-the-package-unit-run-budget-is-2-minutes.md); 200 s for tools/harness, #2238). The budget fails the run for a
  converted source file from the day it converts; no audit period.
- **Coverage thresholds are measured on the unit run alone.**

Rejected:

- _Testing at a domain's public surface, with only other domains mocked._
  It survives refactors inside a domain, but a test still loads and runs the
  whole domain, and a failure does not name the unit at fault.
- _Using pure helpers for real._ It keeps some proof in the unit tier. The
  owner chose one rule with no judgement calls over that proof.
- _Gating every merge on integration tests._ Nothing consumes main except
  through a release, apart from the hooks, which keep their gate.

## Consequences

- No unit test proves that two real units work together. A mock that drifts
  from the unit it stands for passes every unit test; typed mocks catch a
  changed signature, and only integration and live tests catch changed
  behaviour.
- Main can hold a commit that fails integration tests. It is found after the
  merge or by the nightly run, not before, and a release waits until it is
  fixed.
- Unit tests know which file each collaborator lives in, so moving a unit
  between files changes its dependants' tests even when behaviour is the same.
- A change to the commit hooks is first tested in CI, not at commit.
- The budget skips the audit stage that AGENTS.md asks of new policies. A
  list of unconverted source files in each domain keeps main green while the
  rewrite lands in small pull requests.
- Every existing unit spec is rewritten, about 400 files across both
  packages. The [Local Kubernetes Platform Implementation Plan](../../infra/plans/2-implementation.md), the [Agent Delivery Loop Plan](../../infra/plans/11-agent-delivery-loop.md), the [Self-Improving Loop Plan](../../infra/plans/12-self-improving-loop.md) and the [agentgateway Ingress Plan](../../infra/plans/13-agentgateway-ingress.md) are paused until it is done.
- The [Cohesive Domain Classes Plan](../../infra/plans/7-cohesive-domain-classes.md) keeps its direction: a function module is tested as a class with one
  method, so converting it to a class later does not change the rule.

## Refinement, 2026-12-10: the integration jobs run by path

The [integration check decision](https://github.com/corekraft/kore/issues/4415#issuecomment-7576783658)
keeps the `integration` check required and splits its two heavy jobs by path,
as [Split the integration jobs by path and run them on main](https://github.com/corekraft/kore/issues/4430)
built them in [the integration workflow](../../.github/workflows/integration.yml).
On a pull request, a job runs only when a changed file matches its rule. The
aggregate `integration` check passes when every job it needs passed or was
skipped by the filter. This refines the gates above: a merge is gated by
integration for every path below, not only for `.claude/hooks` and
`tools/kore/.husky`.

- **Both jobs** (`integration-kore` and `integration-harness`) run for
  `.claude/hooks/**`, `.claude/evals/**`, `ast-grep/**` and
  `.github/workflows/integration.yml`.
- **`integration-harness`** also runs for `tools/harness/**`,
  `tools/kore/.husky/**`, `tools/kore/package.json`,
  `tools/kore/scripts/nightly.sh` and `tools/kore/vitest.integration.config.ts`.
- **`integration-kore`** also runs for `tools/kore/**`, `infra/**`,
  `tools/harness/src/session/panes-core.ts`,
  `tools/harness/src/session/panes-window-check.ts` and
  `tools/harness/osv-scanner.toml`, and for each pull request that deletes or
  renames a file under `tools/harness/`.
- **Each push to `main`** starts both jobs, one run at a time; a run in
  progress is not cancelled, but a newer push replaces a pending run, so an
  intermediate commit can go unchecked until a later run or the nightly. A
  manual `workflow_dispatch` run starts both jobs.

Added 2026-12-23: `integration-kore` also runs for `infra/**`. Many specs of
that job read files under `infra/`. A pull request that changed only
`infra/environments/nonprod/services/undercurrent.release.json` skipped the job,
and main then failed. Owner-main ordered the change. The job takes about 7
minutes, so each pull request that changes a file under `infra/` pays that cost.
See [integration-kore runs when a pull request changes a file under infra/](https://github.com/corekraft/kore/issues/8687).

`tools/harness` is in the harness rule because the hooks run a bundle that each
checkout builds from `tools/harness/src`. A change there changes what
`.claude/hooks` runs in every checkout, so it gates a merge as a change to
the hooks does.

The other listed paths gate a merge because each one changes what the
integration jobs run or what the hooks execute: `.claude/evals/**` and
`ast-grep/**` hold code the hooks and the scans run from the working tree, and
`tools/kore/**` holds the CLI that the `integration-kore` job tests. The
workflow file gates a merge because a change to it changes which jobs run.

Because of these paths, the rejected option "Gating every merge on integration
tests" stays rejected only for the paths outside this list, and the consequence
"Main can hold a commit that fails integration tests" applies only to those
paths. Integration tests still never gate a commit.
