---
status: accepted
scope: platform
summary: Repository scans run through pinned mise tools - TruffleHog (secrets), OSV-Scanner (npm lockfiles), Semgrep with committed rules (SAST), actionlint and zizmor (workflows), hadolint (Dockerfiles) - gated in CI at any finding, with narrow inline ignores only.
date: 2026-11-08
last-verified: 2026-12-19
---

# ADR 0030: Security and quality scans

## Context

Nothing scanned the repository for leaked secrets, vulnerable dependencies,
unsafe code patterns, or workflow and Dockerfile mistakes. AGENTS.md already
requires pinned tools, no new runtime dependencies, secrets that never touch
git, and audit-before-enforce.

## Decision

- **Tools live in mise, not npm.** Each scanner is pinned in `.mise.toml` and
  mirrored in `infra/catalog/versions.yaml` and `infra/catalog/compatibility.md`.
  Each is at least two weeks old when pinned.
- **One task per scanner, plus `mise run scan`.** `scan-secrets` (TruffleHog),
  `scan-vulns` (OSV-Scanner), `scan-sast` and `scan-sast-test` (Semgrep),
  `scan-workflows` (actionlint, zizmor), `scan-dockerfiles` (hadolint). CI runs
  `mise run scan` in its own job of `check.yml`; it publishes and signs nothing.
- **Secrets.** TruffleHog scans full git history and the tracked files
  (`git ls-files`, so untracked and ignored paths such as `.kore/` are never
  opened), reporting verified, unknown, and unverified results.
  `.trufflehog-exclude` also names `.kore/`, `node_modules/`, build outputs, and
  `*.enc.yaml`: SOPS ciphertext is expected, and the age recipient in
  `.sops.yaml` is a public key. The scans pass `--no-verification`. In a control
  test with a local endpoint, each pass sent no verification request with
  those options.
- **Vulnerabilities.** OSV-Scanner reads each tracked npm lockfile (today
  `tools/kore/package-lock.json`; `apps/reference` has no dependencies and no
  lockfile). A test fails if a tracked lockfile is missing from the task.
  Container images are not scanned: it needs image pulls and the base-image
  digest is already pinned and reviewed under the pin-upgrade workflow.
- **SAST.** Semgrep runs only committed rules in `infra/policies/semgrep`
  (`child_process` shell use, path traversal from argv/env/request, credential
  names in logs, dynamic `RegExp`), with `--metrics=off` and no registry
  access. Rule tests sit beside the rules and run under `semgrep --test`. Test
  files are not scanned. Kubernetes and Helm manifests are covered by the OPA
  and Gatekeeper policies, so no Semgrep Kubernetes ruleset is added.
- **Audit-mode rules.** `infra/policies/semgrep/kore-audit.yaml` holds rules
  that report but never fail: `scan-sast-audit` runs them at severity INFO
  without `--error`, so the blocking `scan-sast` never loads them. A rule moves
  to `kore-node.yaml` at severity ERROR once the repository is clean of it.
  `kore-harness-process-cwd` flags `process.cwd()` in `tools/harness/src`
  outside `runtime/main-root.ts` and `runtime/root.ts`, the shared root
  resolver.
- **Workflows and Dockerfiles.** actionlint checks syntax and expressions;
  zizmor audits security (permissions, injection, pinning) offline. They
  overlap little. hadolint lints the one Dockerfile.
- **Threshold.** Every finding fails the build, at the default severity of each
  tool (zizmor: regular persona; hadolint: info and above). The repository was
  scanned clean before enforcement, so there is no baseline.
- **Ignore policy.** Never a blanket ignore. A false positive or accepted risk
  gets the narrowest entry: an inline `nosemgrep: <rule> -- <reason>` on the
  one line, or an exact path pattern with a comment in `.trufflehog-exclude`.
  Ignores for ciphertext, `.kore/`, and generated output are the only broad
  patterns.
  The one pass-scoped ignore is release-please's `CHANGELOG.md`: whole-file
  scanning reported a commit-hash link as an unverified GitHubOauth2 token, so
  `.trufflehog-exclude-tree` (the working-tree pass only) skips that path while
  the history pass still reads every committed version.

Refined 2026-12-19 by the change in [ci(check): run the knowledge-base check in the PR check on every pull request](https://github.com/corekraft/kore/pull/7108). The parts of the job `knowledge-base` in [check.yml](../../.github/workflows/check.yml) that read only the checkout always run, and each finding in them fails the job. A GitHub rate limit must not turn a pull request red, and a fault in the checkout must still fail the job. The step skips only one finding: a GitHub rate limit on the capability status read, after retries at 20, 40 and 60 seconds. The skip prints a `::notice::` line and writes two summary lines: `### kb-check skipped one part` and `- capability status: skipped, because GitHub rate-limited the read of the issue state after retries. Every part that reads only the checkout ran and passed. Rerun the job after the limit resets to run it.` The full run in `full.yml` still runs the capability status part.

Refined 2026-12-24 by the change in [fix(harness): each secret scan runs with the same safe options](https://github.com/corekraft/kore/pull/8994). Each pass of the secret scan passes `--no-verification`. A control test, with a custom detector that verifies against a local endpoint, shows that each pass sends no request with those options, and at least one request without `--no-verification`. The publish scan passes `--no-ignore-tag`, so it reports a finding on a line that carries a trufflehog:ignore comment. The scan task does not verify a finding, so it sends no value from the repository to another service.

Refined 2026-12-24: each secret scan uses the same rules, from `tools/image-secret-scan/rules.yaml`, so that one file holds the rules of every scan. A missing rule file fails the scan, because a scan without its rules must not pass.

## Not added

- **shellcheck:** no shell scripts are tracked.
- **kubeconform:** rendered charts include CRDs whose schemas need network or a
  vendored schema set; `kore validate`, OPA, and Gatekeeper tests already cover
  the manifests.
- **npm license check:** the CLI has no runtime dependencies, so little to
  check; revisit if one is added.

## Consequences

- In the control test, the secret scans sent no verification request with
  `--no-verification`. OSV lookups need network, so `scan-vulns` is not fully
  offline; the other scans are.
- New lockfiles, workflows, and Dockerfiles must be added to their task. The
  lockfile case is tested.
- Scanner upgrades follow the pin-upgrade skill; new rules can add findings.
