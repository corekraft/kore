---
status: accepted
summary: evidence.yml may write pull requests and commit statuses, because its one job runs only on a main workflow_dispatch run, on a head in this repository, with only the three scopes pr evidence needs; the signer guard admits that job by name and exact scopes.
date: 2026-12-08
last-verified: 2026-12-08
---

# ADR 0240: The evidence workflow holds pull request and status write scopes on a main run

Source: [`infra/plans/19-capability-tiers.md` § Tier 9 queue](../../../../infra/plans/19-capability-tiers.md#tier-9-queue-factory-throughput-and-hygiene-unscored)

Refines: [Managed platform images from the mirror](../../images/decisions/0044-managed-platform-images-from-the-mirror.md)

## Context

`harness pr evidence` runs on the host of a writer. For each run it checks out the head and the merge base, runs `npm ci` in each, and runs the named commands and tests. Writers run it again after each push, so it uses a large part of the host. The repository is public, so a GitHub Actions runner costs nothing.

The signer guard, `workflow-permissions`, refuses a write scope in every workflow except `release.yaml` and one job of `nightly.yml` ([Managed platform images from the mirror](../../images/decisions/0044-managed-platform-images-from-the-mirror.md)). A job that writes the body of a pull request and a commit status needs `pull-requests: write` and `statuses: write`.

## Decision

1. **One job holds the scopes.** The job `evidence` in `evidence.yml` holds exactly `contents: read`, `pull-requests: write` and `statuses: write`. The guard admits it by its file, its name and its exact scopes. The same scopes on another job or in another file, an extra scope, `write-all`, or a missing scope still fail.
2. **It runs only on main and only on dispatch.** The job has `if: github.ref == 'refs/heads/main'`, and `workflow_dispatch` is the only trigger. A dispatch on another ref skips the job. A branch cannot change the workflow or the harness that makes the proof. The guard checks both.
3. **GitHub enforces main.** The job names the GitHub environment `evidence`. The owner limits the deployment branches of that environment to `main`. GitHub then stops a run from any other ref, and the `if` line is not the only control. The guard requires `environment: evidence` on the job. The owner creates the environment and sets its deployment branches; the repository cannot do that.
4. **The harness comes from main.** The workflow checks out main, builds the harness from it, and only then fetches the head of the pull request. The code of the pull request runs only inside the checkout that `pr evidence` makes, never in the build.
5. **The workflow refuses a head in a fork.** Before any code of the pull request runs, the workflow reads `isCrossRepository` and stops for a fork. A head in this repository has an author with push access, who can already write the body and the status.
6. **The harness checks the arguments.** The input `args` is one JSON list. `pr evidence --args-json` accepts only `--run`, `--test` and `--diagram`, each followed by a value, and refuses all else. The value after `--diagram` is the Mermaid text, so no path on the runner reaches the body. Every input goes to the harness through `env:`, never into the text of a `run:` step.
7. **The guard checks the scopes, and a second check reads the steps.** The signer guard checks the file, the job name, the scopes, the `if` line, the trigger and the environment name. A second check runs in the same hook on `evidence.yml`. It reads the steps of the job.
8. **The step check covers points 4, 5 and 6.** The first step is the checkout of main, with no token kept and no other ref. Every action names a full commit, and the build of the harness comes before the fetch of the head. A step reads `isCrossRepository` before that fetch. No `run:` step holds an expression. A spec holds a good workflow and one failing case per rule, so the workflow pull request carries those tests.

## Consequences

- The argument check stops an option from reaching the harness; it does not make the commands safe. The commands run as the runner user with the job environment. A process of the same user can read the token. The protection is the list in the points above. Only a user with write access can dispatch. The head is in this repository, and the token holds three scopes and ends with the job.
- On the runner the line `sender:` in the body names the main session, because the runner has no role. A run on a host names its own role.
- A scope that `gh` needs and the job lacks fails only on the first dispatch after the merge, because the workflow runs only from main. The failure names the call.
