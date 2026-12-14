# Typecheck, lint, format, and related unit tests pass before a commit or in CI `check`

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
[The commit hook typechecks, lints and formats, and CI check runs the related tests and type-aware lint](../../decisions/0253-the-commit-hook-typechecks-lints-and-formats-and-ci-check-runs-the-related-tests-and-type-aware-lint.md).
_Enforced: commit hooks (typecheck, plain lint, format), post-edit hook (plain lint and
a format check of each edited TypeScript file under `tools/kore/src`, `tools/harness/src`
and `tools/harness/tests`), stop hook (typecheck), CI `check` (typecheck,
lint, related tests, scans), CI `full` (full suites), judge precheck (full run for the
head)._

Part of the [Changes principles in `AGENTS.md`](../../../AGENTS.md).
