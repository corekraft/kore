---
status: accepted
summary: A diff of docs, tests and developer tooling matches no-behaviour-change; the boundary fails closed, and a guard rule that starts enforcing declares no-behaviour-change, gated by "Guardrails change automatically and activate with approval".
date: 2026-11-12
last-verified: 2026-11-14
---

# ADR 0099: The judge precheck treats developer tooling as no behaviour change

Source: [`infra/plans/11-agent-delivery-loop.md` § Step 5](../../../../infra/plans/11-agent-delivery-loop.md#step-5-judge-and-merge)

Refines: [Live proof gates activation, not merge](../../../decisions/0077-live-proof-gates-activation-not-merge.md); the gate for guard rules comes from [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md).

## Context

The precheck compared a `no-behaviour-change` declaration with the paths of the
diff and called every path that was not a doc or a spec behavioural. A change
to the harness, a hook, a skill, a test helper or a workflow is developer
tooling: no user of `kore` and no cluster observes it. Such a change could
never declare a pattern truthfully, and the judge could not pass it.

This refines the first version of the list, because every conversion ticket
under [Unit tests mock everything outside the unit and integration tests gate only a release](../../../decisions/0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md)
and the [Test Tiers Plan](../../../../infra/plans/14-test-tiers.md) edits a list: each domain's
`unconverted.txt` loses a line, and a scripts-only change to
`tools/kore/package.json` was reported behavioural. A hunk shows three lines of
context, so its `"scripts"` header is often out of view, and the precheck could
not place the change.

The integration tier of [Unit tests mock everything outside the unit and integration tests gate only a release](../../../decisions/0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md)
adds a read-only merge-check workflow, `.github/workflows/integration.yml`, and
its setup, `tools/kore/integration-setup.ts`. Both only build and run tests, so
no user or cluster observes them, but the list named neither, and the precheck
reported such a PR as behavioural. The owner decided on 2026-11-14 to add
exactly these two paths. `tools/kore/tsconfig.json` stays product: a compiler
setting can change what runs. `.mise.toml` was product here too; [The judge precheck treats .mise.toml as developer tooling](0102-the-judge-precheck-treats-mise-toml-as-developer-tooling.md)
refines that and makes it tooling.

## Decision

For `no-behaviour-change`, the precheck leaves developer tooling out of the
behavioural paths and lists it as `toolingPaths`. The hint stays; the judge
still reads the diff. The mismatch rule changes, and so do two things that follow
from renames, below. No other check moves.

Tooling is:

- `tools/harness/`, `.claude/`, `skills/`, `tools/kore/tests/`,
  `tools/kore/.husky`, `tools/kore/scripts`, the kore config files
  (`tools/kore/*.config.*`), the `check.yml`, `nightly.yml` and
  `integration.yml` workflows, `tools/kore/integration-setup.ts`, the setup
  of the integration tier, and `tools/kore/integration/`, its specs and support
  files.
- `.mise.toml` at the repository root, the task wiring and tool pins of the
  repository ([The judge precheck treats .mise.toml as developer tooling](0102-the-judge-precheck-treats-mise-toml-as-developer-tooling.md)).
- Test support inside `tools/kore/src`, by name: `*.fixtures.ts`,
  `*-fixtures.ts`, `*-support.ts`, `*.live.ts` (a live helper, not a live spec)
  and the `src/testing/` domain. A production file with such a name slips past;
  the judge reads the diff.
- Any `unconverted.txt` (`**/unconverted.txt`), the list of a domain's sources
  not yet converted to unit tests.
- The root `.gitignore`, in any change. An ignore line changes no behaviour, so
  the precheck reads every root `.gitignore` change as tooling, whether it adds
  a line or removes one. A nested `.gitignore` is product. The rule changed on
  2026-12-11; the refinement below records why.
- A file in the `tests/` folder of the gatekeeper policies, the observability
  config or the PostgreSQL API under `infra/`, unless its path has a `templates/`
  segment. Helm renders `templates/`, including the test hooks in
  `templates/tests/`, so those stay product. Any other `tests/` folder under
  `infra/` stays product. The rule changed on 2026-12-11; the refinement below
  records why.
- `tools/kore/package.json` when the diff changes only scripts or
  devDependencies. The precheck reads the whole manifest at the PR's merge base
  and at its head, and compares both without those two sections; a hunk is not
  read, because its context can hide the section header. A change to runtime
  `dependencies`, a package moved between sections, a change to any other key,
  a manifest that does not parse, or a side the precheck did not fetch is
  product. A diff of the manifest with no hunks (a mode change, a binary diff)
  is product.
- The lockfile, when the diff changes only dev-only packages (the root lockfile
  entry's devDependencies included). A change the precheck cannot place under a
  header in view of its own hunk is product, and so is a lockfile key that is
  not a package entry.
- A renamed file is tooling only when both its old and its new path are. A
  doc or spec counts as quiet only when both sides of a rename are, and the
  precheck lists a rename as `old -> new` so a message says what moved from
  where.

Everything else is product, including `release.yaml`, `apps`, `infra`,
`catalog`, charts and kore production code. The boundary fails closed.

A guard rule that starts enforcing changes what a session can run, but nothing
a user or a cluster observes. Its gate is [Guardrails change automatically and activate with approval](0080-guardrails-change-freely-activate-with-approval.md),
audit first or a person's recorded approval to enforce, not a delivery safety
pattern. Such a change declares `no-behaviour-change`.

## Consequences

- Tooling changes pass the precheck with the pattern they truthfully declare.
- A mixed diff of tooling and product still names the product paths.
- A diff that touches `tools/kore/package.json` costs the precheck three more
  `gh api` reads (the merge base and the manifest at both commits), and the
  precheck fails closed when one of them fails.
- A product file named like test support is not caught by the precheck; the
  judge's reading of the diff is the backstop.
- Cluster-facing detection also looks at the old path of a rename, for every
  pattern: a file moved out of `apps`, `infra`, `catalog` or a chart is still
  cluster-facing, so a live run is still required for those diffs.

## Refinement, 2026-12-11: the root `.gitignore` and test folders under `infra`

This refinement records why two rules of the Decision above changed. The Decision
now states both rules, and the rest of the Decision stands.

- The root `.gitignore` is tooling in any change. The earlier rule counted only
  the `test-results/` line, and it is replaced. A pull request that declares
  no-behaviour-change, [Promtool-test the service alert rules](https://github.com/corekraft/kore/pull/4704),
  adds an ignore line for a rendered test output folder. The precheck read that
  line as behaviour and asked for a live run, although no cluster reads it. The
  change is reversible.
- A file in the `tests/` folder of the gatekeeper policies, the observability
  config or the PostgreSQL API under `infra/` is tooling, unless its path has a
  `templates/` segment. Helm renders `templates/`, including the test hooks in
  `templates/tests/`, so those stay product. A change to a test file under a
  local chart still starts a helm upgrade. That upgrade changes nothing, because
  Helm renders manifests only from `templates/`. The rule names three folders,
  so the tests folders of other charts, such as those under `infra/charts`, stay
  product. Before this rule, a search found no
  chart, overlay or Argo CD application that reads a file from one of the three
  folders. The `gator verify` task reads the gatekeeper `tests/` folder, and the
  `promtool` tasks read the observability `tests/` folder. Both run outside a
  cluster. The rule names the three folders, not every `tests/` folder, because a
  rule for every folder would also skip the live run for a new file in the
  tests folder of a recursive manifest source, such as the crossplane functions
  folder.

A chart, a value file, a manifest, an environment overlay and a service manifest
under `infra/` still count as product, and so does a root path such as
`tests/service-alerts.test.yaml`, which is outside `infra/`.
