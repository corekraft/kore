import { RELEASE_BRANCH, SHA } from "./release-gate-wait-constants-support.js";

export const passedLine = `Commit ${SHA} passed integration.yml integration-kore, integration.yml integration-harness and check.yml check.\n`;

export const pendingPassedLine = (number: number, commit: string) =>
  `Release pull request #${number} merge commit ${commit} passed integration.yml integration-kore, integration.yml integration-harness and check.yml check.\n`;

export const timedOut = (waiting: string) =>
  `::error::The release gate timed out after 0 seconds on commit ${SHA}: ${waiting}. Inspect the push runs of integration.yml and check.yml on ${SHA}, fix what blocks them, or rerun the release.\n`;

export const cancelledRun = (
  workflow: string,
  name: string,
  conclusion: string,
) =>
  `::error::${workflow} job ${name} concluded ${conclusion} in a cancelled run on commit ${SHA}. The session that merges a batch cancels the push runs of each commit except the last one. If ${SHA} is not the last commit of its batch, there is nothing to do: the release run of the last commit goes on. If ${SHA} is the last one, rerun the cancelled run, then start release.yaml again.\n`;

export const concluded = (workflow: string, name: string, conclusion: string) =>
  `::error::${workflow} job ${name} concluded ${conclusion} on commit ${SHA}. Get the job green on this commit, then start release.yaml again; a fix needs a new commit.\n`;

export const skippedJob = (workflow: string, name: string) =>
  `::error::${workflow} job ${name} was skipped on commit ${SHA}. The release needs a job that ran. Open the push run and look for the cause. If a job before it failed, rerun the failed jobs of that run, then start release.yaml again. If a condition skipped the job, repair the condition in a new commit; the release run of that commit starts by itself.\n`;

export const pendingConcluded = (
  number: number,
  commit: string,
  name: string,
  conclusion: string,
  runId: number,
) =>
  `::error::release pull request #${number} merge commit ${commit}: integration.yml run ${runId} job ${name} concluded ${conclusion}. To continue, rerun the failed or cancelled jobs of run ${runId}, then start release.yaml again. If the job fails again, the fault is real. A new commit does not clear merge commit ${commit}. Owner-main decides how to clear pull request #${number}; do not change its label.\n`;

export const pendingCancelled = (
  number: number,
  commit: string,
  subject: string,
  name: string,
  conclusion: string,
) =>
  `::error::release pull request #${number} merge commit ${commit}: ${subject} job ${name} concluded ${conclusion} in a cancelled run on commit ${commit}. The session that merges a batch cancels the push runs of each commit except the last one. If ${commit} is not the last commit of its batch, there is nothing to do: the release run of the last commit goes on. If ${commit} is the last one, rerun the cancelled run, then start release.yaml again.\n`;

export const pendingSkipped = (
  number: number,
  commit: string,
  subject: string,
  name: string,
) =>
  `::error::release pull request #${number} merge commit ${commit}: ${subject} job ${name} was skipped on commit ${commit}. The release needs a job that ran. Open the push run and look for the cause. If a job before it failed, rerun the failed jobs of that run, then start release.yaml again. If a condition skipped the job, repair the condition in a new commit; the release run of that commit starts by itself.\n`;

export const pendingWaiting = (
  number: number,
  commit: string,
  subject: string,
  name: string,
  state: string,
) =>
  `release pull request #${number} merge commit ${commit}: ${subject} job ${name} is still ${state}`;

export const pageLimit = `::error::The merged untagged release pull requests list of ${RELEASE_BRANCH} holds 10 full pages of 100 items, which is the page limit of the release gate. A merged untagged release pull request on page 11 or later cannot be read, so the gate refuses rather than read none. Raise the page limit in .github/scripts/wait-release-gate.sh, then start release.yaml again.\n`;
