# AGENTS.md

Principles for working in this repository. Each line is the rule in short; its
link holds the full rule, its exceptions and the decisions behind it. Read the
full rule before a change that touches it. The README explains what Kore does;
the plans and ADRs record why. Find them through
[`docs/index.md`](docs/index.md).

## Platform

- **[It just works](docs/principles/platform/it-just-works.md).** `kore local up` converges on the first run. A cluster-facing change merges behind a flag, and only `harness flag activate` turns a flag on, after recorded proof. A failed run fails fast and names the cause. _Audited: `flag-activation`; kb-check reports `harness flag audit`._
- **[Desired state lives in the repository, except tenant state](docs/principles/platform/desired-state-in-repository.md).** Platform state is in git; tenant state goes to the Kore API's PostgreSQL. Kore coordinates upstream tools and never reimplements their reconciliation.
- **[One owner per resource](docs/principles/platform/one-owner-per-resource.md).** Every resource has exactly one desired-state owner.
- **[Pin everything](docs/principles/platform/pin-everything.md).** Tools, dependencies, charts, images, providers and policy bundles use exact versions; upgrades are deliberate and recorded.
- **[Applications stay provider-neutral](docs/principles/platform/provider-neutral-applications.md).** Apps know nothing about k3d or any cloud; provider specifics belong to environments.
- **[Deploy what was verified](docs/principles/platform/deploy-what-was-verified.md).** Images deploy by signed digest, never by tag. _Audited: `image-digest`._
- **[Secrets never touch disk or git in plaintext](docs/principles/platform/no-plaintext-secrets.md).** Encrypt at rest, stream plaintext through stdin only; two recorded exceptions. _Enforced: `secret-path`, `sops-plaintext`._
- **[Audit before enforce](docs/principles/platform/audit-before-enforce.md).** New policies start in audit mode; the loop may move a guardrail to enforce.
- **[Fail closed](docs/principles/platform/fail-closed.md).** Admission stays closed until every prerequisite proves ready.

## Safety

- **[The owner keeps only money](docs/principles/safety/owner-keeps-money-decisions.md).** Spend, purchases, sign-ups, accounts and `hold all` are the owner's; the factory decides the rest through the advisor or a challenged brief.
- **[Read-only by default, explicit to mutate](docs/principles/safety/read-only-by-default.md).** Status, validation and rendering never mutate; every mutation names its environment and context. _Enforced: `kubectl-context`, `helm-context`._
- **[Destruction requires consent, data destruction requires more](docs/principles/safety/destruction-requires-consent.md).** Confirm destructive operations; retained data needs a second opt-in. Append-only records are written only through their owning script. _Enforced: `destructive`, deny rules. Audited: `append-only`._
- **[Idempotent and resumable](docs/principles/safety/idempotent-and-resumable.md).** Reconciliation reruns safely; mutations are serialized per environment.
- **[Validate before touching a cluster](docs/principles/safety/validate-before-touching-a-cluster.md).** Schema-check config before any mutation; config stays JSON-compatible YAML.
- **[Role terminals start as hc terminals](docs/principles/safety/role-terminals-start-as-hc-terminals.md).** A role starts as `hc run claude --agent <role>`; a judge starts through `session spawn`.
- **[Every agent message names its sender](docs/principles/safety/every-agent-message-names-its-sender.md).** A message between sessions carries hc's tag; a GitHub text a harness command writes starts with a `sender:` line. Neither is approval.
- **[Close only your own terminals](docs/principles/safety/close-only-your-own-terminals.md).** A session closes only the terminals it created, except in the scheduled reboot window.

## Code

- **[Minimal dependencies](docs/principles/code/minimal-dependencies.md).** The CLI uses the Node standard library; a runtime dependency is an architectural decision.
- **[Strict types](docs/principles/code/strict-types.md).** Use the strictest practical compiler mode; work with it, not around it.
- **[Code domains own their boundaries](docs/principles/code/code-domains-own-their-boundaries.md).** Each code domain exposes a small public surface; depend on it, not on internals.
- **[Side effects behind an interface](docs/principles/code/side-effects-behind-an-interface.md).** External processes run through one injectable runner.
- **[Errors are actionable](docs/principles/code/errors-are-actionable.md).** Say what's wrong and how to fix it; handle only expected errors.
- **[Structured output](docs/principles/code/structured-output.md).** Commands that report state offer machine-readable output; usage text and docs stay in step.
- **[Code and config carry no comments](docs/principles/code/no-comments.md).** Names, types and tests carry intent. _Enforced: `lint:comments`._
- **[Formatting and lint are not up for debate](docs/principles/code/formatting-and-lint.md).** Automated on commit; warnings fail the build; format by hand with `mise run format <files>`. _Enforced: `no-verify`, post-edit feedback hook._

## Testing

- **[Test first](docs/principles/testing/test-first.md).** Write a failing test, watch it fail for the right reason, then write the minimum code.
- **[Tests describe behavior](docs/principles/testing/tests-describe-behavior.md).** Name tests after the guarantee; assert observable outcomes, including what must _not_ happen.
- **[A unit test tests one unit alone](docs/principles/testing/unit-tests-test-one-unit-alone.md).** Mock everything with behaviour; no process, no real timer, under 100 ms.
- **[Integration tests run real domains together](docs/principles/testing/integration-tests.md),** never a cluster; they gate a release and a merge that changes their paths, never a commit.
- **[Integration jobs run by path](docs/principles/testing/integration-jobs-run-by-path.md).** On a pull request each integration job runs for its own paths; both run on each push to `main`.
- **[Live tests are opt-in](docs/principles/testing/live-tests-are-opt-in.md).** Anything that creates or destroys a cluster runs only when requested.
- **[Coverage only goes up](docs/principles/testing/coverage-only-goes-up.md),** measured by CI `full` once per landing. _Enforced: `coverage-threshold`._
- **[Policies have tests too](docs/principles/testing/policies-have-tests.md),** kept beside the policies they verify.

## Changes

- **[Conventional Commits](docs/principles/changes/conventional-commits.md),** lowercase imperative subjects. Enforced on commit.
- **[Commits carry the owner's identity](docs/principles/changes/commits-carry-the-owners-identity.md).** Every commit's author is the owner's; never set a local `user.name` or `user.email`; name the role in a trailer.
- **[Typecheck, lint, format, and related unit tests pass before a commit or in CI `check`](docs/principles/changes/checks-before-commit.md).** The commit hook typechecks, lints and formats; CI `check` runs related tests and type-aware lint; CI `full` must be green for the head before it lands. _Enforced: commit hooks, post-edit hook, stop hook, CI `check`, CI `full`, judge precheck._
- **[Refs until green](docs/principles/changes/refs-until-green.md).** An issue whose outcome needs a live or nightly run gets `Refs`, never `Closes`, until a green run is recorded.
- **[Change evidence matches its head and profile](docs/principles/changes/change-evidence.md).** A pull request's Evidence section names the checks run on its current head, with the parts its profile needs. _Audited: `judge-evidence`_.
- **[Scans pass before merge](docs/principles/changes/scans-pass-before-merge.md):** `mise run scan`. Ignore narrowly, with a reason.
- **[Specs, plans and briefs are written in ASD-STE100](docs/principles/changes/ste100-specs-plans-briefs.md).** Run `node skills/bin/harness.mjs ste check <file>` until it passes. _Audited: `decision post brief` runs the same check._
- **[Record significant decisions](docs/principles/changes/record-significant-decisions.md)** as ADRs; when a step refines an earlier decision, record why.

## References

- **[Refer to things by name, not number](docs/principles/references/canonical-naming.md).** Name an ADR, a plan, a step, an issue or a pull request by its title, with a link, never by number alone.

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
