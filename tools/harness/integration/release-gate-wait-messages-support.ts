import { RELEASE_BRANCH, SHA } from "./release-gate-wait-constants-support.js";

export const passedLine = `Commit ${SHA} passed integration.yml integration-kore, integration.yml integration-harness and check.yml check.\n`;

export const pendingPassedLine = (number: number, commit: string) =>
  `Release pull request #${number} merge commit ${commit} passed integration.yml integration-kore, integration.yml integration-harness and check.yml check.\n`;

export const ownAdvice = `Inspect the push runs of integration.yml and check.yml on ${SHA}, fix what blocks them, or rerun the release.`;

export const timedOut = (waiting: string) =>
  `::error::The release gate timed out after 0 seconds on commit ${SHA}: ${waiting}. ${ownAdvice}\n`;

export const timedOutWith = (waiting: string, advice: string[]) =>
  `::error::The release gate timed out after 0 seconds: ${waiting}. ${advice.join(" ")}\n`;

export const pendingAdvice = (commit: string) =>
  `Inspect the push runs of integration.yml and check.yml on ${commit}. Then fix what blocks them or rerun that run.`;

export const noPushRunAdvice = (number: number, commit: string) =>
  `If ${commit} has no push run, a new release run does not clear it. Wait for its push run on main, or ask owner-main how to clear release pull request #${number}.`;

export const listAdvice = `Inspect the request repos/corekraft/kore/pulls?state=closed&base=main&head=corekraft:${RELEASE_BRANCH}, which lists the merged untagged release pull requests.`;

export const pullAdvice = (number: number) =>
  `Inspect release pull request #${number}, whose merge commit the gate cannot read.`;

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
  `::error::release pull request #${number} merge commit ${commit}: integration.yml run ${runId} job ${name} concluded ${conclusion}. To continue, rerun the failed or cancelled jobs of run ${runId}, then start release.yaml again. If the job does not end with success after the rerun, the fault is real. A new commit does not clear merge commit ${commit}. Owner-main decides how to clear pull request #${number}; do not change its label.\n`;

export const pendingWaiting = (
  number: number,
  commit: string,
  subject: string,
  name: string,
  state: string,
) =>
  `release pull request #${number} merge commit ${commit}: ${subject} job ${name} is still ${state}`;

export const pageLimit = `::error::The merged untagged release pull requests list of ${RELEASE_BRANCH} holds 10 full pages of 100 items, which is the page limit of the release gate. A merged untagged release pull request on page 11 or later cannot be read, so the gate refuses rather than read none. Raise the page limit in .github/scripts/wait-release-gate.sh, then start release.yaml again.\n`;
