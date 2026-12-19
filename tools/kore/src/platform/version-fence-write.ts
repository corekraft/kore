import { featureEnabled, type Repository } from "../config/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import { errorMessage } from "./probe.js";
import {
  platformUpVersionFenceFlag,
  versionRecordName,
  versionRecordNamespace,
} from "./version-fence-read.js";

export interface LockDigestEntry {
  asset: string;
  digest: string;
  signer: string;
}

export interface VersionRecordInput {
  commit: string;
  tag: string;
  lockDigests: readonly LockDigestEntry[];
}

type RecordState = { resourceVersion: string; generation: number };

type RecordJSON = {
  metadata?: { resourceVersion?: unknown };
  data?: { generation?: unknown };
};

const COMMIT_ID = /^[0-9a-f]{40}$/;
const GENERATION = /^[1-9][0-9]*$/;
const WRITE_BOUND = "10s";
const RECORD_FIX =
  "Ask the release owner for the record-reset step, then rerun platform up.";
const missingRecordLine = new RegExp(
  `configmaps "${versionRecordName}" not found`,
);
const losingWriteLine = /AlreadyExists|Conflict|the object has been modified/;

export async function writeVersionRecord(
  repository: Repository,
  runner: Runner,
  input: VersionRecordInput,
): Promise<string | undefined> {
  if (!featureEnabled(repository.environment, platformUpVersionFenceFlag)) {
    return (
      "the version record was not written on " +
      repository.environment.name +
      ", because the flag `platform-up-version-fence` is off. platform up goes on without it."
    );
  }
  requireFullCommit(input.commit);
  const current = await readRecordState(repository, runner);
  const generation = current === undefined ? 1 : current.generation + 1;
  const data = {
    commit: input.commit,
    tag: input.tag,
    lockDigests: JSON.stringify(input.lockDigests),
    generation: String(generation),
  };
  if (current === undefined) {
    await createRecord(repository, runner, data);
  } else {
    await replaceRecord(repository, runner, current.resourceVersion, data);
  }
  return undefined;
}

function requireFullCommit(commit: string): void {
  if (!COMMIT_ID.test(commit)) {
    throw new Error(
      `the commit ${commit} is not a full commit id, so the version record cannot hold it. Pass the 40-character commit that git rev-parse HEAD prints, then rerun platform up.`,
    );
  }
}

async function readRecordState(
  repository: Repository,
  runner: Runner,
): Promise<RecordState | undefined> {
  const context = repository.environment.kubeContext;
  let stdout: string;
  try {
    ({ stdout } = await runner.run(
      "kubectl",
      [
        "--context",
        context,
        "--namespace",
        versionRecordNamespace,
        "get",
        "configmap",
        versionRecordName,
        "--output",
        "json",
        `--request-timeout=${WRITE_BOUND}`,
      ],
      { capture: true },
    ));
  } catch (error) {
    if (
      error instanceof CommandError &&
      missingRecordLine.test(error.result.stderr)
    ) {
      return undefined;
    }
    throw new Error(
      `${context} did not answer: kubectl --context ${context} get configmap ${versionRecordName} failed: ${errorMessage(error)}. platform up cannot write the version record without the cluster. Check the kubeconfig context ${context} and that the cluster answers, then rerun platform up.`,
    );
  }
  return parseRecordState(repository, stdout);
}

function parseRecordState(repository: Repository, stdout: string): RecordState {
  const record = parseJSON(stdout);
  const resourceVersion = record?.metadata?.resourceVersion;
  const generation = record?.data?.generation;
  if (
    typeof resourceVersion !== "string" ||
    resourceVersion === "" ||
    typeof generation !== "string" ||
    !GENERATION.test(generation)
  ) {
    throw new Error(
      `the record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name} has no readable generation or resource version, so the write cannot tell which generation comes next. ${RECORD_FIX}`,
    );
  }
  return { resourceVersion, generation: Number(generation) };
}

function parseJSON(stdout: string): RecordJSON | undefined {
  try {
    return JSON.parse(stdout) as RecordJSON;
  } catch {
    return undefined;
  }
}

async function createRecord(
  repository: Repository,
  runner: Runner,
  data: Record<string, string>,
): Promise<void> {
  const context = repository.environment.kubeContext;
  const literals = Object.entries(data).map(
    ([key, value]) => `--from-literal=${key}=${value}`,
  );
  await sendWrite(repository, runner, [
    "--context",
    context,
    "--namespace",
    versionRecordNamespace,
    "create",
    "configmap",
    versionRecordName,
    ...literals,
    `--request-timeout=${WRITE_BOUND}`,
  ]);
}

async function replaceRecord(
  repository: Repository,
  runner: Runner,
  resourceVersion: string,
  data: Record<string, string>,
): Promise<void> {
  const context = repository.environment.kubeContext;
  const patch = JSON.stringify({ metadata: { resourceVersion }, data });
  await sendWrite(repository, runner, [
    "--context",
    context,
    "--namespace",
    versionRecordNamespace,
    "patch",
    "configmap",
    versionRecordName,
    "--type",
    "merge",
    "--patch",
    patch,
    `--request-timeout=${WRITE_BOUND}`,
  ]);
}

async function sendWrite(
  repository: Repository,
  runner: Runner,
  args: readonly string[],
): Promise<void> {
  const context = repository.environment.kubeContext;
  try {
    await runner.run("kubectl", args, { capture: true });
  } catch (error) {
    if (
      error instanceof CommandError &&
      losingWriteLine.test(error.result.stderr)
    ) {
      throw new Error(
        `the record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name} is not written: another run wrote first. This run refuses to overwrite it. Rerun platform up to read the record that the other run wrote.`,
      );
    }
    throw new Error(
      `the write of the record ${versionRecordName} in ${versionRecordNamespace} on ${repository.environment.name} failed: ${errorMessage(error)}. The record keeps its old values. Check the kubeconfig context ${context} and that the cluster answers, then rerun platform up.`,
    );
  }
}
