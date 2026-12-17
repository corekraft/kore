import { featureEnabled, type Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { errorMessage } from "./probe.js";

export const platformUpVersionFenceFlag = "platform-up-version-fence";

export const versionRecordName = "kore-platform-version";
export const versionRecordNamespace = "kore-system";

const COMMIT_ID = /^[0-9a-f]{40}$/;
const missingRecordLine = new RegExp(
  `configmaps "${versionRecordName}" not found`,
);
const READ_BOUND = "10s";
const RECORD_FIX =
  "Ask the release owner for the record-reset step, then rerun platform up.";

export async function readRecordedCommit(
  repository: Repository,
  runner: Runner,
): Promise<string | undefined> {
  if (!featureEnabled(repository.environment, platformUpVersionFenceFlag)) {
    return undefined;
  }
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
    if (
      error instanceof CommandError &&
      missingRecordLine.test(error.result.stderr)
    ) {
      return undefined;
    }
    throw new Error(
      `${context} did not answer: kubectl --context ${context} get configmap ${versionRecordName} failed: ${errorMessage(error)}. platform up cannot check the version fence without the cluster. Check the kubeconfig context ${context} and that the cluster answers, then rerun platform up.`,
    );
  }
  return recordCommit(repository, stdout);
}

function recordCommit(repository: Repository, stdout: string): string {
  const commit = parseCommit(stdout);
  if (commit === undefined) {
    throw new Error(
      `the record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name} has no readable commit id. ${RECORD_FIX}`,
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

export async function noRecordNote(
  repository: Repository,
  runner: Runner,
): Promise<string | undefined> {
  if (!featureEnabled(repository.environment, platformUpVersionFenceFlag)) {
    return undefined;
  }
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
      `helm list on ${context} failed: ${errorMessage(error)}. platform up cannot check the version fence without the cluster. Check the kubeconfig context ${context} and that the cluster answers, then rerun platform up.`,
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
  let releases: { name: string; namespace: string }[];
  try {
    releases = JSON.parse(helmList || "[]");
  } catch (error) {
    throw new Error(
      `helm list on ${repository.environment.kubeContext} returned unreadable output: ${errorMessage(error)}. Check helm and the cluster, then rerun platform up.`,
    );
  }
  return releases.some((release) =>
    owned.has(`${release.namespace}/${release.name}`),
  );
}
