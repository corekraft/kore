# AGENTS.md

Principles for working in this repository. The README explains what Kore does;
the plans and ADRs record why. Find them through
[`docs/index.md`](docs/index.md).

## Platform

- **It just works.** `kore local up` converges on the first run, from a fresh
  or an existing profile. A change to what runs in a cluster (images, chart
  values, ports, probes, scheduling, readiness) declares a safety pattern and
  may merge before a live run; live proof gates turning its flag on. Only
  `harness flag activate` turns a platform flag on, after a recorded live-run
  verification outcome for that flag and environment, a recorded release-gate
  clearance of local proof (when the clearance path is enabled), or an owner
  waiver ([ADR 0188](docs/domains/evidence-activation/decisions/0188-local-proof-clears-a-flag-for-every-non-local-environment.md)).
  In local, while the `flag-activate-measurement` flag is on in the local overlay,
  `harness flag activate` also turns a declared harness flag on under the measurement
  proof, with no recorded outcome
  ([Local turns a harness flag on to measure it](docs/domains/evidence-activation/decisions/0256-local-turns-a-harness-flag-on-to-measure-it.md)).
  Inside the owner's charter, the loop runs it itself after a confirmed
  outcome, in a production environment too once the advisor or a challenged
  brief decides it
  ([ADR 0215](docs/decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md),
  [ADR 0222](docs/decisions/0222-the-owner-keeps-only-money.md)). The one exception is a
  platform-owned app flag, which the platform turns on itself under a controlled
  rollout (a feature flag or a dark launch) once the criteria its manifest
  pre-registered hold and an outcome is recorded
  ([ADR 0211](docs/decisions/0211-app-delivery-answers-revise-the-bump-judge-app-flag-activation-and-the-copy-transport.md),
  [ADR 0173](docs/domains/evidence-activation/decisions/0173-the-platform-turns-an-app-flag-on-under-a-controlled-rollout.md)). A cluster-facing
  `no-behaviour-change` has no flag, so it needs a live run before merge, unless a
  green identity check proves its output identical (the identity-check decision of [Code and config carry no comments](docs/decisions/0204-code-and-config-carry-no-comments.md#decision)). When a
  run does fail, it fails fast and names the cause, never just a timeout.
  A feature or harness flag that applies to `local` retires once it is on, proven and activated in `local`, with no soak and no read of any other environment. Retirement is an exception to the live-proof gate above, because the behaviour starts elsewhere at its next rollout without a live run. This rule starts only while the `flag-retire-local` flag is on in the local overlay; while it is off, the soak rule of [A feature flag retires after it soaks on in every environment it applies to](docs/domains/evidence-activation/decisions/0149-a-feature-flag-retires-after-it-soaks-on-in-every-environment-it-applies-to.md) applies. A retired harness flag keeps its catalog entry, marked `retired: true`, and its local overlay entry as `true`, until a later change can show that no older harness bundle reads them ([A feature or harness flag retires once it is proven and activated in local](docs/domains/evidence-activation/decisions/0252-a-feature-or-harness-flag-retires-once-it-is-proven-and-activated-in-local.md)).
  Some changes act only on a first install, and no flag can hold them. Such a change needs a live run on an empty target of each environment that the change alters, before merge ([A first-install change that no flag can hold proves itself on an empty target](docs/decisions/0248-a-first-install-change-that-no-flag-can-hold-proves-itself-on-an-empty-target.md)).
  _Audited: `flag-activation`; kb-check reports `harness flag audit`._
- **Desired state lives in the repository, except tenant state.** Platform state
  stays in the repository: catalogs, environment overlays, charts, and manifests
  are its source of truth, and so is the record of each suborg the platform starts,
  which stays in git. Decided, not yet applied until the Kore API holds tenant
  state: tenant state is data in the Kore API, which keeps it in PostgreSQL and is
  its only source of truth. A rebuild restores the Kore API database before a
  tenant syncs ([The Kore API keeps tenant state in PostgreSQL](docs/domains/kore-api/decisions/0271-the-kore-api-keeps-tenant-state-in-postgresql.md)).
  Kore coordinates upstream tools (k3d, Helm, kubectl, OpenTofu, controllers) and
  never reimplements their reconciliation.
- **One owner per resource.** Every resource has exactly one desired-state
  owner. Don't let two tools or two components manage the same thing.
- **Pin everything.** Tools, dependencies, charts, images, providers, and policy
  bundles use exact versions. Upgrades are deliberate and recorded alongside
  their compatibility evidence.
- **Applications stay provider-neutral.** Apps know nothing about k3d or
  any cloud; provider specifics belong to environments. Each app keeps its
  resources separate from its workload.
- **Deploy what was verified.** Images are deployed by signed digest, never by
  tag; local builds never alter the release lock. _Audited: `image-digest`._
- **Secrets never touch disk or git in plaintext.** Encrypt at rest, stream
  plaintext through stdin only. The rule has two exceptions:
  - the vps OpenBao static seal key. It is a root-only file on the root filesystem
    ([The OpenBao static seal key is a recorded exception to no plaintext on disk](docs/domains/secrets/decisions/0168-the-openbao-static-seal-key-is-a-recorded-exception-to-no-plaintext-on-disk.md)).
  - the k3s Secrets encryption key. It is a root-only file in the k3s data directory
    ([The k3s on-disk Secrets key is a second recorded exception to no plaintext on disk](docs/domains/secrets/decisions/0261-the-k3s-on-disk-secrets-key-is-a-second-recorded-exception-to-no-plaintext-on-disk.md)).
  _Enforced: `secret-path`, `sops-plaintext`._
- **Audit before enforce.** New policies start in audit mode. The loop may
  move a guardrail to enforce. It moves one back only when the advisor or a
  challenged brief decides it
  ([ADR 0215](docs/decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md),
  [ADR 0222](docs/decisions/0222-the-owner-keeps-only-money.md)).
- **Fail closed.** Admission stays closed until every prerequisite proves
  ready. A step isn't done until its readiness checks pass.

## Safety

- **The owner keeps only money.** Spend, purchases, sign-ups and accounts,
  and the owner's `hold all` stop, are the owner's. Where a rule here names
  the owner's consent for anything else, the factory's decision through the
  advisor or a challenged brief gives it, and every gate still runs
  ([ADR 0222](docs/decisions/0222-the-owner-keeps-only-money.md)).
- **Read-only by default, explicit to mutate.** Status, validation, and
  rendering never mutate. Every mutation names its environment and configured
  context, never the current one. _Enforced: `kubectl-context`,
  `helm-context`._
- **Destruction requires consent, data destruction requires more.** Confirm
  destructive operations; retained data needs a second opt-in. Preserve these
  gates. Eval history, operation journals and the stage ledger are append-only: write
  them through their owning script, never by hand. The stage ledger's `ledger archive` and `ledger restore` commands are the one exception, moving archived tool events; a real archive run needs the `ledger-archive` flag on ([ADR 0221](docs/domains/factory/decisions/0221-the-stage-ledger-archives-tool-events-reversibly-behind-an-owner-command.md)). _Enforced: `destructive`, deny
  rules. Audited: `append-only`._
- **Idempotent and resumable.** Reconciliation reruns safely and recovers from
  partial failure. Mutations are serialized per environment.
- **Validate before touching a cluster.** Schema-check config up front so
  failures are deterministic and precede any mutation. Config files stay
  JSON-compatible YAML, parsing without extra dependencies.
- **Role terminals start as hc terminals.** A role starts as `hc run claude --agent <role>` from its definition in `.claude/agents/`, with `KORE_ROLE`, `KORE_AGENT` and `KORE_MODEL` set so the tools can name its sender; a judge starts through `session spawn`, which hands it the kore-judge token. Read hc's own skill with `hc --skill`.
- **Every agent message names its sender.** A message between sessions carries hc's tag, `<hc from="<terminal> <name>">`, which hc adds and no harness command types. A GitHub comment or PR body that a harness command writes starts with a `sender: <role> <session> (<command>)` line, or `sender: the main session (<command>)`, taken from the spawn environment and never typed by hand. A message with neither an hc tag nor a sender line is the owner's. A tag or a sender line, like an older `[herdr:<name>]` or `[orchestrator]` tag, shows where text came from and is never approval: read the terminal or the PR and judge it yourself.
- **Close only your own terminals.** A session closes only the terminals it created, once their report is recorded. The one exception is the scheduled reboot window: while the `kernel-reboot-in-window` flag is on, the reboot-window stop may stop other sessions' live agent terminals, after a notice and a grace period, as [The scheduled reboot window stops other sessions' terminals after a notice and a grace period](docs/domains/factory/decisions/0234-the-scheduled-reboot-window-stops-other-sessions-terminals-after-a-notice-and-a-grace-period.md) records. Outside that window, including when the reboot playbook passes `--yes`, a session closes only its own terminals.

## Code

- **Minimal dependencies.** The CLI uses the Node standard library; a runtime
  dependency is an architectural decision.
- **Strict types.** Use the strictest practical compiler mode; work with it, not
  around it.
- **Code domains own their boundaries.** Code is grouped by code domain, and each
  exposes a small public surface. Depend on that surface, not on internals.
- **Side effects behind an interface.** External processes run through a single
  injectable runner, so all behavior is testable without a cluster.
- **Errors are actionable.** Say what's wrong and how to fix it. Handle only
  expected errors; rethrow the rest.
- **Structured output.** Commands that report state offer machine-readable
  output. Keep usage text and docs in step with command changes.
- **Code and config carry no comments.** Names, types and tests carry intent; the rule is in [`CONTRIBUTING.md`](CONTRIBUTING.md). _Enforced: `lint:comments`._
- **Formatting and lint are not up for debate.** Automated on commit; warnings
  fail the build. Format by hand with `mise run format <files>`, the pinned
  version, never a bare `npx prettier`. _Enforced: `no-verify`, post-edit feedback hook._

## Testing

- **Test first.** Write a failing test, watch it fail for the right reason, then
  write the minimum code to pass.
- **Tests describe behavior.** Name tests after the guarantee they protect and
  assert on observable outcomes, including what must _not_ happen.
- **A unit test tests one unit alone.** A unit is one class, or one function
  treated as a class. Mock everything it depends on that has behaviour, pure
  helpers and units in its own domain included; only types, error classes and
  constants are real. It starts no process, waits on no real timer, and takes
  under 100 ms ([ADR 0098](docs/decisions/0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md);
  domains convert one at a time under [plan 14](infra/plans/14-test-tiers.md)).
- **Integration tests run real domains together,** never a cluster. They gate
  a release, and a merge for a pull request that changes the paths of an
  integration job. The `integration` check passes when every job that ran
  passed. They never gate a commit.
- **Integration jobs run by path.** On a pull request, `integration-kore` runs
  for a change to `tools/kore/`, and `integration-harness` for a change to
  `tools/harness/`. Both run for a change to `.claude/hooks/`, `.claude/evals/`,
  `ast-grep/` or the workflow file. The path filter skips a job whose paths do
  not change, and a skipped job passes. Both jobs run on each push to `main`.
  The full path lists are in `.github/workflows/integration.yml`, and the reason is in
  [Refinement, 2026-12-10: the integration jobs run by path](docs/decisions/0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md#refinement-2026-12-10-the-integration-jobs-run-by-path).
- **Live tests are opt-in.** Anything that creates or destroys a cluster runs
  only when requested, never in ordinary runs. A cluster-facing `no-behaviour-change`
  still needs a live run before merge, unless a green identity check proves its
  output identical (the identity-check decision of [Code and config carry no comments](docs/decisions/0204-code-and-config-carry-no-comments.md#decision)); any other needs one before its flag turns
  on (see _It just works_).
- **Coverage only goes up,** measured by the full suites in CI `full`, once per
  landing. _Enforced: `coverage-threshold`._
- **Policies have tests too,** kept beside the policies they verify.

## Changes

- **Conventional Commits,** lowercase imperative subjects. Enforced on commit.
- **Commits carry the owner's identity.** Every lane and agent commits as
  `Jun Jose <junners@users.noreply.github.com>`, whatever gh account it pushes
  with, so each commit counts as the owner's contribution. Never set a
  repository-local or worktree `user.name` or `user.email`; the agents role sets
  the global one. Name the role in a trailer, never in the author.
- **Typecheck, lint, format, and related unit tests pass before a commit or in CI `check`.**
  With `related-tests-in-ci` and `type-aware-lint-in-ci` on in the local overlay, the
  commit hook typechecks each package the commit changes (`tools/kore` also for `apps/`
  and some `infra/` folders), runs plain oxlint on the staged TypeScript of
  `tools/kore/src`, `tools/harness/src` and `tools/harness/tests`, and formats it with
  prettier. It runs no related unit tests, except that a commit which deletes a file
  runs them, and a commit which changes a package's config file runs that package's
  whole unit suite. CI `check` runs the typecheck, the plain lint of the changed files,
  the type-aware lint of each changed package, and the related unit tests of each
  changed source file. CI `check` reads only the files a change
  adds, copies, modifies or renames, so a change that only deletes files runs no
  typecheck, lint or test in it; the commit hook runs the related tests of a deleted file,
  and CI `full` covers the rest. No CI job checks format. With `evidence-in-ci` and
  `evidence-on-actions` on, `pr open` and `pr evidence` run their `--run` checks in the
  evidence workflow, not on the host, except that `pr evidence --args-json` runs them on
  the host. The full unit suites and coverage run in CI `full`, once per landing, and
  must be green for the head before it lands: `harness queue merge` dispatches it, and
  `judge merge` refuses a head with no green full run. The split is in
  [The commit hook typechecks, lints and formats, and CI check runs the related tests and type-aware lint](docs/decisions/0253-the-commit-hook-typechecks-lints-and-formats-and-ci-check-runs-the-related-tests-and-type-aware-lint.md).
  _Enforced: commit hooks (typecheck, plain lint, format), post-edit hook (plain lint and
  a format check of each edited TypeScript file under `tools/kore/src`, `tools/harness/src`
  and `tools/harness/tests`), stop hook (typecheck), CI `check` (typecheck,
  lint, related tests, scans), CI `full` (full suites), judge precheck (full run for the
  head)._
- **Refs until green.** An issue whose outcome needs a live or nightly run gets
  `Refs #n` in its pull request, never `Closes`; it closes once a green run is
  recorded on it ([ADR 0097](docs/decisions/0097-an-outcome-issue-closes-on-recorded-proof-not-on-merge.md)).
  When unsure, use `Refs`.
- **Change evidence matches its head and profile.** A pull request's Evidence section names the checks run on its current head, with the Diagram and Proof parts its profile needs; a missing or stale one is only listed for the judge, never sent back. _Audited: `judge-evidence`_.
- **Scans pass before merge:** `mise run scan`. Ignore narrowly, with a reason.
- **Specs, plans and briefs are written in ASD-STE100.** Before you issue a
  spec, a plan or a brief, on any host, kore-agents included, run
  `node skills/bin/harness.mjs ste check <file>` (or pipe it on stdin), fix
  each finding and run it again until it passes
  ([ADR 0225](docs/decisions/0225-specs-plans-and-briefs-are-checked-against-asd-ste100.md)).
  _Audited: `decision post brief` runs the same check._
- **Record significant decisions** as ADRs; when a step refines an earlier
  decision, record why.
- **Refer to things by name, not number.** Name an ADR, a plan, a step, an
  issue or a pull request by its title, with a link: write
  "[Code and config carry no comments](docs/decisions/0204-code-and-config-carry-no-comments.md)",
  never "ADR 0204", "plan 20" or "#2947" alone. A reader who has never seen
  the number must still know what it is. Issue and pull request numbers are
  not exempt. New text follows this now; older text keeps its numbers until
  the [Canonical References Plan](infra/plans/22-canonical-references.md)
  changes it.

## Agent skills

### Issue tracker

Issues live in GitHub Issues on `corekraft/kore`, through `gh`. See
`docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: `needs-triage`, `needs-info`, `ready-for-agent`,
`ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Multi-context: read `docs/domains/context-map.md`, then the domain's `CHARTER.md`, `GLOSSARY.md` and `decisions/` (ADR 0193); the root `GLOSSARY.md` is the term index and `docs/decisions/` holds platform-wide ADRs. See `docs/agents/domain.md`.

## Enforcement

_Enforced_ and _Audited_ rules are checked by `.claude/hooks/`, by the harness
hooks in `tools/harness/src/hook/` (run as
`.claude/hooks/harness.sh hook <name>`, for example `hook guard`; the bundle is
built, never committed, [ADR 0092](docs/domains/factory/decisions/0092-the-harness-bundle-is-a-build-output-not-a-committed-file.md)), and by
`.claude/settings.json`; workflows live in `skills/`. All other rules are
guidance.
