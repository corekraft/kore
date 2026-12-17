import type { Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { git } from "./kore-repository.js";
import { errorMessage } from "./probe.js";

export const platformUpVersionFenceFlag = "platform-up-version-fence";

export const versionRecordName = "kore-platform-version";
export const versionRecordNamespace = "kore-system";

const FENCED_ENVIRONMENTS = ["nonprod", "prod"];
const COMMIT_ID = /^[0-9a-f]{40}$/;
const READ_BOUND = "10s";
const RECORD_FIX =
  "Ask the release owner for the record-reset step, then rerun platform up.";

export function versionFenceApplies(
  repository: Pick<Repository, "environment">,
): boolean {
  return FENCED_ENVIRONMENTS.includes(repository.environment.name);
}

export async function checkVersionFence(
  repository: Repository,
  runner: Runner,
): Promise<string | undefined> {
  if (!versionFenceApplies(repository)) {
    return undefined;
  }
  const context = repository.environment.kubeContext;
  const commit = await readRecordedCommit(repository, runner);
  if (commit === undefined) {
    return noRecordNote(repository, runner);
  }
  await fetchMain(repository, runner, commit);
  const head = await git(repository, runner, ["rev-parse", "HEAD"]);
  await requireKnownCommit(repository, runner, commit, context);
  await requireAncestor(repository, runner, commit, head);
  return undefined;
}

async function readRecordedCommit(
  repository: Repository,
  runner: Runner,
): Promise<string | undefined> {
  const context = repository.environment.kubeContext;
  const args = [
    "--context",
    context,
    "--namespace",
    versionRecordNamespace,
    "get",
    "configmap",
    versionRecordName,
    "--output",
    "json",
    `--request-timeout=${READ_BOUND}`,
  ];
  let stdout: string;
  try {
    ({ stdout } = await runner.run("kubectl", args, { capture: true }));
  } catch (error) {
    if (isNotFound(error)) {
      return undefined;
    }
    throw new Error(
      `${context} did not answer: kubectl --context ${context} get configmap ${versionRecordName} failed: ${errorMessage(error)}. platform up cannot check the version fence without the cluster. Check the kubeconfig context ${context} and that the cluster answers, then rerun platform up.`,
    );
  }
  return recordCommit(repository, stdout);
}

function isNotFound(error: unknown): boolean {
  return (
    error instanceof CommandError &&
    /NotFound|not found/i.test(error.result.stderr)
  );
}

function recordCommit(repository: Repository, stdout: string): string {
  const name = repository.environment.name;
  const commit = parseCommit(stdout);
  if (commit === undefined) {
    throw new Error(
      `the record ${versionRecordName} in ${versionRecordNamespace} on ${name} has no readable commit id. ${RECORD_FIX}`,
    );
  }
  return commit;
}

function parseCommit(stdout: string): string | undefined {
  try {
    const commit = JSON.parse(stdout)?.data?.commit;
    return typeof commit === "string" && COMMIT_ID.test(commit)
      ? commit
      : undefined;
  } catch {
    return undefined;
  }
}

async function noRecordNote(
  repository: Repository,
  runner: Runner,
): Promise<string | undefined> {
  const context = repository.environment.kubeContext;
  let releases: string;
  try {
    ({ stdout: releases } = await runner.run(
      "helm",
      [
        "list",
        "--all-namespaces",
        "--kube-context",
        context,
        "--output",
        "json",
      ],
      { capture: true },
    ));
  } catch (error) {
    throw new Error(
      `${context} did not answer: helm list on ${context} failed: ${errorMessage(error)}. platform up cannot check the version fence without the cluster. Check the kubeconfig context ${context} and that the cluster answers, then rerun platform up.`,
    );
  }
  if (holdsKoreRelease(repository, releases)) {
    throw new Error(
      `the record ${versionRecordName} in ${versionRecordNamespace} is missing on ${repository.environment.name}, which already holds kore-owned releases. The version fence cannot tell which commit was applied. ${RECORD_FIX}`,
    );
  }
  return `no record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name}: the first record comes with the write of the next stage, and platform up goes on.`;
}

function holdsKoreRelease(repository: Repository, helmList: string): boolean {
  const owned = new Set(
    repository.catalog.components
      .filter((component) => component.kind !== "manifest")
      .map((component) => `${component.namespace}/${component.name}`),
  );
  const releases: { name: string; namespace: string }[] = JSON.parse(
    helmList || "[]",
  );
  return releases.some((release) =>
    owned.has(`${release.namespace}/${release.name}`),
  );
}

async function fetchMain(
  repository: Repository,
  runner: Runner,
  recorded: string,
): Promise<void> {
  try {
    await git(repository, runner, ["fetch", "origin", "main"]);
  } catch (error) {
    throw new Error(
      `git fetch origin main failed: ${errorMessage(error)}. The version fence cannot compare this checkout with the recorded commit ${recorded}. Fetch main with git fetch origin main, then rerun platform up.`,
    );
  }
}

async function requireKnownCommit(
  repository: Repository,
  runner: Runner,
  recorded: string,
  context: string,
): Promise<void> {
  try {
    await git(repository, runner, ["cat-file", "-e", `${recorded}^{commit}`]);
  } catch {
    throw new Error(
      `the recorded commit ${recorded} of ${context} is not in the history after git fetch origin main. Fetch main again, or rerun from a checkout at or after ${recorded}, then rerun platform up.`,
    );
  }
}

async function requireAncestor(
  repository: Repository,
  runner: Runner,
  recorded: string,
  head: string,
): Promise<void> {
  try {
    await git(repository, runner, [
      "merge-base",
      "--is-ancestor",
      recorded,
      head,
    ]);
  } catch (error) {
    if (error instanceof CommandError && error.result.code === 1) {
      throw new Error(
        `this checkout is at ${head}, which is older than ${recorded}, the commit that ${repository.environment.name} records as applied. platform up refuses it, so it does not roll ${repository.environment.name} back. Fetch main with git fetch origin main, then rerun platform up from a checkout at or after ${recorded}.`,
      );
    }
    throw error;
  }
}
