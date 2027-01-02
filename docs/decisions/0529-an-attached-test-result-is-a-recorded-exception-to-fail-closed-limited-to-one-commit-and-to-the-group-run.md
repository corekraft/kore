---
status: accepted
scope: platform
summary: A test job may rest on a test result that an agent attached for one exact commit, and a group run checks it.
date: 2027-01-02
last-verified: 2027-01-02
---

# ADR 0529: An attached test result is a recorded exception to Fail closed, limited to one commit and to the group run

Source: [`infra/plans/30-agent-factory.md` § Records](../../infra/plans/30-agent-factory.md#records-decisions)

Refines: [Every pull request carries evidence tied to its head commit](0195-every-pull-request-carries-evidence-tied-to-its-head-commit.md)

## Context

The principle [Fail closed](../principles/platform/fail-closed.md) refuses an action when Kore cannot prove that it is safe. Today a test job on GitHub gives that proof for each head commit. GitHub runs for each push take too long to keep up with 200 merges in one hour. The plan lets an agent run the tests before its push and attach the result. The test job can then rest on that result.

The refined record asks for evidence that a tool makes locally, in a clean checkout of each head commit, and it never pays for CI. The GitHub test job is not part of that evidence. It belongs to the current checks, not to that record. The attached result changes that test job. This record lets it pass on a result that an agent attached for one commit. This applies while the flag main-group-run is on.

A simulation in the research [five-minute merges: the facts behind the plan](../../docs/research/five-minute-merges.md) measured the effect. With short checks on GitHub only, 53 percent of the merges are in time. With attached results, 91.5 percent are in time with one machine. These numbers use planned job times that are not verified.

## Decision

1. While the flag main-group-run is on, a test job may pass on an attached test result. While the flag is off, each test job runs on GitHub. The result must meet these conditions:
   - It names one exact commit, the commands run, the counts and the end code.
   - Its end code is 0, no test fails, and its commands cover the tests of the job.
   - A missing, unreadable or partial result means the job runs on GitHub.
   - The tool writes the result when the test command runs. The agent types none of it.
2. A sensitive change always runs its tests on GitHub. It never rests on an attached result. The [Factory glossary](../domains/factory/GLOSSARY.md) defines a sensitive change.
3. A group run on main tests the whole suite on the newest commit of main. A release needs a green group run on its exact commit.

## Consequences

- This record is the only exception to Fail closed for test jobs. Every other refusal stays as the principle states it.
- The limit of the exception: an agent has the account of the owner, so it can write a false result. The group run finds a false result after the merge and before a release. It finds one only when a test fails. A false result can stay on main until the group run that covers its commit finds it. That takes the wait for the group run, the run itself, and up to 15 minutes of merges on a red main. See [A group run on main replaces the push runs, and merges continue for 15 minutes on a red main](../domains/factory/decisions/0523-a-group-run-on-main-replaces-the-push-runs-and-merges-continue-for-15-minutes-on-a-red-main.md).
- A new push needs a new attached result. An old result never covers a new commit.
