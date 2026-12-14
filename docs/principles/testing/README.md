# Testing principles

What each test tier proves, and when it runs. Each line is the rule in short; its link holds the full rule.
Rules marked _Enforced_ or _Audited_ are checked by a hook; the rest are
guidance ([Enforcement](../README.md#enforcement)).

- **[Test first](test-first.md).** Write a failing test, watch it fail for the right reason, then write the minimum code.
- **[Tests describe behavior](tests-describe-behavior.md).** Name tests after the guarantee; assert observable outcomes, including what must _not_ happen.
- **[A unit test tests one unit alone](unit-tests-test-one-unit-alone.md).** Mock everything with behaviour; no process, no real timer, under 100 ms.
- **[Integration tests run real domains together](integration-tests.md),** never a cluster; they gate a release and a merge that changes their paths, never a commit.
- **[Integration jobs run by path](integration-jobs-run-by-path.md).** On a pull request each integration job runs for its own paths; both run on each push to `main`.
- **[Live tests are opt-in](live-tests-are-opt-in.md).** Anything that creates or destroys a cluster runs only when requested.
- **[Coverage only goes up](coverage-only-goes-up.md),** measured by CI `full` once per landing. _Enforced: `coverage-threshold`._
- **[Policies have tests too](policies-have-tests.md),** kept beside the policies they verify.

Back to [`AGENTS.md`](../../../AGENTS.md).
