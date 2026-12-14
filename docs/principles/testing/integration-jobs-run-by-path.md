# Integration jobs run by path

On a pull request, `integration-kore` runs
for a change to `tools/kore/`, and `integration-harness` for a change to
`tools/harness/`. Both run for a change to `.claude/hooks/`, `.claude/evals/`,
`ast-grep/` or the workflow file. The path filter skips a job whose paths do
not change, and a skipped job passes. Both jobs run on each push to `main`.
The full path lists are in `.github/workflows/integration.yml`, and the reason is in
[Refinement, 2026-12-10: the integration jobs run by path](../../decisions/0098-unit-tests-mock-everything-outside-the-unit-and-integration-tests-gate-only-a-release.md#refinement-2026-12-10-the-integration-jobs-run-by-path).

Part of the [Testing principles in `AGENTS.md`](../../../AGENTS.md).
